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
  syntaxHighlighting,
  defaultHighlightStyle,
  StreamLanguage,
} from "@codemirror/language";
import { javascript } from "@codemirror/lang-javascript";
import { python } from "@codemirror/lang-python";
import { ruby } from "@codemirror/legacy-modes/mode/ruby";
import { perl } from "@codemirror/legacy-modes/mode/perl";
import { oneDark } from "@codemirror/theme-one-dark";

import { yCollab, yUndoManagerKeymap } from "y-codemirror.next";
import { WebsocketProvider } from "y-websocket";
import { Doc } from "yjs";
import type { Language } from "../shared/languages.ts";

const modes = {
  javascript,
  python,
  ruby: () => StreamLanguage.define(ruby),
  perl: () => StreamLanguage.define(perl),
};
export type Preferences = { name: string; tabSize: number; vimMode: boolean };
export function defaults(): Preferences {
  let options;
  try {
    options = JSON.parse(localStorage["jsplayground-options"] || "{}");
  } catch {}
  return {
    name:
      localStorage["jsplayground-username"] ||
      "Guest " + Math.floor(100 + Math.random() * 900),
    tabSize: [2, 4, 8].includes(options?.tabSize) ? options.tabSize : 2,
    vimMode: !!options?.vimMode,
  };
}
export function connect(
  parent: HTMLElement,
  id: string,
  language: Language,
  onSync: (ready: boolean) => void,
  onPeople: (names: string[]) => void,
) {
  const doc = new Doc();
  const text = doc.getText("codemirror");
  const provider = new WebsocketProvider(
    (location.protocol === "https:" ? "wss" : "ws") +
      "://" +
      location.host +
      "/yjs",
    encodeURIComponent(id),
    doc,
  );
  const awareness = provider.awareness;
  const color = ["#335aff", "#c64b2a", "#0c9377", "#9b42ca"][doc.clientID % 4];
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
      drawSelection(),
      highlightActiveLine(),
      highlightActiveLineGutter(),
      bracketMatching(),
      syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
      modes[language](),
      yCollab(text, awareness),
      Prec.high(keymap.of(yUndoManagerKeymap)),
      keymap.of([...defaultKeymap, indentWithTab]),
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
  awareness.on("change", ({ added }: { added: number[] }) => {
    onPeople(
      [...awareness.getStates().values()]
        .map((s) => s.user?.name)
        .filter((n) => typeof n === "string"),
    );
    // Announce our presence immediately to newly connected peers.
    if (added.some((client) => client !== doc.clientID))
      awareness.setLocalState(awareness.getLocalState());
  });
  let disposed = false;
  let vimMode = false;
  return {
    configure(p: Preferences, dark: boolean) {
      awareness.setLocalStateField("user", { name: p.name, color });
      view.dispatch({
        effects: [
          theme.reconfigure(dark ? oneDark : []),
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
      void import("@replit/codemirror-vim").then(({ vim }) => {
        if (!disposed && vimMode)
          view.dispatch({ effects: bindings.reconfigure(vim()) });
      });
    },
    read: () => view.state.doc.toString(),
    destroy() {
      disposed = true;
      view.destroy();
      provider.destroy();
      doc.destroy();
    },
  };
}
