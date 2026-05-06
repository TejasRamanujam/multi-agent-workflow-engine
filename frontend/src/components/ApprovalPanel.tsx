import { useState } from "react";
import { api } from "../api";

interface Props {
  runId: number;
  waitingNodeId?: string | null;
  onResolved: () => void;
}

export default function ApprovalPanel({ runId, waitingNodeId, onResolved }: Props) {
  const [comment, setComment] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  const handleApprove = async () => {
    setLoading(true);
    try {
      await api.approveNode(runId, waitingNodeId || undefined, comment);
      setResult("Approved! Resuming execution...");
      onResolved();
    } catch (e) {
      setResult(`Error: ${(e as Error).message}`);
    }
    setLoading(false);
  };

  const handleReject = async () => {
    setLoading(true);
    try {
      await api.rejectNode(runId, waitingNodeId || undefined, comment);
      setResult("Rejected. Run terminated.");
      onResolved();
    } catch (e) {
      setResult(`Error: ${(e as Error).message}`);
    }
    setLoading(false);
  };

  return (
    <div className="approval-panel">
      <div className="approval-card">
        <div className="approval-icon">?</div>
        <h2>Approval Required</h2>
        <p className="approval-node-id">
          Node: <strong>{waitingNodeId || "unknown"}</strong>
        </p>
        <p className="approval-hint">
          The workflow has reached an approval gate. Review the output and decide how to proceed.
        </p>

        <textarea
          className="input approval-textarea"
          placeholder="Add an optional comment..."
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          rows={3}
        />

        <div className="approval-actions">
          <button
            className="btn btn-success"
            onClick={handleApprove}
            disabled={loading}
          >
            Approve
          </button>
          <button
            className="btn btn-danger"
            onClick={handleReject}
            disabled={loading}
          >
            Reject
          </button>
        </div>

        {result && (
          <div className={`approval-result ${result.includes("Error") ? "error" : "success"}`}>
            {result}
          </div>
        )}
      </div>
    </div>
  );
}
