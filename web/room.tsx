import { useEffect, useRef, useState } from "react";
import {
  CircleX,
  Play,
  Search,
  Map as MapIcon,
  WrapText,
  Link2,
  ChevronDown,
  ChevronUp,
  Users,
  Trash2,
  Copy,
  Terminal,
  Check,
  GripHorizontal,
} from "lucide-react";
import { isLanguage, languages, type Language } from "../shared/languages.ts";
import type { RunResponse } from "../shared/run-types.ts";
import { Logo } from "./language.tsx";
import type { Preferences } from "./preferences.tsx";
import { connect } from "./editor.ts";
import "./room.css";
import type { CompilerState, Problem } from "./typescript.ts";
import { version } from "typescript/package.json";

type Snapshot = {
  code: string;
  output: string;
  engine?: string;
  failed: boolean;
};
async function execute(
  roomId: string,
  code: string,
  source: string,
): Promise<Snapshot> {
  const response = await fetch("/api/run", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ roomId, code }),
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok)
    throw new Error((await response.json()).error || "Execution failed");
  const { engine, stdout, stderr, results, error }: RunResponse =
    await response.json();
  return {
    code: source,
    engine,
    output: [
      ...stdout,
      ...stderr,
      ...results,
      ...(error
        ? [error.name + ": " + error.message, ...(error.traceback || [])]
        : []),
    ].join("\n"),
    failed: !!error,
  };
}

export default function Room({
  id,
  dark,
  prefs,
}: {
  id: string;
  dark: boolean;
  prefs: Preferences;
}) {
  const [room, setRoom] = useState<{ language: Language; engine?: string }>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    fetch("/api/rooms/" + encodeURIComponent(id))
      .then((res) => res.json())
      .then(({ language, engine }) => {
        if (!isLanguage(language)) throw new Error();
        document.title = languages[language].name + " · " + id + " — Runison";
        setRoom({ language, engine });
      })
      .catch(() => setFailed(true));
  }, [id]);
  if (!room)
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
  return <Workspace id={id} {...room} dark={dark} prefs={prefs} />;
}

function Workspace({
  id,
  language,
  engine: initialEngine,
  dark,
  prefs,
}: {
  prefs: Preferences;
  id: string;
  language: Language;
  engine?: string;
  dark: boolean;
}) {
  const host = useRef<HTMLDivElement>(null),
    editor = useRef<ReturnType<typeof connect> | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [mode, setMode] = useState("NORMAL");
  const [position, setPosition] = useState("Ln 1, Col 1");
  const [wrap, setWrap] = useState(() => localStorage.runisonWrap === "true");
  // Older versions saved the default as "true" even without a user choice.
  const [map, setMap] = useState(() => localStorage.runisonMinimap === "shown");
  const [panel, setPanel] = useState<"auto" | "output" | "problems" | "closed">(
    "auto",
  );
  const [synced, sync] = useState(false);
  const [people, setPeople] = useState<string[]>([]);
  const [engine, setEngine] = useState(initialEngine);
  // sandbox-workers puts the Wasm adapter after the runtime name and version.
  const runtime = engine?.split(" / ")[0];
  const ts = language === "typescript";
  const [compiler, setCompiler] = useState<CompilerState>("loading");
  const [problems, setProblems] = useState<Problem[]>([]);
  const showingProblems =
    panel === "problems" || (panel === "auto" && problems.length > 0);
  const expanded = panel === "output" || showingProblems;
  function togglePanel(target: "output" | "problems") {
    const visible =
      target === "problems" ? showingProblems : panel === "output";
    if (visible) setPanel(problems.length ? "closed" : "auto");
    else setPanel(target);
  }
  useEffect(() => {
    if (!problems.length)
      setPanel((current) => (current === "closed" ? "auto" : current));
  }, [problems.length]);
  const [running, setRunning] = useState(false);
  const canRun = synced && !running && (!ts || compiler === "ready");
  const [result, setResult] = useState<Snapshot>();
  const [feedback, setFeedback] = useState("");
  const [height, setHeight] = useState(170);
  const timer = useRef<number>(0);
  useEffect(() => {
    const session = connect(
      host.current!,
      id,
      language,
      sync,
      setPeople,
      setPosition,
      setMode,
      setSearchOpen,
      setCompiler,
      setProblems,
    );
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
  useEffect(() => {
    localStorage.runisonWrap = String(wrap);
    const desktop = matchMedia("(min-width: 900px)");
    const layout = () => editor.current?.layout(desktop.matches && map, wrap);
    layout();
    desktop.addEventListener("change", layout);
    return () => desktop.removeEventListener("change", layout);
  }, [map, wrap, id, language]);
  async function run() {
    if (!canRun || !editor.current) return;
    const code = editor.current.read();
    setPanel("output");
    setRunning(true);
    try {
      const js = await (editor.current.compile?.(code) ?? code);
      const snapshot = await execute(id, js, code);
      if (snapshot.engine) setEngine(snapshot.engine);
      setResult(snapshot);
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
    const prefix = language === "javascript" || ts ? "//" : "#";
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
      if (
        document.querySelector("dialog[open]") ||
        e.target instanceof HTMLInputElement
      )
        return;
      if (e.altKey && e.code === "KeyZ") {
        e.preventDefault();
        setWrap((w) => !w);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key === "f") {
        e.preventDefault();
        e.stopPropagation();
        editor.current?.find();
        return;
      }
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
  const resize = (value: number) => {
    if (showingProblems) setPanel("problems");
    setHeight(Math.max(90, Math.min(window.innerHeight * 0.55, value)));
  };
  return (
    <main className="workspace" data-language={language}>
      <div className="editor-bar">
        <div className="room-language">
          <Logo language={language} />
          <span>
            {languages[language].name}
            {ts && <span className="ts-version"> {version}</span>}
          </span>
          {runtime && (
            <span className="runtime" title={engine}>
              {runtime.startsWith(languages[language].name + " ")
                ? runtime.slice(languages[language].name.length + 1)
                : runtime}
            </span>
          )}
        </div>
        <div className="actions">
          <div className="editor-tools">
            <button
              aria-label="Find and replace"
              title="Find and replace (Ctrl / ⌘ F)"
              aria-expanded={searchOpen}
              onClick={() => editor.current?.toggleSearch()}
            >
              <Search />
            </button>
            <button
              aria-label="Word wrap"
              title="Word wrap (Alt Z)"
              aria-pressed={wrap}
              onClick={() => setWrap(!wrap)}
            >
              <WrapText />
            </button>
            <button
              className="map-toggle"
              aria-label="Minimap"
              title="Minimap"
              aria-pressed={map}
              onClick={() => {
                localStorage.runisonMinimap = map ? "hidden" : "shown";
                setMap(!map);
              }}
            >
              <MapIcon />
            </button>
          </div>
          <span className="people" title={people.join(", ")}>
            <Users />
            {people.length}
          </span>
          <button
            className="share"
            title="Share room"
            onClick={() => copy("link")}
          >
            {feedback === "link" ? (
              <>
                <Check />
                Copied
              </>
            ) : (
              <>
                <Link2 />
                <span>Share room</span>
              </>
            )}
          </button>
          <button className="primary" onClick={run} disabled={!canRun}>
            <Play fill="currentColor" />
            {running ? "Running…" : "Run"}
            <kbd>⇧ ↵</kbd>
          </button>
        </div>
      </div>
      <section className="panel">
        <div className="editor" ref={host} />
        {expanded && (
          <div
            className="grip"
            role="separator"
            aria-label={showingProblems ? "Resize problems" : "Resize output"}
            tabIndex={0}
            onKeyDown={(e) => {
              const current = e.currentTarget.nextElementSibling!.clientHeight;
              if (e.key === "ArrowUp") resize(current + 20);
              if (e.key === "ArrowDown") resize(current - 20);
            }}
            onPointerDown={(e) =>
              e.currentTarget.setPointerCapture(e.pointerId)
            }
            onPointerMove={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId))
                resize(
                  e.currentTarget.parentElement!.getBoundingClientRect()
                    .bottom - e.clientY,
                );
            }}
          >
            <GripHorizontal />
          </div>
        )}
        <div
          className="output"
          style={{
            height: !expanded ? 38 : panel === "auto" ? "auto" : height,
            maxHeight:
              panel === "auto" && expanded ? "min(170px, 45%)" : undefined,
          }}
        >
          <div className="outputbar">
            <button
              className="toggle"
              aria-expanded={panel === "output"}
              aria-controls="output"
              onClick={() => togglePanel("output")}
            >
              {panel === "output" ? <ChevronDown /> : <ChevronUp />}
              <Terminal />
              Output
            </button>
            {ts && compiler === "ready" && (
              <button
                className="toggle ts-problems"
                aria-controls="problems"
                aria-expanded={showingProblems}
                onClick={() => togglePanel("problems")}
              >
                {showingProblems ? <ChevronDown /> : <ChevronUp />}
                Problems{" "}
                <span
                  className="problem-count"
                  data-errors={problems.length > 0}
                >
                  {problems.length}
                </span>
              </button>
            )}
            <span role="status">{running ? "Running…" : ""}</span>
            {!showingProblems && (
              <>
                <button
                  className="copy-run"
                  aria-label="Copy run"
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
              </>
            )}
          </div>
          {ts && (
            <div
              id="problems"
              hidden={!showingProblems}
              aria-label="TypeScript problems"
              role="region"
            >
              {problems.length === 0 ? (
                <div className="empty">No problems found.</div>
              ) : (
                problems.map((problem, index) => (
                  <button
                    key={index}
                    className="problem"
                    onClick={problem.select}
                  >
                    <CircleX aria-hidden="true" />
                    <span className="problem-code">
                      {problem.code === null ? "Runison" : "TS" + problem.code}
                    </span>
                    <span className="problem-message">{problem.message}</span>
                    <span className="problem-location">
                      Ln {problem.line}, Col {problem.column}
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
          <pre
            id="output"
            hidden={panel !== "output"}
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
      <footer className="status">
        <span className={synced ? "online" : ""}>
          {synced ? "Connected" : "Connecting…"}
        </span>
        {ts && compiler === "loading" && <span role="status">Loading TS…</span>}
        {ts && compiler === "failed" && (
          <button onClick={() => location.reload()}>TS failed · Retry</button>
        )}
        <button
          className="position"
          title="Go to line"
          onClick={() => editor.current?.goToLine()}
        >
          {position}
        </button>
        {runtime && (
          <span className="runtime" title={engine}>
            {runtime}
          </span>
        )}
        {prefs.vimMode && (
          <span
            className="vim-mode"
            role="status"
            title="Vim mode"
            data-mode={mode}
          >
            {mode}
          </span>
        )}
        <span className="width">Spaces: {prefs.tabSize}</span>
      </footer>
      {feedback === "failed" && <span role="alert">Clipboard unavailable</span>}
    </main>
  );
}
