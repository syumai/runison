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
  syntaxHighlighting,
  defaultHighlightStyle,
  StreamLanguage,
} from "@codemirror/language";
import { javascript } from "@codemirror/lang-javascript";
import { python } from "@codemirror/lang-python";
import { ruby } from "@codemirror/legacy-modes/mode/ruby";
import { perl } from "@codemirror/legacy-modes/mode/perl";
import { oneDark } from "@codemirror/theme-one-dark";

import {
  yCollab,
  ySyncAnnotation,
  yUndoManagerKeymap,
} from "y-codemirror.next";
import { WebsocketProvider } from "y-websocket";
import { Doc } from "yjs";
import type { Language } from "../shared/languages.ts";

const modes = {
  javascript,
  python,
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
  // Relative Yjs positions can stay unchanged when typing at the end of
  // a line. Track the rendered caret too, without sending typing events.
  const positions = new WeakMap<Element, number>();
  const view = new EditorView({
    parent,
    extensions: [
      bindings.of([]),
      theme.of([]),
      indent.of([]),
      locked.of(EditorState.readOnly.of(true)),
      lineNumbers(),
      EditorView.updateListener.of(
        ({ view, state, selectionSet, docChanged, transactions }) => {
          const remote =
            !docChanged ||
            transactions.some((t) => t.annotation(ySyncAnnotation));
          for (const caret of view.contentDOM.querySelectorAll(
            ".cm-ySelectionCaret",
          )) {
            const pos = view.posAtDOM(caret);
            if (remote && positions.get(caret) !== pos) {
              const label = caret.querySelector(".cm-ySelectionInfo");
              for (const animation of label?.getAnimations() ?? []) {
                animation.currentTime = 0;
                animation.play();
              }
            }
            positions.set(caret, pos);
          }
          if (!selectionSet && !docChanged) return;
          const head = state.selection.main.head;
          const line = state.doc.lineAt(head);
          onPosition("Ln " + line.number + ", Col " + (head - line.from + 1));
        },
      ),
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
      const previous = awareness.getLocalState();
      if (previous?.user?.name !== p.name) {
        // The provider reuses widgets with the same color. Remove the old
        // cursor before publishing a new display name.
        if (previous?.cursor) awareness.setLocalStateField("cursor", null);
        awareness.setLocalState({ ...previous, user: { name: p.name, color } });
      }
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
