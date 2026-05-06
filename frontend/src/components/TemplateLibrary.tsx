import { useEffect, useState } from "react";
import { api } from "../api";
import type { WorkflowTemplate } from "../types";

interface Props {
  onUseTemplate: (yaml: string) => void;
}

const CATEGORY_COLORS: Record<string, string> = {
  development: "#3b82f6",
  testing: "#22c55e",
  general: "#8b5cf6",
};

export default function TemplateLibrary({ onUseTemplate }: Props) {
  const [templates, setTemplates] = useState<WorkflowTemplate[]>([]);
  const [preview, setPreview] = useState<WorkflowTemplate | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.listTemplates().then((data) => {
      setTemplates(data);
      setLoading(false);
    }).catch(() => setLoading(false));
  }, []);

  if (loading) {
    return <div className="template-library"><p>Loading templates...</p></div>;
  }

  return (
    <div className="template-library">
      <h2>Workflow Templates</h2>
      <p className="template-subtitle">
        Choose a template to get started quickly
      </p>

      {templates.length === 0 && (
        <div className="empty-state">
          <p>No templates available. Start by creating a workflow in the Workflows tab.</p>
        </div>
      )}

      <div className="template-grid">
        {templates.map((t) => (
          <div
            key={t.id}
            className="template-card"
            onClick={() => setPreview(t)}
          >
            <div
              className="template-card-header"
              style={{ backgroundColor: CATEGORY_COLORS[t.category] || "#8b5cf6" }}
            >
              <h3>{t.name}</h3>
              <span className="template-category">{t.category}</span>
            </div>
            <p className="template-card-desc">{t.description}</p>
            <div className="template-card-footer">
              <span className="template-usage">Used {t.usage_count} times</span>
              <button
                className="btn btn-small btn-primary"
                onClick={(e) => {
                  e.stopPropagation();
                  onUseTemplate(t.yaml_definition);
                }}
              >
                Use Template
              </button>
            </div>
          </div>
        ))}
      </div>

      {preview && (
        <div className="modal-overlay" onClick={() => setPreview(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>{preview.name}</h2>
              <button className="btn-close" onClick={() => setPreview(null)}>x</button>
            </div>
            <p className="modal-desc">{preview.description}</p>
            <h4>YAML Definition</h4>
            <pre className="yaml-preview">{preview.yaml_definition}</pre>
            <div className="modal-actions">
              <button
                className="btn btn-primary"
                onClick={() => {
                  onUseTemplate(preview.yaml_definition);
                  setPreview(null);
                }}
              >
                Use This Template
              </button>
              <button className="btn btn-secondary" onClick={() => setPreview(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
