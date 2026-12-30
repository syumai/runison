import { autocompletion, type Completion } from "@codemirror/autocomplete";
import { forceLinting, linter, type Diagnostic } from "@codemirror/lint";
import { StateEffect, StateField } from "@codemirror/state";
import { syntaxTree } from "@codemirror/language";
import {
  EditorView,
  hoverTooltip,
  keymap,
  showTooltip,
  type Tooltip,
} from "@codemirror/view";
import {
  displayTypes,
  queryDetail,
  typeLabels,
  typeQueries,
} from "./type-queries.ts";
import type { Request } from "./compiler.worker.ts";

export type CompilerState = "loading" | "failed" | "ready";
type Issue = Pick<Diagnostic, "from" | "to" | "severity" | "message"> & {
  code: number | null;
};
export type Problem = Issue & {
  line: number;
  column: number;
  select: () => void;
};

function renderIssue(issue: Issue) {
  const text = document.createElement("span");
  text.textContent = issue.message;
  if (issue.code !== null) {
    const code = document.createElement("span");
    code.className = "ts-code";
    code.textContent = " ts(" + issue.code + ")";
    text.append(code);
  }
  return text;
}

type Results = {
  diagnostics: { issues: Issue[]; types: (string | null)[] };
  detail: string | null;
  hover: string | null;
  signature: string | null;
  definition: number | null;
  complete: Completion[];
  emit: string;
};

export const projectChanged = StateEffect.define<void>();
const showHint = StateEffect.define<Tooltip | null>();
const hint = StateField.define<Tooltip | null>({
  create: () => null,
  update(value, tr) {
    for (const effect of tr.effects)
      if (effect.is(showHint)) return effect.value;
    return tr.docChanged || tr.selection ? null : value;
  },
  provide: (field) => showTooltip.from(field),
});
function info(pos: number, text: string, end?: number): Tooltip {
  return {
    pos,
    end,
    above: true,
    create() {
      const dom = document.createElement("div");
      dom.className = "ts-info";
      dom.textContent = text;
      return { dom };
    },
  };
}

export function typescript(
  onState: (state: CompilerState) => void,
  onProblems: (problems: Problem[]) => void,
  project: () => Request["project"],
) {
  const worker = new Worker(new URL("./compiler.worker.ts", import.meta.url), {
    type: "module",
  });
  const pending = new Map<
    number,
    { resolve: (value: unknown) => void; reject: (error: Error) => void }
  >();
  let serial = 0;
  let closed = false;
  let diagnostics: Promise<Results["diagnostics"] | null> | undefined;

  let hintTimer = 0;
  const timeout = setTimeout(fail, 60000);
  function close() {
    closed = true;
    clearTimeout(hintTimer);
    clearTimeout(timeout);
    worker.terminate();
    for (const { reject } of pending.values())
      reject(new Error("TypeScript unavailable"));
    pending.clear();
  }
  function fail() {
    if (closed) return;
    close();
    onState("failed");
  }
  worker.onerror = fail;
  worker.onmessage = ({ data }) => {
    if (data.ready === false) return fail();
    if (data.ready) {
      clearTimeout(timeout);
      onState("ready");
      return;
    }
    const request = pending.get(data.id);
    pending.delete(data.id);
    if (data.error) request?.reject(new Error(data.error));
    else request?.resolve(data.value);
  };
  function ask<K extends keyof Results>(
    action: K,
    code: string,
    pos = 0,
    queries?: number[],
  ): Promise<Results[K]> {
    return new Promise((resolve, reject) => {
      if (closed) return reject(new Error("TypeScript unavailable"));
      const current = project();
      const id = ++serial;
      pending.set(id, {
        resolve: (value) => resolve(value as Results[K]),
        reject,
      });
      worker.postMessage({
        id,
        action,
        code,
        pos,
        queries,
        project: current,
      } satisfies Request);
    });
  }

  const loadDetail = (code: string, pos: number) =>
    ask("detail", code, pos).catch(() => null);

  async function jump(view: EditorView, pos: number) {
    const { doc } = view.state;
    const at = await ask("definition", doc.toString(), pos).catch(() => null);
    if (
      at !== null &&
      at >= 0 &&
      at <= doc.length &&
      doc === view.state.doc &&
      !closed
    ) {
      view.dispatch({ selection: { anchor: at }, scrollIntoView: true });
      view.focus();
    }
  }
  return {
    close,
    compile: (code: string) => ask("emit", code),
    async hasErrors(view: EditorView) {
      // Run can happen before the editor's debounced check has started.
      const { doc } = view.state;
      forceLinting(view);
      const result = await diagnostics;
      return (
        view.dom.isConnected &&
        view.state.doc === doc &&
        !!result?.issues.some((issue) => issue.severity === "error")
      );
    },

    extensions: [
      hint,
      typeLabels,
      queryDetail,
      EditorView.updateListener.of(
        ({ view, state, docChanged, selectionSet }) => {
          if (!docChanged && !selectionSet) return;
          clearTimeout(hintTimer);
          const { head, empty } = state.selection.main;
          if (!empty || !view.hasFocus) return;
          let node = syntaxTree(state)
            .resolveInner(head, -1)
            .enterUnfinishedNodesBefore(head);
          while (node && node.name !== "ArgList") {
            if (!node.parent) return;
            node = node.parent;
          }
          if (node.lastChild?.name === ")" && node.to <= head) return;
          const callee = node.prevSibling;
          if (!callee) return;
          const pos = node.from;
          const name =
            callee.name === "InstantiationExpression"
              ? callee.firstChild
              : callee;
          if (!name) return;
          hintTimer = window.setTimeout(async () => {
            const type = await ask(
              "signature",
              state.doc.toString(),
              name.to - 1,
            ).catch(() => null);
            if (
              !type ||
              closed ||
              !view.hasFocus ||
              state.doc !== view.state.doc ||
              view.state.selection.main.head !== head
            )
              return;
            view.dispatch({ effects: showHint.of(info(pos, type)) });
          }, 160);
        },
      ),
      keymap.of([
        {
          key: "Escape",
          run: (view) => {
            clearTimeout(hintTimer);
            if (!view.state.field(hint)) return false;
            view.dispatch({ effects: showHint.of(null) });
            return true;
          },
        },
      ]),
      linter(
        async (view) => {
          const { state } = view;
          const { doc } = state;
          const queries = typeQueries(state);
          diagnostics = ask(
            "diagnostics",
            doc.toString(),
            0,
            queries.map((q) => q.target),
          ).catch(() => null);
          const result = await diagnostics;
          if (
            !result ||
            !view.dom.isConnected ||
            closed ||
            view.state.doc !== doc ||
            state.tabSize !== view.state.tabSize
          )
            return [];
          const { issues, types } = result;
          if (queries.length || state.field(typeLabels).size)
            view.dispatch({
              effects: displayTypes(queries, types, loadDetail),
            });
          onProblems(
            issues.map((issue) => {
              const { from, to } = issue;
              const line = doc.lineAt(from);
              return {
                ...issue,
                line: line.number,
                column: from - line.from + 1,
                select() {
                  if (closed || view.state.doc !== doc) return;
                  view.dispatch({
                    selection: { anchor: to, head: from },
                    effects: EditorView.scrollIntoView(from, { y: "center" }),
                  });
                  view.focus();
                },
              };
            }),
          );
          return issues.map((issue) => ({
            ...issue,
            renderMessage: () => renderIssue(issue),
          }));
        },
        {
          delay: 270,
          needsRefresh: (u) =>
            u.transactions.some((tr) =>
              tr.effects.some((e) => e.is(projectChanged)),
            ) ||
            u.startState.tabSize !== u.state.tabSize ||
            syntaxTree(u.startState) !== syntaxTree(u.state),
        },
      ),
      hoverTooltip(
        async (view, pos, side) => {
          const { state } = view;
          const word = state.wordAt(pos);
          if (
            !word ||
            (word.from === pos && side < 0) ||
            (word.to === pos && side > 0)
          )
            return null;
          const type = await ask(
            "hover",
            state.doc.toString(),
            word.from,
          ).catch(() => null);
          if (!type || view.state.doc !== state.doc || closed) return null;
          return info(
            word.from,
            state.sliceDoc(word.from, word.to) + ": " + type,
            word.to,
          );
        },
        { hoverTime: 300, hideOnChange: true },
      ),
      autocompletion({
        interactionDelay: 0,
        override: [
          async (ctx) => {
            const word = ctx.matchBefore(/[\p{L}\p{N}_$]+/u);
            if (!word && !ctx.explicit && !ctx.matchBefore(/\.$/)) return null;
            const options = await ask(
              "complete",
              ctx.state.doc.toString(),
              ctx.pos,
            ).catch(() => []);
            if (ctx.aborted || !options.length) return null;
            return {
              from: word?.from ?? ctx.pos,
              options,
              validFor: /^[\w$]*$/,
            };
          },
        ],
      }),
      keymap.of([
        {
          key: "F12",
          run: (view) => {
            void jump(view, view.state.selection.main.head);
            return true;
          },
        },
      ]),
      EditorView.domEventHandlers({
        mousedown(event, view) {
          if (!(event.metaKey || event.ctrlKey) || event.button !== 0)
            return false;
          const pos = view.posAtCoords(event);
          if (pos === null || !view.state.wordAt(pos)) return false;
          event.preventDefault();
          void jump(view, pos);
          return true;
        },
      }),
    ],
  };
}
