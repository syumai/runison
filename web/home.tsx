import { available } from "../shared/language-starters.ts";
import { projects, type ProjectId } from "../shared/projects.ts";
import { TemplateSelect } from "./template-select.tsx";
import {
  templates,
  defaultTemplate,
  type Template,
} from "../shared/templates.ts";
import { useState, type FormEvent } from "react";
import {
  Plus,
  Link2,
  ArrowRight,
  Users,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import { languages, type Language, validRoomId } from "../shared/languages.ts";
import { Logo } from "./language.tsx";

export function Home() {
  const [join, setJoin] = useState(false);
  const [language, choose] = useState<Language>("javascript");
  const [multi, setMulti] = useState(false);
  const [selectedProject, setProject] = useState<ProjectId>("basic");
  const [choice, setChoice] = useState<Template>();
  const project = available(selectedProject, language)
    ? selectedProject
    : "basic";
  const template =
    choice && available(choice, language) ? choice : defaultTemplate(language);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function open(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    if (join) {
      let id = String(new FormData(e.currentTarget).get("room")).trim();
      try {
        if (id.includes("/"))
          id = decodeURIComponent(
            new URL(id, location.origin).pathname.match(
              /^\/rooms\/([^/]+)\/?$/,
            )?.[1] ?? "",
          );
      } catch {
        id = "";
      }
      if (!validRoomId(id))
        return setError("Enter a room link or an ID of up to 20 characters.");
      location.assign("/rooms/" + encodeURIComponent(id));
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          language,
          multi,
          template: multi ? project : template,
        }),
      });
      if (!res.ok) throw new Error();
      location.assign("/rooms/" + (await res.json()).id);
    } catch {
      setBusy(false);
      setError("Could not create the room. Please try again.");
    }
  }
  return (
    <main className="home">
      <section className="hero">
        <div>
          <h1>
            Code together.
            <br />
            <em>Run in sync.</em>
          </h1>
          <p>
            Write and run code together in real time.
            <br />
            Preview HTML or share a live HTTP server.
          </p>
        </div>
        <img src="/keys.svg" width="460" height="270" alt="" />
      </section>
      <section className="card">
        <div className="tabs">
          {["New room", "Join room"].map((label, i) => (
            <button
              key={label}
              aria-pressed={join === !!i}
              onClick={() => {
                setJoin(!!i);
                setError("");
              }}
            >
              {i ? <Link2 /> : <Plus />}
              {label}
            </button>
          ))}
        </div>
        <form onSubmit={open}>
          {join ? (
            <label className="field">
              Room link or ID
              <input
                name="room"
                aria-invalid={!!error}
                aria-describedby={error ? "room-error" : undefined}
                onChange={() => setError("")}
                placeholder="Paste a room link or enter an ID"
                required
                autoFocus
              />
            </label>
          ) : (
            <fieldset>
              <legend>Choose a language</legend>
              <div className="choices">
                {(Object.keys(languages) as Language[]).map((l) => (
                  <label key={l}>
                    <input
                      type="radio"
                      name="language"
                      value={l}
                      checked={l === language}
                      onChange={() => choose(l)}
                    />
                    <Logo language={l} />
                    {languages[l].name}
                  </label>
                ))}
              </div>
              <div className="starter-row">
                <label className="check-row multi-choice">
                  <input
                    type="checkbox"
                    name="multi"
                    checked={multi}
                    onChange={(e) => setMulti(e.target.checked)}
                  />
                  Multiple files
                </label>
                <div className="starter-choice">
                  <span>Template</span>
                  {multi ? (
                    <TemplateSelect
                      language={language}
                      multi
                      value={project}
                      onChange={setProject}
                    />
                  ) : (
                    <TemplateSelect
                      language={language}
                      value={template}
                      onChange={setChoice}
                    />
                  )}
                </div>
              </div>
              <p className="starter-hint" aria-live="polite">
                {multi
                  ? projects[project].description
                  : language === "typescript" && template === "console"
                    ? "Click the type beside // ^? to inspect it, then press Run to see the output."
                    : templates[template].description}
              </p>
            </fieldset>
          )}
          {error && (
            <p id="room-error" role="alert">
              {error}
            </p>
          )}
          <button className="primary" disabled={busy}>
            {busy ? "Creating…" : join ? "Join room" : "Create room"}
            <ArrowRight />
          </button>
        </form>
      </section>
      <div className="features">
        <span>
          <Users />
          Live collaboration
        </span>
        <span>
          <Terminal />
          Sandboxed execution
        </span>
        <span>
          <ShieldCheck />
          No sign-up required
        </span>
      </div>
    </main>
  );
}
