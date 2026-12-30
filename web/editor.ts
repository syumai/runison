import type { TabControl } from "./files.tsx";
import { project, main, type SourceFile } from "./project.ts";
import { html } from "@codemirror/lang-html";
import { css } from "@codemirror/lang-css";
import { json } from "@codemirror/lang-json";

import type { Preferences } from "./preferences.tsx";
import {
  EditorView,
  keymap,
  lineNumbers,
  drawSelection,
  highlightActiveLine,
  highlightActiveLineGutter,
} from "@codemirror/view";
import { defaultKeymap, indentWithTab } from "@codemirror/commands";
import { Compartment, EditorState, Prec } from "@codemirror/state";
import {
  indentUnit,
  bracketMatching,
  foldGutter,
  foldKeymap,
  indentOnInput,
  StreamLanguage,
} from "@codemirror/language";
import { javascript } from "@codemirror/lang-javascript";
import { python } from "@codemirror/lang-python";
import { ruby } from "@codemirror/legacy-modes/mode/ruby";
import { php } from "@codemirror/lang-php";
import { perl } from "@codemirror/legacy-modes/mode/perl";
import { editorTheme } from "./editor-theme.ts";
import { indentationMarkers } from "@replit/codemirror-indentation-markers";
import { showMinimap } from "@replit/codemirror-minimap";
import {
  acceptCompletion,
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
} from "@codemirror/autocomplete";
import {
  search,
  searchKeymap,
  openSearchPanel,
  closeSearchPanel,
  searchPanelOpen,
  highlightSelectionMatches,
  gotoLine,
} from "@codemirror/search";

import { yCollab, yUndoManagerKeymap } from "y-codemirror.next";
import { WebsocketProvider } from "y-websocket";
import { Doc } from "yjs";
import { remoteCursors, peersChanged } from "./remote-cursors.ts";
import { editorHistory } from "./history.ts";
import type { Language } from "../shared/languages.ts";

import {
  projectChanged,
  typescript,
  type CompilerState,
  type Problem,
} from "./typescript.ts";

const modes = {
  typescript: () => javascript({ typescript: true }),
  javascript,
  python,
  php,
  ruby: () => StreamLanguage.define(ruby),
  perl: () => StreamLanguage.define(perl),
};
export function connect(
  parent: HTMLElement,
  id: string,
  language: Language,
  onSync: (ready: boolean) => void,
  onPeople: (names: string[]) => void,
  onPosition: (position: string) => void,
  onMode: (mode: string) => void,
  onSearch: (open: boolean) => void,
  onCompiler: (state: CompilerState) => void,
  onProblems: (problems: Problem[]) => void,
  onFiles: (files: SourceFile[]) => void,
  tab: TabControl,
) {
  const doc = new Doc();
  const files = project(doc, language, onFiles);
  let active = files.entry;
  let server = false;
  const compiler =
    language === "typescript"
      ? typescript(onCompiler, onProblems, () =>
          files.enabled() || server || files.tsx()
            ? {
                path: active.path,
                server,
                files: files.enabled()
                  ? files.sources()
                  : { [active.path]: doc.getText(main).toString() },
              }
            : undefined,
        )
      : null;
  const histories = new Map<string, ReturnType<typeof editorHistory>>();
  const positions = new Map<string, { anchor: number; scroll: number }>();
  let initial = true;
  const provider = new WebsocketProvider(
    (location.protocol === "https:" ? "wss" : "ws") +
      "://" +
      location.host +
      "/yjs",
    encodeURIComponent(id),
    doc,
    { connect: false, disableBc: true },
  );
  let pendingSave: { id: string; finish(error?: string): void } | undefined;
  async function write(path: string, force: boolean) {
    const socket = provider.ws;
    if (initial || !provider.synced || socket?.readyState !== WebSocket.OPEN)
      throw new Error("Wait for the room to reconnect.");
    if (pendingSave) throw new Error("Save in progress.");
    const saved = files.write(active, path, force);
    const id = crypto.randomUUID();
    await new Promise<void>((resolve, reject) => {
      function finish(error?: string) {
        window.clearTimeout(timer);
        pendingSave = undefined;
        if (error) reject(new Error(error));
        else resolve();
      }
      const timer = window.setTimeout(
        () => finish("Save not confirmed."),
        6000,
      );
      pendingSave = { id, finish };
      try {
        socket.send("save:" + id);
      } catch {
        finish("Save not confirmed.");
      }
    });
    return saved;
  }
  const awareness = provider.awareness;
  // The server owns presence until socket close. Its runtime answers text
  // pings without waking the room. Keep these out of the binary Yjs decoder.
  clearInterval(awareness._checkInterval);
  provider.on("status", ({ status }: { status: string }) => {
    if (status === "disconnected")
      pendingSave?.finish("Disconnected. Save not confirmed.");
    if (status !== "connecting") return;
    const socket = provider.ws;
    if (!socket) return;
    const receive = socket.onmessage;
    socket.onmessage = (event) => {
      if (event.data === "pong") provider.wsLastMessageReceived = Date.now();
      else if (
        typeof event.data === "string" &&
        event.data.startsWith("saved:")
      ) {
        if (pendingSave && event.data === "saved:" + pendingSave.id)
          pendingSave.finish();
      } else receive?.call(socket, event);
    };
  });
  const keepAlive = window.setInterval(() => {
    if (provider.ws?.readyState === WebSocket.OPEN) provider.ws.send("ping");
  }, 15000);
  provider.connect();
  const color = ["#335aff", "#c64b2a", "#0c9377", "#9b42ca"][doc.clientID % 4];
  const minimap = new Compartment();
  const wrap = new Compartment();
  const theme = new Compartment(),
    indent = new Compartment(),
    bindings = new Compartment(),
    locked = new Compartment();
  function history() {
    let manager = histories.get(active.id);
    if (!manager) {
      manager = editorHistory(doc.getText(active.id));
      histories.set(active.id, manager);
    }
    return manager;
  }
  function createView() {
    const text = doc.getText(active.id);
    const pos = positions.get(active.id);
    const ext = active.path.split(".").pop()!.toLowerCase();
    const parsers: Record<string, () => import("@codemirror/state").Extension> =
      {
        js: () => javascript({ jsx: true }),
        jsx: () => javascript({ jsx: true }),
        tsx: () => javascript({ jsx: true, typescript: true }),
        mjs: javascript,
        ts: modes.typescript,
        html,
        erb: html,
        css,
        json,
        php,
        py: python,
        rb: modes.ruby,
        pl: modes.perl,
        pm: modes.perl,
      };
    const parser = Object.hasOwn(parsers, ext) ? parsers[ext] : null;
    const v = new EditorView({
      doc: text.toString(),
      selection: { anchor: Math.min(pos?.anchor ?? 0, text.length) },
      parent,
      extensions: [
        bindings.of([]),
        theme.of([]),
        indent.of([]),
        locked.of(EditorState.readOnly.of(initial)),
        lineNumbers(),
        foldGutter({ openText: "⌄", closedText: "›" }),
        indentationMarkers({
          colors: {
            light: "#dedede",
            dark: "#404040",
            activeLight: "#a5a5a5",
            activeDark: "#707070",
          },
        }),
        indentOnInput(),
        closeBrackets(),
        compiler && (ext === "ts" || ext === "tsx")
          ? compiler.extensions
          : autocompletion({ interactionDelay: 0 }),
        search({ top: true }),
        EditorView.updateListener.of(({ state, startState }) => {
          if (searchPanelOpen(state) !== searchPanelOpen(startState))
            onSearch(searchPanelOpen(state));
        }),
        highlightSelectionMatches(),
        EditorState.allowMultipleSelections.of(true),
        minimap.of([]),
        wrap.of([]),
        EditorView.updateListener.of(({ state, selectionSet, docChanged }) => {
          if (!selectionSet && !docChanged) return;
          const head = state.selection.main.head;
          const line = state.doc.lineAt(head);
          onPosition("Ln " + line.number + ", Col " + (head - line.from + 1));
        }),
        drawSelection(),
        highlightActiveLine(),
        highlightActiveLineGutter(),
        bracketMatching(),
        parser?.() ?? [],
        yCollab(text, null, { undoManager: history() }),
        remoteCursors(awareness, active.id),
        Prec.highest(keymap.of([{ key: "Tab", run: acceptCompletion }])),
        Prec.high(keymap.of(yUndoManagerKeymap)),
        keymap.of([
          ...closeBracketsKeymap,
          ...searchKeymap,
          ...foldKeymap,
          ...defaultKeymap,
          indentWithTab,
        ]),
        EditorView.contentAttributes.of({ "aria-label": "Code editor" }),
      ],
    });
    if (pos) v.scrollDOM.scrollTop = pos.scroll;
    return v;
  }
  let view = createView();
  let refreshTimer = 0;
  if (compiler)
    doc.on("afterTransaction", (tr: import("yjs").Transaction) => {
      if (
        !Array.from<unknown>(tr.changed.keys()).includes(doc.getText(active.id))
      ) {
        clearTimeout(refreshTimer);
        refreshTimer = window.setTimeout(() => {
          if (!disposed) view.dispatch({ effects: projectChanged.of() });
        }, 0);
      }
    });
  provider.on("sync", (ready: boolean) => {
    if (initial && ready) {
      view.dispatch({
        effects: locked.reconfigure(EditorState.readOnly.of(false)),
      });
      initial = false;
    }
    onSync(ready);
  });
  awareness.on(
    "change",
    ({
      added,
      updated,
      removed,
    }: {
      added: number[];
      updated: number[];
      removed: number[];
    }) => {
      if ([...added, ...updated, ...removed].some((id) => id !== doc.clientID))
        view.dispatch({ effects: peersChanged.of() });
      onPeople(
        [...awareness.getStates().values()]
          .map((s) => s.user?.name)
          .filter((n) => typeof n === "string"),
      );
      // Announce our presence immediately to newly connected peers.
      if (added.some((client) => client !== doc.clientID))
        awareness.setLocalState(awareness.getLocalState());
    },
  );
  let disposed = false;
  let vimMode = false;
  return {
    files,
    serverMode(value: boolean) {
      if (server !== value) {
        server = value;
        view.dispatch({ effects: projectChanged.of() });
      }
    },
    open(file: SourceFile) {
      if (active.id === file.id && active.path === file.path) return;
      positions.set(active.id, {
        anchor: view.state.selection.main.head,
        scroll: view.scrollDOM.scrollTop,
      });
      view.destroy();
      active = file;
      awareness.setLocalStateField("cursor", null);
      vimMode = false;
      onProblems([]);
      onMode("Normal");
      onSearch(false);
      view = createView();
      view.focus();
    },
    configure(p: Preferences, dark: boolean) {
      const previous = awareness.getLocalState();
      if (previous?.user?.name !== p.name) {
        awareness.setLocalState({ ...previous, user: { name: p.name, color } });
      }
      view.dispatch({
        effects: [
          theme.reconfigure(editorTheme(dark)),
          indent.reconfigure([
            EditorState.tabSize.of(p.tabSize),
            indentUnit.of(" ".repeat(p.tabSize)),
          ]),
        ],
      });
      if (p.vimMode === vimMode) return;
      vimMode = p.vimMode;
      if (!vimMode) {
        view.dispatch({ effects: bindings.reconfigure([]) });
        return;
      }
      void import("./vim.ts").then(({ vimBindings }) => {
        if (!disposed && vimMode)
          view.dispatch({
            effects: bindings.reconfigure(
              vimBindings(history(), onMode, tab, write),
            ),
          });
      });
    },
    find: () => openSearchPanel(view),
    toggleSearch() {
      if (searchPanelOpen(view.state)) {
        closeSearchPanel(view);
        view.focus();
      } else openSearchPanel(view);
    },
    goToLine: () => gotoLine(view),
    layout(showMap: boolean, wrapLines: boolean) {
      view.dispatch({
        effects: [
          minimap.reconfigure(
            showMap
              ? showMinimap.of({
                  create: () => ({ dom: document.createElement("div") }),
                  displayText: "characters",
                  showOverlay: "mouse-over",
                })
              : [],
          ),
          wrap.reconfigure(wrapLines ? EditorView.lineWrapping : []),
        ],
      });
    },
    compile: compiler?.compile,
    hasTypeErrors: () =>
      compiler && /\.tsx?$/i.test(active.path) ? compiler.hasErrors(view) : false,
    replaceEntry(code: string) {
      this.open(files.entry);
      const undo = history();
      undo.stopCapturing();
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: code },
        selection: { anchor: 0 },
        scrollIntoView: true,
      });
      undo.stopCapturing();
    },
    read: () => doc.getText(main).toString(),
    destroy() {
      disposed = true;
      clearTimeout(refreshTimer);
      compiler?.close();
      view.destroy();
      clearInterval(keepAlive);
      pendingSave?.finish("Save not confirmed.");
      provider.destroy();
      doc.destroy();
    },
  };
}
