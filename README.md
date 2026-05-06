# Multi-Agent Workflow Engine

A DAG-based AI workflow orchestration engine inspired by Archon. Define multi-step agent workflows in YAML, execute with parallel node execution and human-in-the-loop approval gates, and monitor everything in real time.

## Architecture

```
Browser (React + WebSocket)
    |
    v
nginx (port 3000) --> FastAPI Backend (port 8000)
                          |
                  +-------+
                  v
            Celery Worker --> Redis (broker/backend)
                  |
                  v
            Node Runners (prompt, bash, loop, approval)
```

## Quick Start

```bash
docker compose up --build
```

Then open http://localhost:3000

## Without Docker

### Backend

```bash
cd backend
pip install -r requirements.txt

# Start Redis (required for Celery)
# e.g. docker run -d -p 6379:6379 redis:7-alpine

# Terminal 1: FastAPI
uvicorn main:app --reload --port 8000

# Terminal 2: Celery Worker
celery -A tasks.celery_app worker --loglevel=info --concurrency=4
```

### Frontend

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173

## Workflow YAML Format

```yaml
nodes:
  - id: plan
    type: prompt
    prompt: "Create an implementation plan."

  - id: implement
    type: loop
    depends_on: [plan]
    prompt: "Implement the next task."
    loop:
      until: ALL_TASKS_COMPLETE
      max_iterations: 10

  - id: test
    type: bash
    depends_on: [implement]
    bash: "npm test"

  - id: approve
    type: approval
    depends_on: [test]
    prompt: "Review and approve the changes."
```

### Node Types

| Type       | Description                          |
|------------|--------------------------------------|
| `prompt`   | AI prompt execution (LLM call)      |
| `bash`     | Shell command execution              |
| `loop`     | Repeated execution until condition   |
| `approval` | Human-in-the-loop approval gate      |

## API Endpoints

| Method | Path                        | Description              |
|--------|-----------------------------|--------------------------|
| GET    | /api/workflows              | List workflow definitions |
| POST   | /api/workflows              | Create workflow           |
| GET    | /api/workflows/{id}         | Get workflow              |
| PUT    | /api/workflows/{id}         | Update workflow           |
| DELETE | /api/workflows/{id}         | Delete workflow           |
| POST   | /api/workflows/{id}/run     | Trigger execution         |
| GET    | /api/runs                   | List runs                 |
| GET    | /api/runs/{id}              | Get run details           |
| POST   | /api/runs/{id}/approve      | Approve waiting node      |
| POST   | /api/runs/{id}/reject       | Reject waiting node       |
| GET    | /api/templates              | List templates            |
| POST   | /api/validate               | Validate YAML structure   |
| WS     | /ws/run/{run_id}            | Real-time execution feed  |

## Pre-seeded Templates

- **Feature Development** — Plan → Implement (loop) → Validate → Review → Approve
- **Bug Fix** — Investigate → Plan Fix → Implement → Test → Regression Check → Approve
- **Code Review** — Plan Review → Analyze (loop) → Apply Improvements → Validate
- **PR Creation** — Understand Changes → Validate → Generate Summary → Create PR
