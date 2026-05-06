import asyncio
import json
from datetime import datetime, timezone
from celery import Celery
from database import SessionLocal, init_db
from models import WorkflowRun, WorkflowDefinition, NodeExecution

celery_app = Celery(
    "workflow_engine",
    broker="redis://localhost:6379/0",
    backend="redis://localhost:6379/0",
)

celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
)

# WebSocket connections: run_id -> list of WebSocket instances
_ws_connections: dict[int, list] = {}

def register_ws(run_id: int, ws):
    if run_id not in _ws_connections:
        _ws_connections[run_id] = []
    _ws_connections[run_id].append(ws)

def unregister_ws(run_id: int, ws):
    if run_id in _ws_connections and ws in _ws_connections[run_id]:
        _ws_connections[run_id].remove(ws)

async def _broadcast(run_id: int, msg_type: str, payload: dict):
    if run_id not in _ws_connections:
        return
    message = {"type": msg_type, **payload}
    dead = []
    for ws in _ws_connections[run_id]:
        try:
            await ws.send_json(message)
        except Exception:
            dead.append(ws)
    for d in dead:
        _ws_connections[run_id].remove(d)


async def _broadcast_node_start(run_id: int, node_id: str, node_type: str):
    await _broadcast(run_id, "node_started", {"node_id": node_id, "node_type": node_type})


async def _broadcast_node_complete(run_id: int, node_id: str, output: dict, status: str):
    await _broadcast(run_id, "node_completed", {"node_id": node_id, "output": output, "status": status})


async def _broadcast_node_error(run_id: int, node_id: str, error: str):
    await _broadcast(run_id, "node_failed", {"node_id": node_id, "error": error})


async def _broadcast_approval_needed(run_id: int, node_id: str, data: dict):
    await _broadcast(run_id, "waiting_approval", {"node_id": node_id, "data": data})


async def _broadcast_run_complete(run_id: int, status: str, results: dict):
    await _broadcast(run_id, "run_completed", {"status": status, "results": results})


@celery_app.task(bind=True, name="execute_workflow_task")
def execute_workflow_task(self, run_id: int, approved_node: str = None):
    from engine.executor import execute_workflow_async

    db = SessionLocal()
    try:
        run = db.query(WorkflowRun).filter(WorkflowRun.id == run_id).first()
        if not run:
            return {"error": f"Run {run_id} not found"}

        definition = run.definition
        if not definition:
            return {"error": f"Definition not found for run {run_id}"}

        run.status = "running"
        run.started_at = run.started_at or datetime.now(timezone.utc)
        db.commit()

        # Create NodeExecution records for all nodes
        import yaml
        wf = yaml.safe_load(definition.yaml_definition)
        existing_execs = {ne.node_id: ne for ne in run.node_executions}
        for node in wf.get("nodes", []):
            if node["id"] not in existing_execs:
                ne = NodeExecution(
                    run_id=run.id,
                    node_id=node["id"],
                    node_type=node.get("type", "prompt"),
                    status="pending",
                    input_data={"node_config": node},
                )
                db.add(ne)
        db.commit()

        # If an approved node is specified, update its status
        if approved_node:
            exec_rec = db.query(NodeExecution).filter(
                NodeExecution.run_id == run.id,
                NodeExecution.node_id == approved_node,
            ).first()
            if exec_rec:
                exec_rec.status = "completed"
                exec_rec.completed_at = datetime.now(timezone.utc)
                db.commit()

        context = run.context_data or {}

        async def on_node_start(nid, ntype):
            exec_rec = db.query(NodeExecution).filter(
                NodeExecution.run_id == run.id, NodeExecution.node_id == nid
            ).first()
            if exec_rec:
                exec_rec.status = "running"
                exec_rec.started_at = datetime.now(timezone.utc)
                db.commit()
            await _broadcast_node_start(run_id, nid, ntype)

        async def on_node_complete(nid, output, status):
            exec_rec = db.query(NodeExecution).filter(
                NodeExecution.run_id == run.id, NodeExecution.node_id == nid
            ).first()
            if exec_rec:
                exec_rec.status = status
                exec_rec.output_data = output
                exec_rec.completed_at = datetime.now(timezone.utc)
                db.commit()
            await _broadcast_node_complete(run_id, nid, output, status)

        async def on_node_error(nid, error):
            exec_rec = db.query(NodeExecution).filter(
                NodeExecution.run_id == run.id, NodeExecution.node_id == nid
            ).first()
            if exec_rec:
                exec_rec.status = "failed"
                exec_rec.error_message = error
                exec_rec.completed_at = datetime.now(timezone.utc)
                db.commit()
            await _broadcast_node_error(run_id, nid, error)

        async def on_approval_needed(nid, data):
            exec_rec = db.query(NodeExecution).filter(
                NodeExecution.run_id == run.id, NodeExecution.node_id == nid
            ).first()
            if exec_rec:
                exec_rec.status = "waiting_approval"
                exec_rec.output_data = data
                db.commit()
            run.status = "waiting_approval"
            db.commit()
            await _broadcast_approval_needed(run_id, nid, data)

        async def on_run_complete(status, results):
            run.status = status
            run.context_data = context
            run.completed_at = datetime.now(timezone.utc)
            db.commit()
            await _broadcast_run_complete(run_id, status, results)

        loop = asyncio.new_event_loop()
        asyncio.set_event_loop(loop)
        result = loop.run_until_complete(
            execute_workflow_async(
                definition.yaml_definition,
                context=context,
                on_node_start=on_node_start,
                on_node_complete=on_node_complete,
                on_node_error=on_node_error,
                on_approval_needed=on_approval_needed,
                on_run_complete=on_run_complete,
            )
        )
        loop.close()

        return {"status": "success", "run_id": run_id, "result": result}

    except Exception as e:
        run = db.query(WorkflowRun).filter(WorkflowRun.id == run_id).first()
        if run:
            run.status = "failed"
            db.commit()
        raise
    finally:
        db.close()
