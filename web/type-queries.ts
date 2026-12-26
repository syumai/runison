import { syntaxTree } from "@codemirror/language";
import {
  countColumn,
  findColumn,
  StateEffect,
  StateField,
  type EditorState,
} from "@codemirror/state";
import {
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

class TypeLabel extends WidgetType {
  constructor(readonly type: string) {
    super();
  }
  eq(other: TypeLabel) {
    return this.type === other.type;
  }
  toDOM() {
    const label = document.createElement("span");
    label.className = "ts-query";
    label.textContent = this.type;
    label.title = this.type;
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
) {
  return setLabels.of(
    Decoration.set(
      queries.flatMap(({ at }, i) => {
        const type = types[i];
        if (!type) return [];
        return [
          Decoration.widget({ widget: new TypeLabel(type), side: 1 }).range(at),
        ];
      }),
    ),
  );
}
