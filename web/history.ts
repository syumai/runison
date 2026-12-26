import {
  createID,
  getItemCleanStart,
  Item,
  iterateDeletedStructs,
  UndoManager,
  type Text,
} from "yjs";

export function editorHistory(text: Text) {
  const history = new UndoManager(text);
  // Yjs 13.6 follows only the first replacement of a restored insertion.
  // If later edits split that replacement (e.g. insert, undo, redo, xx,
  // 2u, u), align the original range with each fragment before it is popped.
  // Splitting preserves the Yjs IDs and doesn't edit collaborators' text.
  history.doc.on("beforeTransaction", (transaction) => {
    if (transaction.origin !== history) return;
    const stack = history.undoing ? history.undoStack : history.redoStack;
    const step = stack.at(-1);
    if (!step) return;
    iterateDeletedStructs(transaction, step.insertions, (original) => {
      if (!(original instanceof Item)) return;
      let part = original;
      while (part.redone) {
        part = getItemCleanStart(transaction, part.redone);
        if (part.length < original.length) {
          const { client, clock } = original.id;
          getItemCleanStart(transaction, createID(client, clock + part.length));
        }
      }
    });
  });
  return history;
}
