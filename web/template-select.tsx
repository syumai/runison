import { available } from "../shared/language-starters.ts";
import type { Language } from "../shared/languages.ts";
import { projects, isProject, type ProjectId } from "../shared/projects.ts";
import { ChevronDown, LayoutTemplate } from "lucide-react";
import { templates, isTemplate, type Template } from "../shared/templates.ts";

type Props = { language: Language; disabled?: boolean } & (
  | {
      multi: true;
      value: ProjectId;
      onChange: (value: ProjectId) => void;
      serverOnly?: never;
    }
  | {
      multi?: false;
      value?: Template;
      onChange: (value: Template) => void;
      serverOnly?: boolean;
    }
);
export function TemplateSelect(props: Props) {
  const { value, disabled, serverOnly } = props;
  const options = Object.entries(props.multi ? projects : templates).filter(
    ([id]) => available(id, props.language),
  );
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
            if (props.multi) {
              if (isProject(id)) props.onChange(id);
            } else if (isTemplate(id)) props.onChange(id);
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
              {options
                .filter(([, option]) => option.server === server)
                .map(([id, option]) => (
                  <option key={id} value={id}>
                    {option.title}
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
