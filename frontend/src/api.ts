import type { WorkflowDefinition, WorkflowRun, WorkflowTemplate } from "./types";

const BASE = "/api";

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${url}`, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail || "Request failed");
  }
  return res.json();
}

export const api = {
  // Workflows
  listWorkflows: () => request<WorkflowDefinition[]>("/workflows"),
  getWorkflow: (id: number) => request<WorkflowDefinition>(`/workflows/${id}`),
  createWorkflow: (data: { name: string; description?: string; yaml_definition: string }) =>
    request<WorkflowDefinition>("/workflows", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  updateWorkflow: (id: number, data: { name?: string; description?: string; yaml_definition?: string }) =>
    request<WorkflowDefinition>(`/workflows/${id}`, {
      method: "PUT",
      body: JSON.stringify(data),
    }),
  deleteWorkflow: (id: number) =>
    request<{ deleted: boolean }>(`/workflows/${id}`, { method: "DELETE" }),

  // Runs
  triggerRun: (workflowId: number) =>
    request<{ run_id: number; status: string }>(`/workflows/${workflowId}/run`, { method: "POST" }),
  listRuns: (workflowId?: number) => {
    const qs = workflowId ? `?workflow_id=${workflowId}` : "";
    return request<WorkflowRun[]>(`/runs${qs}`);
  },
  getRun: (id: number) => request<WorkflowRun>(`/runs/${id}`),
  approveNode: (runId: number, approvedNodeId?: string, comment?: string) =>
    request<{ status: string }>(`/runs/${runId}/approve`, {
      method: "POST",
      body: JSON.stringify({ approved_node_id: approvedNodeId, comment }),
    }),
  rejectNode: (runId: number, approvedNodeId?: string, comment?: string) =>
    request<{ status: string }>(`/runs/${runId}/reject`, {
      method: "POST",
      body: JSON.stringify({ approved_node_id: approvedNodeId, comment }),
    }),

  // Templates
  listTemplates: () => request<WorkflowTemplate[]>("/templates"),
  getTemplate: (id: number) => request<WorkflowTemplate>(`/templates/${id}`),

  // Validate
  validate: (yaml_definition: string) =>
    request<{ valid: boolean; order?: string[]; nodes?: number; error?: string }>("/validate", {
      method: "POST",
      body: JSON.stringify({ name: "_", yaml_definition }),
    }),
};
