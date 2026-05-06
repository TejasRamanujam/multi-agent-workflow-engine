export interface WorkflowDefinition {
  id: number;
  name: string;
  description: string | null;
  yaml_definition: string;
  version: number;
  created_at: string;
}

export interface WorkflowRun {
  id: number;
  definition_id: number;
  status: "pending" | "running" | "completed" | "failed" | "waiting_approval";
  triggered_by: string;
  started_at: string | null;
  completed_at: string | null;
  context_data: Record<string, unknown>;
  node_executions: NodeExecution[];
}

export interface NodeExecution {
  id: number;
  node_id: string;
  node_type: "prompt" | "bash" | "loop" | "approval";
  status: "pending" | "running" | "completed" | "failed" | "waiting_approval";
  input_data: Record<string, unknown>;
  output_data: Record<string, unknown>;
  error_message: string | null;
  started_at: string | null;
  completed_at: string | null;
  attempts: number;
}

export interface WorkflowTemplate {
  id: number;
  name: string;
  description: string | null;
  yaml_definition: string;
  category: string;
  usage_count: number;
}

export interface WSMessage {
  type: "node_started" | "node_completed" | "node_failed" | "run_completed" | "waiting_approval";
  node_id?: string;
  node_type?: string;
  output?: Record<string, unknown>;
  status?: string;
  error?: string;
  data?: Record<string, unknown>;
  results?: Record<string, unknown>;
}
