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
export type DroppedFile = {
  path: string;
  content: string;
  previous?: { id: string; content: string };
};

function validatePaths(paths: string[], others: SourceFile[]) {
  const existing = [...others];
  for (const path of paths) {
    const error = checkPath(path, existing);
    if (error) throw new Error(path + " — " + error);
    existing.push({ path, id: "" });
  }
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
    move(path: string, dir: string, original: SourceFile[]) {
      const folder = path.endsWith("/");
      if (folder && dir.startsWith(path))
        throw new Error("Cannot move a folder into itself.");
      const base = path.lastIndexOf("/", path.length - 2) + 1;
      if (dir === path.slice(0, base)) return;
      const all = files();
      const belongs = (f: SourceFile) =>
        folder ? f.path.startsWith(path) : f.path === path;
      const moving = all.filter(belongs);
      const initial = original.filter(belongs);
      if (
        !moving.length ||
        moving.length !== initial.length ||
        moving.some(
          (f) => !initial.some((old) => old.id === f.id && old.path === f.path),
        )
      )
        throw new Error("The selection changed. Drag it again.");
      if (moving.some((f) => f.id === main))
        throw new Error("The entry file cannot be moved.");
      const others = all.filter((f) => !belongs(f));
      if (
        folder &&
        others.some((f) => f.path.startsWith(dir + path.slice(base)))
      )
        throw new Error("That folder already exists.");
      const destinations = moving.map((f) => dir + f.path.slice(base));
      validatePaths(destinations, others);
      doc.transact(() =>
        moving.forEach((f, i) => names.set(f.id, destinations[i])),
      );
    },
    review(items: DroppedFile[]) {
      const all = files();
      return items.map(({ path, content }): DroppedFile => {
        const existing = all.find((f) => f.path === path);
        return {
          path,
          content,
          previous: existing
            ? { id: existing.id, content: doc.getText(existing.id).toString() }
            : undefined,
        };
      });
    },
    importFiles(items: DroppedFile[]) {
      if (!settings.get("multi"))
        throw new Error("Multiple files is disabled.");
      const all = files();
      const replacing = new Set<string>();
      for (const { path, previous } of items) {
        if (!previous) continue;
        if (
          !all.some((f) => f.path === path && f.id === previous.id) ||
          doc.getText(previous.id).toString() !== previous.content
        )
          throw new Error(path + " changed. Drop the files again to review.");
        replacing.add(previous.id);
      }
      validatePaths(
        items.map((item) => item.path),
        all.filter((f) => !replacing.has(f.id)),
      );
      const ids = items.map(
        (item) => item.previous?.id ?? "file:" + crypto.randomUUID(),
      );
      doc.transact(() =>
        items.forEach(({ path, content, previous }, index) => {
          const id = ids[index];
          if (!previous) names.set(id, path);
          const text = doc.getText(id);
          if (text.toString() === content) return;
          text.delete(0, text.length);
          text.insert(0, content);
        }),
      );
      return ids;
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
