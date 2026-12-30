import { Doc } from "yjs";
import type { Language } from "../shared/languages.ts";

export const extensions = {
  javascript: "js",
  typescript: "ts",
  python: "py",
  ruby: "rb",
  php: "php",
  perl: "pl",
};
export type SourceFile = { id: string; path: string };
export type Sources = Record<string, string>;
export const main = "codemirror";
export function checkPath(path: string, others: SourceFile[]) {
  if (
    !path ||
    path.length > 180 ||
    path
      .split("/")
      .some(
        (part) =>
          !part.trim() ||
          part === "." ||
          part === ".." ||
          part.trim() !== part ||
          /[\\:*?"<>|\x00-\x1f]/.test(part),
      )
  )
    return "Enter a relative path, such as lib/helpers.js.";
  if (
    others.some(
      (f) =>
        f.path === path ||
        f.path.startsWith(path + "/") ||
        path.startsWith(f.path + "/"),
    )
  )
    return "That path is already in use.";
}
export function project(
  doc: Doc,
  language: Language,
  notify: (files: SourceFile[]) => void,
) {
  const settings = doc.getMap<boolean>("settings");
  const names = doc.getMap<string>("paths");
  const tsx = () => language === "typescript" && !!settings.get("tsx");
  const entry = () => ({
    id: main,
    path: tsx() ? "main.tsx" : "main." + extensions[language],
  });
  function files() {
    const list = [entry()];
    for (const [id, path] of names)
      if (id.startsWith("file:") && typeof path === "string")
        list.push({ id, path });
    return list;
  }
  const refresh = () => notify(settings.get("multi") ? files() : []);
  names.observe(refresh);
  settings.observe(refresh);
  function sources() {
    const list = files();
    const result: Sources = Object.create(null);
    for (const { id, path } of list) {
      if (checkPath(path, []) || Object.hasOwn(result, path))
        throw new Error(
          "Conflicting file path: " +
            path +
            ". Rename the file before running.",
        );
      result[path] = doc.getText(id).toString();
    }
    return result;
  }
  return {
    sources,
    get entry() {
      return entry();
    },
    language,
    tsx,
    files,
    startsInServerMode: () =>
      settings.get("multi") && settings.get("startInServerMode"),
    enabled: () => !!settings.get("multi"),
    configure(multi: boolean, useTsx: boolean) {
      if (language === "typescript" && useTsx !== tsx()) {
        const path = useTsx ? "main.tsx" : "main.ts";
        if (checkPath(path, files().slice(1)))
          return (
            "Rename the existing " + path + " before changing the entry file."
          );
      }
      doc.transact(() => {
        if (language === "typescript" && useTsx !== tsx())
          settings.set("tsx", useTsx);
        if (multi !== !!settings.get("multi")) settings.set("multi", multi);
      });
    },
    save(path: string, id: string = "file:" + crypto.randomUUID()) {
      const error = checkPath(
        path,
        files().filter((f) => f.id !== id),
      );
      if (error) throw new Error(error);
      names.set(id, path);
      return id;
    },
    write(source: SourceFile, path: string, force: boolean) {
      if (!path || path === source.path) return source.path;
      if (!settings.get("multi"))
        throw new Error("Enable multiple files in Room settings.");
      const target = files().find((file) => file.path === path);
      if (target && !force)
        throw new Error("File exists. Use :w! to overwrite.");
      const content = doc.getText(source.id).toString();
      doc.transact(() => {
        const text = doc.getText(target?.id ?? this.save(path));
        if (text.toString() === content) return;
        text.delete(0, text.length);
        text.insert(0, content);
      });
      return path;
    },
    remove(id: string) {
      if (!names.has(id)) return;
      doc.transact(() => {
        names.delete(id);
        const text = doc.getText(id);
        text.delete(0, text.length);
      });
    },
  };
}
export type Project = ReturnType<typeof project>;
