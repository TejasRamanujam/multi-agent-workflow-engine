import { useEffect, useState } from "react";
import { useWebSocket } from "../hooks/useWebSocket";
import { api } from "../api";
import type { NodeExecution } from "../types";

interface Props {
  runId: number;
}

const STATUS_COLORS: Record<string, string> = {
  pending: "#6b7280",
  running: "#3b82f6",
  completed: "#22c55e",
  failed: "#ef4444",
  waiting_approval: "#eab308",
};

export default function ExecutionView({ runId }: Props) {
  const { messages, connected } = useWebSocket(runId);
  const [nodeStatuses, setNodeStatuses] = useState<Record<string, string>>({});
  const [runStatus, setRunStatus] = useState<string>("running");
  const [selectedNode, setSelectedNode] = useState<string | null>(null);
  const [nodeDetails, setNodeDetails] = useState<NodeExecution[]>([]);

  useEffect(() => {
    api.getRun(runId).then((run) => {
      setRunStatus(run.status);
      const statuses: Record<string, string> = {};
      run.node_executions.forEach((ne) => {
        statuses[ne.node_id] = ne.status;
      });
      setNodeStatuses(statuses);
      setNodeDetails(run.node_executions);
    });
  }, [runId]);

  useEffect(() => {
    if (messages.length === 0) return;
    const latest = messages[messages.length - 1];

    switch (latest.type) {
      case "node_started":
        setNodeStatuses((prev) => ({ ...prev, [latest.node_id!]: "running" }));
        break;
      case "node_completed":
        setNodeStatuses((prev) => ({ ...prev, [latest.node_id!]: latest.status || "completed" }));
        break;
      case "node_failed":
        setNodeStatuses((prev) => ({ ...prev, [latest.node_id!]: "failed" }));
        break;
      case "waiting_approval":
        setNodeStatuses((prev) => ({ ...prev, [latest.node_id!]: "waiting_approval" }));
        setRunStatus("waiting_approval");
        break;
      case "run_completed":
        setRunStatus(latest.status || "completed");
        break;
    }
  }, [messages]);

  const totalNodes = Object.keys(nodeStatuses).length;
  const completedNodes = Object.values(nodeStatuses).filter(
    (s) => s === "completed"
  ).length;

  const selectedDetail = nodeDetails.find((n) => n.node_id === selectedNode);

  return (
    <div className="execution-view">
      <div className="execution-header">
        <div>
          <h2>Run #{runId}</h2>
          <span className={`run-status run-status-${runStatus}`}>
            {runStatus.replace("_", " ")}
          </span>
        </div>
        <div className="connection-status">
          <span className={`ws-dot ${connected ? "connected" : "disconnected"}`} />
          {connected ? "Live" : "Reconnecting..."}
        </div>
      </div>

      <div className="progress-bar-container">
        <div
          className="progress-bar-fill"
          style={{ width: totalNodes > 0 ? `${(completedNodes / totalNodes) * 100}%` : "0%" }}
        />
        <span className="progress-text">{completedNodes}/{totalNodes} nodes</span>
      </div>

      <div className="execution-main">
        <div className="node-list">
          <h3>Nodes</h3>
          {Object.entries(nodeStatuses).map(([nodeId, status]) => (
            <div
              key={nodeId}
              className={`node-status-card ${selectedNode === nodeId ? "selected" : ""}`}
              onClick={() => setSelectedNode(nodeId)}
            >
              <span
                className="status-dot"
                style={{ backgroundColor: STATUS_COLORS[status] || "#6b7280" }}
              />
              <span className="node-name">{nodeId}</span>
              <span className="node-state" style={{ color: STATUS_COLORS[status] || "#6b7280" }}>
                {status.replace("_", " ")}
              </span>
            </div>
          ))}
          {Object.keys(nodeStatuses).length === 0 && (
            <p className="preview-empty">Waiting for execution to start...</p>
          )}
        </div>

        <div className="node-detail-panel">
          {selectedDetail ? (
            <>
              <h3>{selectedDetail.node_id} Details</h3>
              <div className="detail-section">
                <h4>Input</h4>
                <pre>{JSON.stringify(selectedDetail.input_data, null, 2)}</pre>
              </div>
              <div className="detail-section">
                <h4>Output</h4>
                <pre>{JSON.stringify(selectedDetail.output_data, null, 2)}</pre>
              </div>
              {selectedDetail.error_message && (
                <div className="detail-section error">
                  <h4>Error</h4>
                  <pre>{selectedDetail.error_message}</pre>
                </div>
              )}
              <div className="detail-meta">
                <span>Started: {selectedDetail.started_at || "—"}</span>
                <span>Completed: {selectedDetail.completed_at || "—"}</span>
                <span>Attempts: {selectedDetail.attempts}</span>
              </div>
            </>
          ) : (
            <p className="preview-empty">Click a node to see details</p>
          )}
        </div>
      </div>

      <div className="ws-log">
        <h3>Event Log</h3>
        <div className="log-entries">
          {messages.map((msg, i) => (
            <div key={i} className="log-entry">
              <span className="log-type">{msg.type}</span>
              <span className="log-data">{msg.node_id ? `Node: ${msg.node_id}` : "Run"}</span>
              {msg.error && <span className="log-error">{msg.error}</span>}
            </div>
          ))}
          {messages.length === 0 && <p className="preview-empty">No events yet</p>}
        </div>
      </div>
    </div>
  );
}
