import { useState, useEffect } from "react";
import { api } from "./api";
import WorkflowEditor from "./components/WorkflowEditor";
import ExecutionView from "./components/ExecutionView";
import ApprovalPanel from "./components/ApprovalPanel";
import TemplateLibrary from "./components/TemplateLibrary";
import type { WorkflowDefinition, WorkflowRun } from "./types";
import "./App.css";

type Tab = "workflows" | "templates" | "runs";

function App() {
  const [tab, setTab] = useState<Tab>("workflows");
  const [workflows, setWorkflows] = useState<WorkflowDefinition[]>([]);
  const [runs, setRuns] = useState<WorkflowRun[]>([]);
  const [selectedRun, setSelectedRun] = useState<number | null>(null);
  const [runStatus, setRunStatus] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    api.listWorkflows().then(setWorkflows).catch(() => {});
    api.listRuns().then(setRuns).catch(() => {});
  }, [refreshKey]);

  const handleRunWorkflow = async (id: number) => {
    try {
      const { run_id } = await api.triggerRun(id);
      setSelectedRun(run_id);
      setTab("runs");
      setRefreshKey((k) => k + 1);
    } catch (e) {
      alert(`Failed to start: ${(e as Error).message}`);
    }
  };

  const handleDeleteWorkflow = async (id: number) => {
    try {
      await api.deleteWorkflow(id);
      setRefreshKey((k) => k + 1);
    } catch (e) {
      alert(`Delete failed: ${(e as Error).message}`);
    }
  };

  const handleUseTemplate = (yaml: string) => {
    setTab("workflows");
    // The WorkflowEditor will have its own state - this sets a URL param hint
    sessionStorage.setItem("template_yaml", yaml);
    window.location.reload();
  };

  return (
    <div className="app">
      <header className="app-header">
        <div className="header-left">
          <h1 className="app-logo">Archon Workflow Engine</h1>
          <span className="app-version">v1.0</span>
        </div>
        <nav className="tab-nav">
          <button className={`tab-btn ${tab === "workflows" ? "active" : ""}`} onClick={() => setTab("workflows")}>
            Workflows
          </button>
          <button className={`tab-btn ${tab === "templates" ? "active" : ""}`} onClick={() => setTab("templates")}>
            Templates
          </button>
          <button className={`tab-btn ${tab === "runs" ? "active" : ""}`} onClick={() => setTab("runs")}>
            Runs
          </button>
        </nav>
      </header>

      <main className="app-main">
        {tab === "workflows" && (
          <div className="workflows-tab">
            <div className="workflows-list">
              <h3>Saved Workflows</h3>
              {workflows.length === 0 && (
                <p className="preview-empty">No workflows yet. Create one below.</p>
              )}
              {workflows.map((wf) => (
                <div key={wf.id} className="wf-card">
                  <div className="wf-card-info">
                    <strong>{wf.name}</strong>
                    <span className="wf-card-desc">{wf.description || "No description"}</span>
                    <span className="wf-card-meta">v{wf.version} — {new Date(wf.created_at).toLocaleDateString()}</span>
                  </div>
                  <div className="wf-card-actions">
                    <button className="btn btn-small btn-success" onClick={() => handleRunWorkflow(wf.id)}>
                      Run
                    </button>
                    <button className="btn btn-small btn-danger" onClick={() => handleDeleteWorkflow(wf.id)}>
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <div className="editor-section">
              <WorkflowEditor />
            </div>
          </div>
        )}

        {tab === "templates" && (
          <TemplateLibrary onUseTemplate={handleUseTemplate} />
        )}

        {tab === "runs" && (
          <div className="runs-tab">
            {!selectedRun && (
              <div className="runs-list">
                <h2>All Runs</h2>
                {runs.length === 0 && (
                  <p className="preview-empty">No runs yet. Execute a workflow to see results.</p>
                )}
                {runs.map((run) => (
                  <div
                    key={run.id}
                    className={`run-card ${selectedRun === run.id ? "selected" : ""}`}
                    onClick={() => {
                      setSelectedRun(run.id);
                      setRunStatus(run.status);
                    }}
                  >
                    <span className="run-id">Run #{run.id}</span>
                    <span className={`run-status run-status-${run.status}`}>{run.status.replace("_", " ")}</span>
                    <span className="run-by">by {run.triggered_by}</span>
                    <span className="run-time">{run.started_at ? new Date(run.started_at).toLocaleString() : "—"}</span>
                  </div>
                ))}
              </div>
            )}
            {selectedRun && (
              <div className="run-detail">
                <button className="btn btn-secondary back-btn" onClick={() => setSelectedRun(null)}>
                  &larr; Back to Runs
                </button>
                {runStatus === "waiting_approval" && (
                  <ApprovalPanel
                    runId={selectedRun}
                    onResolved={() => setRefreshKey((k) => k + 1)}
                  />
                )}
                <ExecutionView runId={selectedRun} />
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}

export default App;
