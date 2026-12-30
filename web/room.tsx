import { usesTsx } from "../shared/esm-starters.ts";
import { available } from "../shared/language-starters.ts";
import { TemplateSelect } from "./template-select.tsx";
import { templates, templateIds, type Template } from "../shared/templates.ts";
import {
  RunMode,
  ServerBar,
  launch,
  shutdown,
  type Server,
} from "./hosting.tsx";
import { FileBar, RoomSettings, type TabControl } from "./files.tsx";
import { main, type SourceFile } from "./project.ts";
import { pack, esmMode } from "./pack.ts";
import { useEffect, useRef, useState } from "react";
import {
  CircleX,
  Play,
  Globe,
  Search,
  Map as MapIcon,
  WrapText,
  Link2,
  X,
  Users,
  Trash2,
  Copy,
  Terminal,
  Check,
  GripHorizontal,
  Columns2,
  Rows2,
  Maximize2,
  Minimize2,
  Eye,
} from "lucide-react";
import { isLanguage, languages, type Language } from "../shared/languages.ts";
import type { RunResponse } from "../shared/run-types.ts";
import { Preview } from "./preview.tsx";
import { Logo } from "./language.tsx";
import type { Preferences } from "./preferences.tsx";
import { connect } from "./editor.ts";
import "./room.css";
import type { CompilerState, Problem } from "./typescript.ts";
import { version } from "typescript/package.json";

type Snapshot = {
  code: string;
  output: string;
  html?: string;
  engine?: string;
  failed: boolean;
};
function previewHtml(stdout: string[], results: string[]) {
  const text = stdout.join("\n").trim() || results.join("\n");
  if (/^\s*<(?:!doctype\s+html|[a-z][\w-]*(?:\s|\/?>)|!--)/i.test(text))
    return text;
}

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
    html: !error && !stderr.length ? previewHtml(stdout, results) : undefined,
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
  const tabControl = useRef<TabControl>(null);
  const [files, setFiles] = useState<SourceFile[]>([]);
  const [current, select] = useState(main);
  const active = files.find((f) => f.id === current) ?? files[0];
  const [searchOpen, setSearchOpen] = useState(false);
  const [mode, setMode] = useState("Normal");
  const [position, setPosition] = useState("Ln 1, Col 1");
  const [wrap, setWrap] = useState(() => localStorage.runisonWrap === "true");
  // Older versions saved the default as "true" even without a user choice.
  const [map, setMap] = useState(() => localStorage.runisonMinimap === "shown");
  const [panel, setPanel] = useState<
    "auto" | "output" | "preview" | "problems" | "closed"
  >("auto");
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
  const preview = panel === "preview";
  const panelName = preview
    ? "preview"
    : showingProblems
      ? "problems"
      : "output";
  const expanded = panel === "output" || preview || showingProblems;
  const [wide, setWide] = useState(
    () => matchMedia("(min-width: 840px)").matches,
  );
  useEffect(() => {
    const query = matchMedia("(min-width: 840px)");
    const update = () => setWide(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  const [dockRight, setDockRight] = useState(
    () =>
      (localStorage.runisonPanelDock ?? localStorage.runisonPreviewDock) ===
      "right",
  );
  const [maximized, maximize] = useState(false);
  const maximizeLabel = (maximized ? "Restore " : "Maximize ") + panelName;
  const [width, setWidth] = useState(45);
  const [height, setHeight] = useState(240);
  const side = expanded && wide && dockRight && !maximized;
  function togglePanel(target: "output" | "problems" | "preview") {
    const visible = target === "problems" ? showingProblems : panel === target;
    if (visible) {
      maximize(false);
      setPanel(problems.length ? "closed" : "auto");
    } else setPanel(target);
  }
  useEffect(() => {
    if (!problems.length)
      setPanel((current) => (current === "closed" ? "auto" : current));
  }, [problems.length]);
  const [http, setHttp] = useState(false);
  const templateDialog = useRef<HTMLDialogElement>(null);
  const beforeTemplate = useRef("");
  const [templateError, setTemplateError] = useState("");
  const [codeChanged, setCodeChanged] = useState(false);
  const [template, setTemplate] = useState<Template>("counter");
  const [modeSwitch, setModeSwitch] = useState(false);
  function promptTemplate(id: Template, switching = false) {
    if (!editor.current) return;
    beforeTemplate.current = editor.current.read();
    setTemplateError("");
    setCodeChanged(false);
    setTemplate(id);
    setModeSwitch(switching);
    templateDialog.current?.showModal();
  }
  function changeMode(serve: boolean) {
    if (serve === http || !editor.current) return;
    if (!serve) return setHttp(false);
    promptTemplate("counter", true);
  }
  function chooseTemplate(replace: boolean) {
    const session = editor.current;
    if (!session || !synced) return;
    if (replace) {
      const latest = session.read();
      if (latest !== beforeTemplate.current) {
        beforeTemplate.current = latest;
        setCodeChanged(true);
        return;
      }
      select(main);
      if (ts) {
        const problem = session.files.configure(
          session.files.enabled(),
          usesTsx(language, template),
        );
        if (problem) {
          setTemplateError(problem);
          return;
        }
      }
      session.replaceEntry(templates[template].code(language));
      if (!server) {
        setResult(undefined);
        setPanel("auto");
      }
      maximize(false);
    }
    templateDialog.current?.close();
    setHttp(templates[template].server);
  }
  const [server, setServer] = useState<Server>();
  const [reload, refresh] = useState(0);
  function clearServer() {
    setServer(undefined);
    setPanel("output");
    setResult(
      (prev) => prev && { ...prev, output: "Server stopped", failed: false },
    );
  }
  async function stopServer() {
    if (server) await shutdown(server);
    clearServer();
  }
  useEffect(() => {
    if (!server) return;
    const timer = setTimeout(
      clearServer,
      Math.max(0, server.expiresAt - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [server]);
  useEffect(() => {
    editor.current?.serverMode(http);
  }, [http, synced]);
  const [running, setRunning] = useState(false);
  const canRun = synced && !running && (!ts || compiler === "ready");
  const [result, setResult] = useState<Snapshot>();
  const [feedback, setFeedback] = useState("");

  const timer = useRef<number>(0);
  useEffect(() => {
    let firstSync = true;
    const session = connect(
      host.current!,
      id,
      language,
      (ready) => {
        if (ready && firstSync) {
          firstSync = false;
          const code = session.read();
          setHttp(
            session.files.startsInServerMode() ||
              templateIds.some(
                (id) =>
                  available(id, language) &&
                  templates[id].server &&
                  templates[id].code(language) === code,
              ),
          );
        }
        sync(ready);
      },
      setPeople,
      setPosition,
      setMode,
      setSearchOpen,
      setCompiler,
      setProblems,
      setFiles,
      (command) =>
        tabControl.current
          ? tabControl.current(command)
          : "Enable multiple files in Room settings",
    );
    editor.current = session;
    return () => {
      session.destroy();
      clearTimeout(timer.current);
    };
  }, [id, language]);
  useEffect(() => {
    const session = editor.current;
    if (!session) return;
    if (!active || active.id !== current) select(main);
    session.open(active ?? session.files.entry);
    session.configure(prefs, dark);
  }, [active, current, prefs, dark, id, language, files]);
  useEffect(() => {
    localStorage.runisonWrap = String(wrap);
    const desktop = matchMedia("(min-width: 900px)");
    const layout = () => editor.current?.layout(desktop.matches && map, wrap);
    layout();
    desktop.addEventListener("change", layout);
    return () => desktop.removeEventListener("change", layout);
  }, [map, wrap, id, language, active]);
  async function run() {
    if (!canRun || !editor.current) return;
    const code = editor.current.read();
    if (!preview) setPanel("output");
    setRunning(true);
    try {
      const session = editor.current;
      if (server) {
        await shutdown(server);
        setServer(undefined);
      }
      const entry = session.files.entry.path;
      const sources = files.length ? session.files.sources() : undefined;
      const source = sources
        ? Object.entries(sources)
            .map(([name, text]) => "===== " + name + " =====\n" + text)
            .join("\n\n")
        : code;
      const modules = sources ?? { [entry]: code };
      const mode = esmMode(language, entry, modules, http);
      const esm = mode
        ? await (await import("./esm.ts")).bundle(entry, modules, mode)
        : undefined;
      if (esm?.html) {
        setResult({
          code: source,
          html: esm.html,
          output: "Browser module · See Preview for output",
          failed: false,
        });
        setPanel("preview");
        return;
      }
      if (http) {
        const started = await launch(
          language,
          esm?.code ??
            (await pack(
              language,
              entry,
              modules,
              true,
              (await import("../shared/guest-http.txt?raw")).default,
            )),
        );
        setServer(started);
        setResult({
          code: source,
          output: languages[language].name + " HTTP server\n" + started.url,
          failed: false,
        });
        setPanel("preview");
        return;
      }
      const js =
        esm?.code ??
        (sources
          ? await pack(language, entry, sources)
          : await (session.compile?.(code) ?? code));
      const snapshot = await execute(id, js, source);
      if (snapshot.engine) setEngine(snapshot.engine);
      setResult(snapshot);
      const showPreview =
        snapshot.html && !(result?.html && panel === "output");
      setPanel(showPreview ? "preview" : "output");
    } catch (e) {
      setPanel("output");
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
      if (e.key === "Escape" && maximized) {
        maximize(false);
        return;
      }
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
    if (side) {
      setWidth(
        (Math.max(400, Math.min(window.innerWidth * 0.68, value)) /
          window.innerWidth) *
          100,
      );
      return;
    }
    setHeight(Math.max(100, Math.min(window.innerHeight * 0.65, value)));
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
          {!files.length && (
            <TemplateSelect
              language={language}
              disabled={!synced || running}
              onChange={(id) => promptTemplate(id)}
            />
          )}
        </div>
        <div className="actions">
          <div className="editor-tools">
            <RoomSettings
              project={editor.current?.files}
              enabled={files.length > 0}
              ready={synced}
            />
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
          <div className="run-buttons" role="group" aria-label="Execution">
            <button
              title={
                http
                  ? "Start HTTP server"
                  : files.length
                    ? "Run " + files[0].path
                    : "Run"
              }
              className="primary"
              onClick={run}
              disabled={!canRun}
            >
              {http ? <Globe /> : <Play fill="currentColor" />}
              {running ? "Running…" : http ? "Serve" : "Run"}
              <kbd>⇧ ↵</kbd>
            </button>
            <RunMode
              language={language}
              server={http}
              disabled={!synced || running}
              onChange={changeMode}
            />
          </div>
        </div>
      </div>
      <dialog
        ref={templateDialog}
        aria-labelledby="template-title"
        className="template-dialog"
      >
        <form method="dialog">
          <h2 id="template-title">
            {modeSwitch ? "Use a server template?" : "Load template?"}
            <button aria-label="Close" type="submit">
              <X />
            </button>
          </h2>
          {!files.length && (
            <TemplateSelect
              language={language}
              value={template}
              onChange={(id) => {
                setTemplateError("");
                setTemplate(id);
              }}
              serverOnly={modeSwitch}
            />
          )}
          <p>{templates[template].description}</p>
          {templateError && <p role="alert">{templateError}</p>}
          <div className="template-notice" role="status">
            {codeChanged && (
              <strong>
                The code changed while this dialog was open. Confirm again to
                replace it.{" "}
              </strong>
            )}
            Using the template replaces{" "}
            {files.length ? (
              <>
                the contents of <code>{files[0].path}</code>
              </>
            ) : (
              "the current code"
            )}{" "}
            for everyone in this room.
            {files.length > 0 && " Other files stay unchanged."}
            {server &&
              " The running server keeps its current code until you stop or rerun it."}
          </div>
          <div className="template-actions">
            <button
              type="button"
              disabled={!synced}
              onClick={() =>
                modeSwitch
                  ? chooseTemplate(false)
                  : templateDialog.current?.close()
              }
            >
              {modeSwitch ? "Keep my code" : "Cancel"}
            </button>
            <button
              type="button"
              className="primary"
              disabled={!synced}
              onClick={() => chooseTemplate(true)}
            >
              Use template
            </button>
          </div>
        </form>
      </dialog>
      {server && (
        <ServerBar
          key={server.id}
          server={server}
          stop={stopServer}
          refresh={() => {
            refresh((n) => n + 1);
            setPanel("preview");
          }}
        />
      )}
      <section
        className="panel"
        data-layout={side ? "right" : expanded && maximized ? "full" : "bottom"}
      >
        <div className="code-area">
          {active && editor.current && (
            <FileBar
              ref={tabControl}
              files={files}
              project={editor.current.files}
              active={active}
              select={select}
            />
          )}
          <div className="editor" ref={host} />
        </div>
        {expanded && !maximized && (
          <div
            className="grip"
            role="separator"
            aria-orientation={side ? "vertical" : "horizontal"}
            aria-label={"Resize " + panelName}
            tabIndex={0}
            onKeyDown={(e) => {
              const pane = e.currentTarget.nextElementSibling!;
              if (side) {
                if (e.key === "ArrowLeft") resize(pane.clientWidth + 20);
                if (e.key === "ArrowRight") resize(pane.clientWidth - 20);
                return;
              }
              const current = pane.clientHeight;
              if (e.key === "ArrowUp") resize(current + 20);
              if (e.key === "ArrowDown") resize(current - 20);
            }}
            onPointerDown={(e) =>
              e.currentTarget.setPointerCapture(e.pointerId)
            }
            onPointerMove={(e) => {
              if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
              const box =
                e.currentTarget.parentElement!.getBoundingClientRect();
              resize(side ? box.right - e.clientX : box.bottom - e.clientY);
            }}
          >
            <GripHorizontal />
          </div>
        )}
        <div
          className="output"
          style={{
            width: side ? width + "%" : undefined,
            height: !expanded ? 38 : side || maximized ? "100%" : height,
          }}
        >
          <div className="outputbar">
            <button
              className="toggle"
              aria-expanded={panel === "output"}
              aria-controls="output"
              onClick={() => togglePanel("output")}
            >
              <Terminal />
              Output
            </button>
            {(result?.html || server) && (
              <button
                className="toggle preview-toggle"
                aria-expanded={preview}
                aria-controls="preview"
                onClick={() => togglePanel("preview")}
              >
                <Eye /> Preview
              </button>
            )}
            {ts && compiler === "ready" && (
              <button
                className="toggle ts-problems"
                aria-controls="problems"
                aria-expanded={showingProblems}
                onClick={() => togglePanel("problems")}
              >
                <CircleX />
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
            {!showingProblems && !preview && (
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
            {expanded && (
              <div className="panel-tools">
                {wide && !maximized && (
                  <button
                    title={side ? "Dock below" : "Dock right"}
                    aria-label={side ? "Dock below" : "Dock right"}
                    onClick={() => {
                      localStorage.runisonPanelDock = side ? "bottom" : "right";
                      setDockRight(!side);
                    }}
                  >
                    {side ? <Rows2 /> : <Columns2 />}
                  </button>
                )}
                <button
                  title={maximizeLabel}
                  aria-label={maximizeLabel}
                  onClick={() => {
                    if (panel === "auto") setPanel("problems");
                    maximize(!maximized);
                  }}
                >
                  {maximized ? <Minimize2 /> : <Maximize2 />}
                </button>
              </div>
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
                    onClick={() => {
                      maximize(false);
                      problem.select();
                    }}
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
          {server && !running && (
            <iframe
              id="preview"
              key={reload}
              title="Server preview"
              {...{ credentialless: "" }}
              hidden={!preview}
              sandbox="allow-scripts allow-forms"
              src={server.url}
              referrerPolicy="no-referrer"
            />
          )}
          {result?.html && !running && (
            <Preview html={result.html} visible={preview} />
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
          <span className="vim-mode" role="status" title="Vim mode">
            Vim · {mode}
          </span>
        )}
        <span className="width">Spaces: {prefs.tabSize}</span>
      </footer>
      {feedback === "failed" && <span role="alert">Clipboard unavailable</span>}
    </main>
  );
}
