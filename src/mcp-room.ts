import * as Y from "yjs";
import type { Language } from "../shared/languages.ts";
import { project, main } from "../web/project.ts";

export type Write = {
  revision: string;
  files: { path: string; content: string }[];
  tsx?: boolean;
};
export type Snapshot = {
  language: Language;
  multi: boolean;
  entry: string;
  files: Record<string, string>;
  revision: string;
};

// Work on a copy so a rejected batch cannot leak partial changes into Yjs.
export async function editRoom(
  language: Language,
  state: Uint8Array,
  change: Write | null,
  commit: (update: Uint8Array) => Promise<void>,
) {
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, state);
    const files = project(doc, language, () => {});
    async function snapshot(): Promise<Snapshot> {
      const entry = files.entry.path;
      const multi = files.enabled();
      const sources = multi
        ? files.sources()
        : { [entry]: doc.getText(main).toString() };
      // Yjs map iteration order can change when a room is restored.
      const ordered = Object.fromEntries(
        Object.keys(sources)
          .sort()
          .map((path) => [path, sources[path]]),
      );
      const data = { language, entry, multi, files: ordered };
      const bytes = new TextEncoder().encode(JSON.stringify(data));
      if (bytes.length > 1024 * 1024) throw new Error("Room exceeds 1 MiB.");
      const digest = await crypto.subtle.digest("SHA-256", bytes);
      const revision = Array.from(new Uint8Array(digest), (b) =>
        b.toString(16).padStart(2, "0"),
      ).join("");
      return { ...data, revision };
    }
    const current = await snapshot();
    if (!change) return Response.json(current);
    if (current.revision !== change.revision)
      return new Response("Room changed. Read it again before writing.", {
        status: 409,
      });
    const vector = Y.encodeStateVector(doc);
    if (change.tsx !== undefined) {
      if (language !== "typescript")
        throw new Error("tsx requires TypeScript.");
      const error = files.configure(current.multi, change.tsx);
      if (error) throw new Error(error);
    }
    if (current.multi) files.importFiles(files.review(change.files));
    else {
      if (
        change.files.length !== 1 ||
        change.files[0].path !== files.entry.path
      )
        throw new Error(
          "Write only " + files.entry.path + " in this single-file room.",
        );
      const text = doc.getText(main);
      text.delete(0, text.length);
      text.insert(0, change.files[0].content);
    }
    const next = await snapshot();
    await commit(Y.encodeStateAsUpdate(doc, vector));
    return Response.json(next);
  } finally {
    doc.destroy();
  }
}
