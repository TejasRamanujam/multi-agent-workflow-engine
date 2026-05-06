import yaml
from typing import Dict, List


def parse_workflow(yaml_text: str) -> dict:
    definition = yaml.safe_load(yaml_text)
    if not definition or "nodes" not in definition:
        raise ValueError("Invalid workflow: missing 'nodes' key")

    nodes = definition["nodes"]
    node_ids = {n["id"] for n in nodes}

    dependencies = {}
    for node in nodes:
        deps = node.get("depends_on", [])
        for dep in deps:
            if dep not in node_ids:
                raise ValueError(f"Node '{node['id']}' depends on unknown node '{dep}'")
        dependencies[node["id"]] = deps

    sorted_nodes = topological_sort(dependencies)
    return {"nodes": nodes, "order": sorted_nodes, "dependencies": dependencies}


def topological_sort(deps: dict) -> list:
    in_degree = {node: len(deps[node]) for node in deps}
    queue = [node for node in deps if in_degree[node] == 0]
    result = []

    while queue:
        node = queue.pop(0)
        result.append(node)
        for other, other_deps in deps.items():
            if node in other_deps:
                in_degree[other] -= 1
                if in_degree[other] == 0:
                    queue.append(other)

    if len(result) != len(deps):
        raise ValueError("Cycle detected in workflow DAG")
    return result
