import json
import yaml
from datetime import datetime, timezone
from pathlib import Path
from contextlib import asynccontextmanager
from typing import Optional

from fastapi import FastAPI, WebSocket, WebSocketDisconnect, HTTPException, Depends, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from sqlalchemy.orm import Session

from database import engine, SessionLocal, init_db, get_db
from models import Base, WorkflowDefinition, WorkflowRun, NodeExecution, WorkflowTemplate
from engine.parser import parse_workflow
from tasks import execute_workflow_task, register_ws, unregister_ws


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    _seed_templates()
    yield


app = FastAPI(title="Multi-Agent Workflow Engine", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _seed_templates():
    db = SessionLocal()
    try:
        templates_dir = Path(__file__).parent.parent / "workflows"
        if not templates_dir.exists():
            return

        for yaml_file in templates_dir.glob("*.yaml"):
            existing = db.query(WorkflowTemplate).filter(
                WorkflowTemplate.name == yaml_file.stem.replace("-", " ").title()
            ).first()
            if existing:
                continue

            with open(yaml_file, "r") as f:
                content = f.read()

            name = yaml_file.stem.replace("-", " ").title()
            description_map = {
                "Feature Development": "Plan, implement, validate, review, and approve a new feature",
                "Bug Fix": "Investigate, fix, test, review, and approve a bug fix",
                "Code Review": "Plan review, perform review, apply improvements, validate changes",
                "Pr Creation": "Implement changes, run validation, create a pull request",
            }
            template = WorkflowTemplate(
                name=name,
                description=description_map.get(name, "Workflow template"),
                yaml_definition=content,
                category="development",
            )
            db.add(template)
        db.commit()
    finally:
        db.close()


# --- Pydantic Schemas ---

class WorkflowDefinitionCreate(BaseModel):
    name: str
    description: Optional[str] = None
    yaml_definition: str


class WorkflowDefinitionUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    yaml_definition: Optional[str] = None


class RunApproval(BaseModel):
    comment: Optional[str] = None
    approved_node_id: Optional[str] = None


# --- Workflow Definitions CRUD ---

@app.get("/api/workflows")
def list_workflows(db: Session = Depends(get_db)):
    return db.query(WorkflowDefinition).order_by(WorkflowDefinition.created_at.desc()).all()


@app.post("/api/workflows")
def create_workflow(data: WorkflowDefinitionCreate, db: Session = Depends(get_db)):
    try:
        parse_workflow(data.yaml_definition)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    wf = WorkflowDefinition(
        name=data.name,
        description=data.description,
        yaml_definition=data.yaml_definition,
    )
    db.add(wf)
    db.commit()
    db.refresh(wf)
    return wf


@app.get("/api/workflows/{workflow_id}")
def get_workflow(workflow_id: int, db: Session = Depends(get_db)):
    wf = db.query(WorkflowDefinition).filter(WorkflowDefinition.id == workflow_id).first()
    if not wf:
        raise HTTPException(status_code=404, detail="Workflow not found")
    return wf


@app.put("/api/workflows/{workflow_id}")
def update_workflow(workflow_id: int, data: WorkflowDefinitionUpdate, db: Session = Depends(get_db)):
    wf = db.query(WorkflowDefinition).filter(WorkflowDefinition.id == workflow_id).first()
    if not wf:
        raise HTTPException(status_code=404, detail="Workflow not found")

    if data.yaml_definition:
        try:
            parse_workflow(data.yaml_definition)
        except ValueError as e:
            raise HTTPException(status_code=400, detail=str(e))
        wf.yaml_definition = data.yaml_definition
    if data.name is not None:
        wf.name = data.name
    if data.description is not None:
        wf.description = data.description

    wf.version += 1
    db.commit()
    db.refresh(wf)
    return wf


@app.delete("/api/workflows/{workflow_id}")
def delete_workflow(workflow_id: int, db: Session = Depends(get_db)):
    wf = db.query(WorkflowDefinition).filter(WorkflowDefinition.id == workflow_id).first()
    if not wf:
        raise HTTPException(status_code=404, detail="Workflow not found")
    db.delete(wf)
    db.commit()
    return {"deleted": True}


# --- Run Workflow ---

@app.post("/api/workflows/{workflow_id}/run")
def trigger_run(workflow_id: int, db: Session = Depends(get_db)):
    wf = db.query(WorkflowDefinition).filter(WorkflowDefinition.id == workflow_id).first()
    if not wf:
        raise HTTPException(status_code=404, detail="Workflow not found")

    run = WorkflowRun(
        definition_id=workflow_id,
        status="pending",
        triggered_by="user",
    )
    db.add(run)
    db.commit()
    db.refresh(run)

    execute_workflow_task.delay(run.id)
    return {"run_id": run.id, "status": "pending"}


# --- Runs ---

@app.get("/api/runs")
def list_runs(
    workflow_id: Optional[int] = None,
    limit: int = Query(default=50, le=100),
    db: Session = Depends(get_db),
):
    q = db.query(WorkflowRun)
    if workflow_id:
        q = q.filter(WorkflowRun.definition_id == workflow_id)
    return q.order_by(WorkflowRun.started_at.desc()).limit(limit).all()


@app.get("/api/runs/{run_id}")
def get_run(run_id: int, db: Session = Depends(get_db)):
    run = db.query(WorkflowRun).filter(WorkflowRun.id == run_id).first()
    if not run:
        raise HTTPException(status_code=404, detail="Run not found")
    return {
        "id": run.id,
        "definition_id": run.definition_id,
        "status": run.status,
        "triggered_by": run.triggered_by,
        "started_at": run.started_at,
        "completed_at": run.completed_at,
        "context_data": run.context_data,
        "node_executions": [
            {
                "id": ne.id,
                "node_id": ne.node_id,
                "node_type": ne.node_type,
                "status": ne.status,
                "input_data": ne.input_data,
                "output_data": ne.output_data,
                "error_message": ne.error_message,
                "started_at": ne.started_at,
                "completed_at": ne.completed_at,
                "attempts": ne.attempts,
            }
            for ne in run.node_executions
        ],
    }


@app.post("/api/runs/{run_id}/approve")
def approve_node(run_id: int, data: RunApproval, db: Session = Depends(get_db)):
    run = db.query(WorkflowRun).filter(WorkflowRun.id == run_id).first()
    if not run:
        raise HTTPException(status_code=404, detail="Run not found")

    if run.status != "waiting_approval":
        raise HTTPException(status_code=400, detail="Run is not waiting for approval")

    node_id = data.approved_node_id
    execute_workflow_task.delay(run.id, approved_node=node_id)
    return {"status": "approved", "run_id": run_id, "node_id": node_id}


@app.post("/api/runs/{run_id}/reject")
def reject_node(run_id: int, data: RunApproval, db: Session = Depends(get_db)):
    run = db.query(WorkflowRun).filter(WorkflowRun.id == run_id).first()
    if not run:
        raise HTTPException(status_code=404, detail="Run not found")

    if run.status != "waiting_approval":
        raise HTTPException(status_code=400, detail="Run is not waiting for approval")

    node_id = data.approved_node_id
    exec_rec = db.query(NodeExecution).filter(
        NodeExecution.run_id == run_id,
        NodeExecution.node_id == node_id,
    ).first()
    if exec_rec:
        exec_rec.status = "failed"
        exec_rec.error_message = f"Rejected by user: {data.comment or 'No comment'}"
        exec_rec.completed_at = datetime.now(timezone.utc)

    run.status = "failed"
    run.completed_at = datetime.now(timezone.utc)
    db.commit()
    return {"status": "rejected", "run_id": run_id, "node_id": node_id}


# --- Templates ---

@app.get("/api/templates")
def list_templates(db: Session = Depends(get_db)):
    return db.query(WorkflowTemplate).order_by(WorkflowTemplate.usage_count.desc()).all()


@app.get("/api/templates/{template_id}")
def get_template(template_id: int, db: Session = Depends(get_db)):
    tmpl = db.query(WorkflowTemplate).filter(WorkflowTemplate.id == template_id).first()
    if not tmpl:
        raise HTTPException(status_code=404, detail="Template not found")
    return tmpl


# --- Validate ---

@app.post("/api/validate")
def validate_workflow(data: WorkflowDefinitionCreate):
    try:
        result = parse_workflow(data.yaml_definition)
        return {"valid": True, "order": result["order"], "nodes": len(result["nodes"])}
    except ValueError as e:
        return {"valid": False, "error": str(e)}


# --- WebSocket ---

@app.websocket("/ws/run/{run_id}")
async def websocket_endpoint(websocket: WebSocket, run_id: int):
    await websocket.accept()
    register_ws(run_id, websocket)
    try:
        while True:
            data = await websocket.receive_text()
            if data == "ping":
                await websocket.send_text("pong")
    except WebSocketDisconnect:
        pass
    finally:
        unregister_ws(run_id, websocket)
