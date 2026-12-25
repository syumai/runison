import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  Play,
  Link2,
  Settings2,
  Users,
  Trash2,
  Copy,
  Terminal,
  Check,
  X,
  GripHorizontal,
} from "lucide-react";
import { isLanguage, languages, type Language } from "../shared/languages.ts";
import type { RunResponse } from "../shared/run-types.ts";
import { Logo } from "./language.tsx";
import { connect, defaults } from "./editor.ts";
import { remember } from "./recent.ts";
import "./room.css";

type Snapshot = {
  code: string;
  output: string;
  failed: boolean;
  duration?: number;
};
async function execute(roomId: string, code: string): Promise<Snapshot> {
  const response = await fetch("/api/run", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ roomId, code }),
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok)
    throw new Error((await response.json()).error || "Execution failed");
  const { stdout, stderr, results, error, durationMs }: RunResponse =
    await response.json();
  return {
    code,
    output: [
      ...stdout,
      ...stderr,
      ...results,
      ...(error
        ? [error.name + ": " + error.message, ...(error.traceback || [])]
        : []),
    ].join("\n"),
    failed: !!error,
    duration: durationMs,
  };
}

export default function Room({ id, dark }: { id: string; dark: boolean }) {
  const [language, setLanguage] = useState<Language>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    fetch("/api/rooms/" + encodeURIComponent(id))
      .then((res) => res.json())
      .then(({ language }) => {
        if (!isLanguage(language)) throw new Error();
        remember(id, language);
        document.title = languages[language].name + " · " + id + " — Runison";
        setLanguage(language);
      })
      .catch(() => setFailed(true));
  }, [id]);
  if (!language)
    return (
      <main>
        {failed ? (
          <p role="alert">
            Could not open room. <a href="/">Back home</a>
          </p>
        ) : (
          "Opening room…"
        )}
      </main>
    );
  return <Workspace id={id} language={language} dark={dark} />;
}

function Workspace({
  id,
  language,
  dark,
}: {
  id: string;
  language: Language;
  dark: boolean;
}) {
  const host = useRef<HTMLDivElement>(null),
    editor = useRef<ReturnType<typeof connect> | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [prefs, setPrefs] = useState(defaults);
  const [synced, sync] = useState(false);
  const [people, setPeople] = useState<string[]>([]);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<Snapshot>();
  const [feedback, setFeedback] = useState("");
  const [height, setHeight] = useState(220);
  const timer = useRef<number>(0);
  useEffect(() => {
    const session = connect(host.current!, id, language, sync, setPeople);
    editor.current = session;
    return () => {
      session.destroy();
      clearTimeout(timer.current);
    };
  }, [id, language]);
  useEffect(
    () => editor.current?.configure(prefs, dark),
    [prefs, dark, id, language],
  );
  async function run() {
    if (running || !synced || !editor.current) return;
    const code = editor.current.read();
    setRunning(true);
    try {
      setResult(await execute(id, code));
    } catch (e) {
      setResult({
        code,
        failed: true,
        output: e instanceof Error ? e.message : "Execution failed",
      });
    } finally {
      setRunning(false);
    }
  }
  async function copy(kind: "link" | "run") {
    const prefix = language === "javascript" ? "//" : "#";
    const value =
      kind === "link"
        ? location.href
        : [
            prefix + " ===== Code =====",
            result?.code ?? editor.current?.read(),
            "",
            prefix + " ===== Output =====",
            result?.output,
          ].join("\n");
    try {
      await navigator.clipboard.writeText(value);
      setFeedback(kind);
    } catch {
      setFeedback("failed");
    }
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setFeedback(""), 2000);
  }
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (dialog.current?.open) return;
      if ((e.shiftKey || e.metaKey || e.ctrlKey) && e.key === "Enter") {
        e.preventDefault();
        void run();
      }
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.code === "KeyC") {
        e.preventDefault();
        void copy("run");
      }
    }
    window.addEventListener("keydown", shortcut, true);
    return () => window.removeEventListener("keydown", shortcut, true);
  });
  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const name = String(data.get("name")).trim() || prefs.name;
    const options = {
      vimMode: data.has("vim"),
      tabSize: Number(data.get("width")),
    };
    localStorage["jsplayground-username"] = name;
    localStorage["jsplayground-options"] = JSON.stringify(options);
    setPrefs({ name, ...options });
    dialog.current?.close();
  }
  const resize = (value: number) =>
    setHeight(Math.max(90, Math.min(window.innerHeight * 0.55, value)));
  return (
    <main className="workspace">
      <div className="bar">
        <div className="filename">
          <Logo language={language} />
          <b>{languages[language].name}</b>
          <code>{id}</code>
        </div>
        <div className="actions">
          <span className="people" title={people.join(", ")}>
            <Users />
            {people.length}
          </span>
          <button
            className="icon"
            aria-label="Settings"
            onClick={() => {
              dialog.current?.querySelector("form")?.reset();
              dialog.current?.showModal();
            }}
          >
            <Settings2 />
          </button>
          <button className="share" onClick={() => copy("link")}>
            {feedback === "link" ? (
              <>
                <Check />
                Copied
              </>
            ) : (
              <>
                <Link2 />
                Share room
              </>
            )}
          </button>
          <button
            className="primary"
            onClick={run}
            disabled={!synced || running}
          >
            <Play fill="currentColor" />
            {running ? "Running…" : "Run"}
            <kbd>⇧ ↵</kbd>
          </button>
        </div>
      </div>
      <section className="panel">
        <div className="filetab">
          <code>main.{languages[language].extension}</code>
          <span className={synced ? "online" : ""}>
            {synced ? "Connected" : "Connecting…"}
          </span>
        </div>
        <div className="editor" ref={host} />
        <div
          className="grip"
          role="separator"
          aria-label="Resize output"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "ArrowUp") resize(height + 20);
            if (e.key === "ArrowDown") resize(height - 20);
          }}
          onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
          onPointerMove={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId))
              resize(
                e.currentTarget.parentElement!.getBoundingClientRect().bottom -
                  e.clientY,
              );
          }}
        >
          <GripHorizontal />
        </div>
        <div className="output" style={{ height }}>
          <div className="outputbar">
            <Terminal />
            Output
            <small>
              {running
                ? "Running…"
                : result?.duration !== undefined
                  ? result.duration + " ms"
                  : ""}
            </small>
            <button
              onClick={() => copy("run")}
              title="Copy code and output (Ctrl+Shift+C)"
            >
              {feedback === "run" ? (
                <>
                  <Check />
                  Copied
                </>
              ) : (
                <>
                  <Copy />
                  Copy run
                </>
              )}
            </button>
            <button
              aria-label="Clear output"
              onClick={() => setResult(undefined)}
            >
              <Trash2 />
            </button>
          </div>
          <pre
            aria-live="polite"
            className={result?.failed ? "failed" : !result ? "empty" : ""}
          >
            {running
              ? ""
              : result
                ? result.output || "No output"
                : "Run your code to see output here."}
          </pre>
        </div>
      </section>
      {feedback === "failed" && <span role="alert">Clipboard unavailable</span>}
      <dialog ref={dialog}>
        <form onSubmit={save}>
          <h2>
            Settings
            <button
              type="button"
              aria-label="Close"
              onClick={() => dialog.current?.close()}
            >
              <X />
            </button>
          </h2>
          <label>
            Display name
            <input
              name="name"
              defaultValue={prefs.name}
              maxLength={32}
              required
            />
          </label>
          <label>
            Tab width
            <select name="width" defaultValue={prefs.tabSize}>
              {[2, 4, 8].map((n) => (
                <option key={n} value={n}>
                  {n} spaces
                </option>
              ))}
            </select>
          </label>
          <label>
            <input type="checkbox" name="vim" defaultChecked={prefs.vimMode} />{" "}
            Vim mode
          </label>
          <button className="primary">Save settings</button>
        </form>
      </dialog>
    </main>
  );
}
