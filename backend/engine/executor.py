import asyncio
from typing import Dict, List, Callable, Any
from .parser import parse_workflow
from .node_runner import run_prompt_node, run_bash_node, run_loop_node, run_approval_node


async def execute_workflow_async(
    yaml_text: str,
    context: dict = None,
    on_node_start: Callable = None,
    on_node_complete: Callable = None,
    on_node_error: Callable = None,
    on_approval_needed: Callable = None,
    on_run_complete: Callable = None,
) -> dict:
    if context is None:
        context = {}

    definition = parse_workflow(yaml_text)
    nodes = {n["id"]: n for n in definition["nodes"]}
    dependencies = definition["dependencies"]

    completed: set = set()
    running: set = set()
    results: dict = {}

    async def run_node(nid: str) -> None:
        node = nodes[nid]
        running.add(nid)

        if on_node_start:
            await on_node_start(nid, node.get("type", "prompt"))

        node_type = node.get("type", "prompt")
        result = None
        error = None

        try:
            if node_type == "prompt":
                result = run_prompt_node(node, context)
            elif node_type == "bash":
                result = run_bash_node(node, context)
            elif node_type == "loop":
                result = run_loop_node(node, context, lambda cfg, ctx: run_prompt_node(cfg, ctx))
            elif node_type == "approval":
                result = run_approval_node(node, context)
                if result.get("status") == "waiting_approval":
                    if on_approval_needed:
                        await on_approval_needed(nid, result)
                    context[nid] = result
                    results[nid] = result
                    running.discard(nid)
                    return
            else:
                result = {"error": f"Unknown node type: {node_type}"}
        except Exception as e:
            error = str(e)
            result = {"error": error}
            if on_node_error:
                await on_node_error(nid, error)

        results[nid] = result
        context[nid] = result

        if error:
            if on_node_complete:
                await on_node_complete(nid, result, "failed")
        elif on_node_complete:
            await on_node_complete(nid, result, "completed")

        running.discard(nid)
        completed.add(nid)

    while len(completed) < len(nodes):
        ready = [
            nid
            for nid in nodes
            if nid not in completed
            and nid not in running
            and all(dep in completed for dep in dependencies.get(nid, []))
        ]

        if not ready and len(running) == 0:
            break

        if ready:
            tasks = [run_node(nid) for nid in ready]
            await asyncio.gather(*tasks)

    approval_waiting = any(
        results.get(nid, {}).get("status") == "waiting_approval"
        for nid in results
    )

    if approval_waiting:
        status = "waiting_approval"
    elif all(results.get(nid, {}).get("error") is None for nid in results):
        status = "completed"
    else:
        status = "failed"

    if on_run_complete:
        await on_run_complete(status, results)

    return {"status": status, "results": results, "context": context}
