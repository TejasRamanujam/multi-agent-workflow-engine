import { useState } from "react";

interface NodeType {
  type: string;
  label: string;
  description: string;
  icon: string;
}

const NODE_TYPES: NodeType[] = [
  { type: "prompt", label: "Prompt", description: "AI prompt execution node", icon: ">" },
  { type: "bash", label: "Bash", description: "Shell command execution", icon: "$" },
  { type: "loop", label: "Loop", description: "Repeated execution until condition", icon: "~" },
  { type: "approval", label: "Approval", description: "Human-in-the-loop approval gate", icon: "?" },
];

export default function NodePalette() {
  const [dragType, setDragType] = useState<string | null>(null);

  const handleDragStart = (e: React.DragEvent, nodeType: string) => {
    e.dataTransfer.setData("application/node-type", nodeType);
    e.dataTransfer.effectAllowed = "copy";
    setDragType(nodeType);
  };

  const handleDragEnd = () => setDragType(null);

  return (
    <div className="node-palette">
      <h3 className="palette-title">Node Types</h3>
      <p className="palette-subtitle">Drag nodes to the editor</p>
      <div className="palette-nodes">
        {NODE_TYPES.map((nt) => (
          <div
            key={nt.type}
            className={`palette-node palette-node-${nt.type} ${dragType === nt.type ? "dragging" : ""}`}
            draggable
            onDragStart={(e) => handleDragStart(e, nt.type)}
            onDragEnd={handleDragEnd}
          >
            <span className="palette-icon">{nt.icon}</span>
            <div>
              <div className="palette-label">{nt.label}</div>
              <div className="palette-desc">{nt.description}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
