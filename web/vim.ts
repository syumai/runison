import type { TabControl, TabCommand } from "./files.tsx";
import { Facet } from "@codemirror/state";
import { ViewPlugin } from "@codemirror/view";
import { CodeMirror, getCM, Vim, vim } from "@replit/codemirror-vim";
import type { UndoManager } from "yjs";

// Vim commands are shared across editors. Resolve the active view's Yjs
// history at invocation time, preserving Vim's count and mode handling.
const histories = Facet.define<UndoManager>();
for (const command of ["undo", "redo"] as const) {
  const fallback = CodeMirror.commands[command];
  CodeMirror.commands[command] = (cm) => {
    const [history] = cm.cm6.state.facet(histories);
    if (!history) return fallback(cm);
    history[command]();
  };
  // The Ex commands captured the original functions when Vim was initialized.
  Vim.defineEx(command, command === "undo" ? "u" : "red", (cm) =>
    cm.execCommand(command),
  );
}

const tabControls = Facet.define<TabControl>();
function notify(cm: CodeMirror, message: string) {
  const text = document.createElement("span");
  text.setAttribute("role", "status");
  text.textContent = message;
  cm.openNotification(text, { bottom: true, duration: 2200 });
}
function tab(cm: CodeMirror, command: TabCommand) {
  const error = cm.cm6.state.facet(tabControls)[0]?.(command);
  if (error) notify(cm, error);
}
Vim.defineAction("runisonTab", (cm, { repeat, repeatIsExplicit, forward }) => {
  tab(
    cm,
    forward && repeatIsExplicit
      ? { type: "jump", index: repeat - 1 }
      : { type: "move", delta: forward ? 1 : -repeat },
  );
});
for (const [keys, forward] of [
  ["gt", true],
  ["gT", false],
] as const)
  Vim.mapCommand(
    keys,
    "action",
    "runisonTab",
    { forward },
    { context: "normal" },
  );

for (const [name, prefix, forward] of [
  ["tabnext", "tabn", true],
  ["tabprevious", "tabp", false],
  ["tabNext", "tabN", false],
  ["bnext", "bn", true],
  ["bprevious", "bp", false],
] as const)
  Vim.defineEx(name, prefix, (cm, { args }) => {
    if (args && (args.length !== 1 || !/^[1-9]\d*$/.test(args[0])))
      return notify(cm, "Invalid tab number");
    const count = Number(args?.[0] ?? 1);
    tab(
      cm,
      name === "tabnext" && args
        ? { type: "jump", index: count - 1 }
        : { type: "move", delta: forward ? count : -count },
    );
  });
Vim.defineEx("tabfirst", "tabfir", (cm) => tab(cm, { type: "jump", index: 0 }));
Vim.defineEx("tablast", "tabl", (cm) => tab(cm, { type: "jump", index: -1 }));
Vim.defineEx("tabclose", "tabc", (cm) => tab(cm, { type: "close" }));
Vim.defineEx("quit", "q", (cm) => tab(cm, { type: "close" }));
Vim.defineEx("edit", "e", (cm, { argString }) =>
  tab(cm, { type: "open", path: argString?.trim() ?? "" }),
);

type Write = (path: string, force: boolean) => Promise<string>;
const writers = Facet.define<Write>();
for (const [name, prefix] of [
  ["write", "w"],
  ["wq", "wq"],
] as const)
  Vim.defineEx(name, prefix, async (cm, { argString }) => {
    const args = argString?.trim() ?? "";
    const force = argString?.startsWith("!") ?? false;
    if (!force && args.startsWith("!"))
      return notify(cm, "Shell commands are unavailable.");
    const path = force ? args.slice(1).trim() : args;
    const current = () => cm.cm6.dom.isConnected && getCM(cm.cm6) === cm;
    try {
      const saved = await cm.cm6.state.facet(writers)[0](path, force);
      if (!current()) return;
      if (name === "wq") tab(cm, { type: "close" });
      else notify(cm, '"' + saved + '" written');
    } catch (error) {
      if (current())
        notify(cm, error instanceof Error ? error.message : "Save failed.");
    }
  });

export function vimBindings(
  history: UndoManager,
  onMode: (mode: string) => void,
  control: TabControl,
  write: Write,
) {
  return [
    vim(),
    histories.of(history),
    tabControls.of(control),
    writers.of(write),
    ViewPlugin.define((view) => {
      const cm = getCM(view)!;
      const report = () => {
        const dialog = cm.state.dialog;
        onMode(
          dialog?.querySelector("input")
            ? dialog.textContent?.trim().startsWith(":")
              ? "Command"
              : "Search"
            : (cm.state.vim?.mode || "normal").replace(/\b\w/g, (c) =>
                c.toUpperCase(),
              ),
        );
      };
      report();
      cm.on("vim-mode-change", report);
      cm.on("dialog", report);
      const timeout = history.captureTimeout;
      const boundary = () => {
        if (!cm.state.vim?.insertMode) history.stopCapturing();
      };
      boundary();
      // Separate successive commands, but keep a single insert together
      // even if the typist pauses longer than Yjs's normal capture window.
      history.captureTimeout = Infinity;
      cm.on("vim-command-done", boundary);
      cm.on("vim-mode-change", boundary);
      return {
        destroy() {
          cm.off("vim-mode-change", report);
          cm.off("dialog", report);
          cm.off("vim-command-done", boundary);
          cm.off("vim-mode-change", boundary);
          history.captureTimeout = timeout;
          history.stopCapturing();
        },
      };
    }),
  ];
}
