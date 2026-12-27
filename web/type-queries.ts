import { syntaxTree } from "@codemirror/language";
import {
  countColumn,
  findColumn,
  StateEffect,
  StateField,
  type EditorState,
} from "@codemirror/state";
import {
  showTooltip,
  type Tooltip,
  Decoration,
  EditorView,
  WidgetType,
  type DecorationSet,
} from "@codemirror/view";

// Only recognize standalone comments, not lookalikes inside a template string.
export function typeQueries(state: EditorState) {
  const { doc, tabSize } = state;
  const queries: { at: number; target: number }[] = [];
  syntaxTree(state).iterate({
    enter({ name, from, to }) {
      if (name !== "LineComment") return;
      const line = doc.lineAt(from);
      if (line.number === 1 || !/^\s*\/\/\s*\^\?\s*$/.test(line.text)) return;
      const above = doc.line(line.number - 1);
      if (above.text.trimStart().startsWith("//")) return;
      const column = countColumn(line.text, tabSize, line.text.indexOf("^"));
      const offset = findColumn(above.text, column, tabSize, true);
      if (offset < 0 || offset >= above.length) return;
      // A short // ^? often falls on "let " or "const" itself.
      // Resolve the declared identifier instead of the keyword's synthetic any.
      const skip = above.text.slice(offset).search(/\S/);
      if (skip < 0) return;
      let target = above.from + offset + skip;
      const token = syntaxTree(state).resolveInner(target, 1);
      if (["const", "let", "var"].includes(token.name)) {
        const binding = token.nextSibling;
        if (binding?.name !== "VariableDefinition" || binding.from >= above.to)
          return;
        target = binding.from;
      }
      if (token.name === "LineComment" || token.name === "BlockComment") return;
      queries.push({ at: to, target });
    },
  });
  return queries;
}

type LoadDetail = (code: string, pos: number) => Promise<string | null>;
const inspect = StateEffect.define<Tooltip | null>();
export const queryDetail = StateField.define<Tooltip | null>({
  create: () => null,
  update(value, tr) {
    if (tr.docChanged || tr.selection) return null;
    for (const effect of tr.effects)
      if (effect.is(inspect)) return effect.value;
    return value;
  },
  provide: (field) => showTooltip.from(field),
});

function toggleDetail(
  view: EditorView,
  button: HTMLButtonElement,
  load: LoadDetail,
) {
  const close = () => view.dispatch({ effects: inspect.of(null) });
  if (button.getAttribute("aria-expanded") === "true") return close();
  const pos = view.posAtDOM(button);
  const query = typeQueries(view.state).find((q) => q.at === pos);
  if (!query) return;
  const code = view.state.doc.toString();
  const tooltip: Tooltip = {
    pos,
    create() {
      const dom = document.createElement("div");
      dom.className = "ts-info ts-detail";
      dom.textContent = button.textContent;
      const listeners = new AbortController();
      const { signal } = listeners;
      return {
        dom,
        mount() {
          button.setAttribute("aria-expanded", "true");
          view.dom.ownerDocument.addEventListener(
            "pointerdown",
            (event) => {
              if (
                !event.composedPath().includes(button) &&
                !event.composedPath().includes(dom)
              )
                close();
            },
            { capture: true, signal },
          );
          view.dom.ownerDocument.addEventListener(
            "keydown",
            (event) => {
              if (event.key !== "Escape") return;
              event.preventDefault();
              event.stopPropagation();
              close();
            },
            { capture: true, signal },
          );
          load(code, query.target).then((text) => {
            if (!text || signal.aborted) return;
            dom.textContent = text;
            view.requestMeasure();
          });
        },
        destroy() {
          listeners.abort();
          button.setAttribute("aria-expanded", "false");
        },
      };
    },
  };
  view.dispatch({ effects: inspect.of(tooltip) });
}

class TypeLabel extends WidgetType {
  constructor(
    readonly type: string,
    readonly load: LoadDetail,
  ) {
    super();
  }
  eq(other: TypeLabel) {
    return this.type === other.type;
  }
  toDOM(view: EditorView) {
    const label = document.createElement("button");
    label.type = "button";
    label.setAttribute("aria-expanded", "false");
    label.onmousedown = (event) => event.preventDefault();
    label.onclick = () => toggleDetail(view, label, this.load);
    label.className = "ts-query";
    label.textContent = this.type;
    label.setAttribute("aria-label", "Type details: " + this.type);
    return label;
  }
}

const setLabels = StateEffect.define<DecorationSet>();
export const typeLabels = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, tr) {
    // Keep unrelated labels stable while the next type check is pending.
    if (tr.docChanged)
      return value
        .update({
          filter: (at) => {
            const line = tr.startState.doc.lineAt(at);
            return !tr.changes.touchesRange(line.from, line.to);
          },
        })
        .map(tr.changes);
    for (const effect of tr.effects)
      if (effect.is(setLabels)) return effect.value;
    return value;
  },
  provide: (field) => EditorView.decorations.from(field),
});

export function displayTypes(
  queries: ReturnType<typeof typeQueries>,
  types: (string | null)[],
  load: LoadDetail,
) {
  return setLabels.of(
    Decoration.set(
      queries.flatMap(({ at }, i) => {
        const type = types[i];
        if (!type) return [];
        return [
          Decoration.widget({
            widget: new TypeLabel(type, load),
            side: 1,
          }).range(at),
        ];
      }),
    ),
  );
}
