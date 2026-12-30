import { ChevronDown, LayoutTemplate } from "lucide-react";
import {
  templates,
  isTemplate,
  templateIds,
  type Template,
} from "../shared/templates.ts";

export function TemplateSelect({
  value,
  onChange,
  disabled,
  serverOnly = false,
}: {
  value?: Template;
  onChange: (value: Template) => void;
  disabled?: boolean;
  serverOnly?: boolean;
}) {
  return (
    <span className={"field template-select" + (!value ? " compact" : "")}>
      <span className="select-wrap">
        <select
          aria-label={value ? "Starter template" : "Load template"}
          title={value ? "Starter template" : "Load template"}
          value={value ?? ""}
          disabled={disabled}
          onChange={(e) => {
            const id = e.target.value;
            if (isTemplate(id)) onChange(id);
          }}
        >
          {!value && (
            <option value="" disabled>
              Templates
            </option>
          )}
          {(serverOnly ? [true] : [false, true]).map((server) => (
            <optgroup
              key={String(server)}
              label={server ? "HTTP server · Serve" : "Script · Run"}
            >
              {templateIds
                .filter((id) => templates[id].server === server)
                .map((id) => (
                  <option key={id} value={id}>
                    {templates[id].title}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
        {!value && (
          <LayoutTemplate className="template-icon" aria-hidden="true" />
        )}
        <ChevronDown aria-hidden="true" />
      </span>
    </span>
  );
}
