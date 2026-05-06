from sqlalchemy import Column, Integer, String, Text, JSON, DateTime, ForeignKey, Boolean
from sqlalchemy.orm import DeclarativeBase, relationship
from datetime import datetime, timezone


class Base(DeclarativeBase):
    pass


class WorkflowDefinition(Base):
    __tablename__ = "workflow_definitions"
    id = Column(Integer, primary_key=True)
    name = Column(String, nullable=False)
    description = Column(Text)
    yaml_definition = Column(Text, nullable=False)
    version = Column(Integer, default=1)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))
    runs = relationship("WorkflowRun", back_populates="definition", cascade="all, delete-orphan")


class WorkflowRun(Base):
    __tablename__ = "workflow_runs"
    id = Column(Integer, primary_key=True)
    definition_id = Column(Integer, ForeignKey("workflow_definitions.id"))
    status = Column(String, default="pending")
    triggered_by = Column(String, default="user")
    started_at = Column(DateTime)
    completed_at = Column(DateTime)
    context_data = Column(JSON, default={})
    definition = relationship("WorkflowDefinition", back_populates="runs")
    node_executions = relationship("NodeExecution", back_populates="run", cascade="all, delete-orphan")


class NodeExecution(Base):
    __tablename__ = "node_executions"
    id = Column(Integer, primary_key=True)
    run_id = Column(Integer, ForeignKey("workflow_runs.id"))
    node_id = Column(String, nullable=False)
    node_type = Column(String, nullable=False)
    status = Column(String, default="pending")
    input_data = Column(JSON, default={})
    output_data = Column(JSON, default={})
    error_message = Column(Text)
    started_at = Column(DateTime)
    completed_at = Column(DateTime)
    attempts = Column(Integer, default=1)
    run = relationship("WorkflowRun", back_populates="node_executions")


class WorkflowTemplate(Base):
    __tablename__ = "workflow_templates"
    id = Column(Integer, primary_key=True)
    name = Column(String, nullable=False)
    description = Column(Text)
    yaml_definition = Column(Text, nullable=False)
    category = Column(String, default="general")
    usage_count = Column(Integer, default=0)
