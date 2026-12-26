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

export function vimBindings(
  history: UndoManager,
  onMode: (mode: string) => void,
) {
  return [
    vim(),
    histories.of(history),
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
