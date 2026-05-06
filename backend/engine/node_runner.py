import subprocess
from jinja2 import Template


def run_prompt_node(node_config: dict, context: dict) -> dict:
    prompt_template = node_config.get("prompt", "")
    try:
        rendered = Template(prompt_template).render(context=context)
    except Exception as e:
        return {"error": f"Template render failed: {str(e)}"}

    return {
        "response": f"Processed prompt for node '{node_config['id']}'",
        "rendered_prompt": rendered,
        "note": "LLM call simulated — no real API key configured",
    }


def run_bash_node(node_config: dict, context: dict) -> dict:
    command_raw = node_config.get("bash", "echo 'done'")
    try:
        command = Template(command_raw).render(context=context)
    except Exception as e:
        return {"stdout": "", "stderr": f"Template render failed: {str(e)}", "exit_code": -1}

    try:
        result = subprocess.run(
            command, shell=True, capture_output=True, text=True, timeout=30
        )
        return {
            "stdout": result.stdout,
            "stderr": result.stderr,
            "exit_code": result.returncode,
        }
    except subprocess.TimeoutExpired:
        return {"stdout": "", "stderr": "Command timed out", "exit_code": -1}


def run_loop_node(node_config: dict, context: dict, run_node_fn) -> dict:
    loop_config = node_config.get("loop", {})
    until = loop_config.get("until", "ALL_TASKS_COMPLETE")
    max_iterations = loop_config.get("max_iterations", 5)
    results = []

    for i in range(max_iterations):
        result = run_node_fn(
            {"id": node_config["id"], "prompt": node_config.get("prompt", "")},
            context,
        )
        results.append(result)
        if until == "ALL_TASKS_COMPLETE":
            break

    return {"iterations": len(results), "results": results}


def run_approval_node(node_config: dict, context: dict) -> dict:
    return {"status": "waiting_approval", "message": "Awaiting human review"}
