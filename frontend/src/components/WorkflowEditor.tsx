import { useState, useEffect, useCallback } from "react";
import NodePalette from "./NodePalette";
import { api } from "../api";

const DEFAULT_YAML = `nodes:
  - id: step1
    type: prompt
    prompt: "Analyze the task and create a plan."

  - id: step2
    type: bash
    depends_on: [step1]
    bash: "echo 'Executing plan...'"

  - id: step3
    type: approval
    depends_on: [step2]
    prompt: "Review the output and approve."`;

interface ParsedNode {
  id: string;
  type: string;
  depends_on: string[];
  [key: string]: unknown;
}

export default function WorkflowEditor() {
  const [yamlText, setYamlText] = useState(DEFAULT_YAML);
  const [parsedNodes, setParsedNodes] = useState<ParsedNode[]>([]);
  const [selectedNode, setSelectedNode] = useState<ParsedNode | null>(null);
  const [saveName, setSaveName] = useState("");
  const [saveDesc, setSaveDesc] = useState("");
  const [saveStatus, setSaveStatus] = useState<string | null>(null);

  const parseYaml = useCallback((text: string) => {
    try {
      // Simple YAML-ish parser for display
      const lines = text.split("\n");
      const nodes: ParsedNode[] = [];
      let current: ParsedNode | null = null;
      let indentLevel = 0;

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith("#")) continue;

        const leading = line.length - line.trimStart().length;
        if (leading < indentLevel && current) {
          nodes.push({ ...current });
          current = null;
        }

        if (trimmed.startsWith("- id:")) {
          if (current) nodes.push({ ...current });
          current = { id: trimmed.replace("- id:", "").trim(), type: "prompt", depends_on: [] };
          indentLevel = leading;
        } else if (trimmed.startsWith("type:") && current) {
          current.type = trimmed.replace("type:", "").trim();
        } else if (trimmed.startsWith("depends_on:") && current) {
          // later parsing
        }
      }
      if (current) nodes.push({ ...current });

      setParsedNodes(nodes.length > 0 ? nodes : []);
      return true;
    } catch {
      return false;
    }
  }, []);

  useEffect(() => {
    parseYaml(yamlText);
  }, [yamlText, parseYaml]);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const nodeType = e.dataTransfer.getData("application/node-type");
    if (!nodeType) return;

    const nodeId = `node_${Date.now()}`;
    const newNode = `  - id: ${nodeId}
    type: ${nodeType}
    prompt: "New ${nodeType} node"\n`;
    setYamlText((prev) => prev + newNode);
  };

  const handleDragOver = (e: React.DragEvent) => e.preventDefault();

  const handleSave = async () => {
    if (!saveName.trim()) {
      setSaveStatus("Please enter a name");
      return;
    }
    try {
      await api.createWorkflow({ name: saveName, description: saveDesc, yaml_definition: yamlText });
      setSaveStatus("Saved successfully!");
      setSaveName("");
      setSaveDesc("");
    } catch (e) {
      setSaveStatus(`Save failed: ${(e as Error).message}`);
    }
  };

  const handleValidate = async () => {
    try {
      const result = await api.validate(yamlText);
      if (result.valid) {
        setSaveStatus(`Valid workflow: ${result.nodes} nodes, order: ${result.order?.join(" -> ")}`);
      } else {
        setSaveStatus(`Invalid: ${result.error}`);
      }
    } catch (e) {
      setSaveStatus(`Validation error: ${(e as Error).message}`);
    }
  };

  return (
    <div className="workflow-editor">
      <NodePalette />

      <div className="editor-canvas" onDrop={handleDrop} onDragOver={handleDragOver}>
        <div className="editor-toolbar">
          <h2>Workflow Definition (YAML)</h2>
          <div className="editor-actions">
            <button className="btn btn-secondary" onClick={handleValidate}>Validate</button>
            <button className="btn btn-primary" onClick={handleSave}>Save Workflow</button>
          </div>
        </div>

        <div className="editor-main">
          <textarea
            className="yaml-editor"
            value={yamlText}
            onChange={(e) => setYamlText(e.target.value)}
            spellCheck={false}
          />

          <div className="dag-preview">
            <h3>DAG Preview</h3>
            {parsedNodes.length === 0 && (
              <p className="preview-empty">Enter YAML to see the DAG visualization</p>
            )}
            <div className="dag-nodes">
              {parsedNodes.map((node, idx) => (
                <div
                  key={node.id}
                  className={`dag-node dag-node-${node.type}`}
                  onClick={() => setSelectedNode(node)}
                >
                  <span className="dag-node-id">{node.id}</span>
                  <span className="dag-node-type">{node.type}</span>
                  {idx < parsedNodes.length - 1 && <div className="dag-arrow">↓</div>}
                </div>
              ))}
            </div>
          </div>
        </div>

        {saveStatus && (
          <div className={`save-status ${saveStatus.includes("fail") || saveStatus.includes("Invalid") || saveStatus.includes("error") ? "error" : ""}`}>
            {saveStatus}
          </div>
        )}

        <div className="save-form">
          <input
            type="text"
            placeholder="Workflow name"
            value={saveName}
            onChange={(e) => setSaveName(e.target.value)}
            className="input"
          />
          <input
            type="text"
            placeholder="Description (optional)"
            value={saveDesc}
            onChange={(e) => setSaveDesc(e.target.value)}
            className="input"
          />
        </div>
      </div>

      {selectedNode && (
        <div className="properties-panel">
          <h3>Properties: {selectedNode.id}</h3>
          <div className="prop-table">
            <div className="prop-row">
              <span className="prop-key">Type</span>
              <span className="prop-value">{selectedNode.type}</span>
            </div>
            <div className="prop-row">
              <span className="prop-key">ID</span>
              <span className="prop-value">{selectedNode.id}</span>
            </div>
          </div>
          <button className="btn btn-secondary" onClick={() => setSelectedNode(null)}>Close</button>
        </div>
      )}
    </div>
  );
}
