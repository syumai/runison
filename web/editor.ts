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

import { typescript, type CompilerState, type Problem } from "./typescript.ts";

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
) {
  const compiler = language === "typescript" ? typescript(onCompiler, onProblems) : null;
  const doc = new Doc();
  const text = doc.getText("codemirror");
  const undoManager = editorHistory(text);
  const provider = new WebsocketProvider(
    (location.protocol === "https:" ? "wss" : "ws") + "://" + location.host + "/yjs",
    encodeURIComponent(id),
    doc,
    { connect: false, disableBc: true },
  );
  const awareness = provider.awareness;
  // The server owns presence until socket close. Its runtime answers text
  // pings without waking the room. Keep these out of the binary Yjs decoder.
  clearInterval(awareness._checkInterval);
  provider.on("status", ({ status }: { status: string }) => {
    if (status !== "connecting") return;
    const socket = provider.ws;
    if (!socket) return;
    const receive = socket.onmessage;
    socket.onmessage = (event) => {
      if (event.data === "pong") provider.wsLastMessageReceived = Date.now();
      else receive?.call(socket, event);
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
  const view = new EditorView({
    parent,
    extensions: [
      bindings.of([]),
      theme.of([]),
      indent.of([]),
      locked.of(EditorState.readOnly.of(true)),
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
      compiler?.extensions ?? autocompletion({ interactionDelay: 0 }),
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
      modes[language](),
      yCollab(text, null, { undoManager }),
      remoteCursors(awareness),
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
  let initial = true;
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
    ({ added, updated, removed }: { added: number[]; updated: number[]; removed: number[] }) => {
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
            effects: bindings.reconfigure(vimBindings(undoManager, onMode)),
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
    read: () => view.state.doc.toString(),
    destroy() {
      disposed = true;
      compiler?.close();
      view.destroy();
      clearInterval(keepAlive);
      provider.destroy();
      doc.destroy();
    },
  };
}
