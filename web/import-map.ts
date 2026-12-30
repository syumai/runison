import type { Sources } from "./project.ts";

export const roomOrigin = "https://room.invalid";
const root = roomOrigin + "/";
const names = ["importmap.json", "import-map.json"];
type Entries = Map<string, URL | null>;

export function hasImportMap(files: Sources) {
  return names.some((name) => Object.hasOwn(files, name));
}

function urlLike(value: string) {
  return /^(?:\.{1,2}\/|\/|[a-z][a-z\d+.\-]*:)/i.test(value);
}

function object(value: unknown, field: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error(field + " must be an object");
  return value as Record<string, unknown>;
}

function entries(value: unknown): Entries {
  const result: Entries = new Map();
  for (const [name, target] of Object.entries(object(value, "imports"))) {
    if (!name) throw new Error("Empty import key");
    const key = urlLike(name) ? new URL(name, root).href : name;
    if (target === null) {
      result.set(key, null);
      continue;
    }
    if (typeof target !== "string" || !urlLike(target))
      throw new Error("Expected a URL or relative path for " + name);
    const url = new URL(target, root);
    if (
      url.username ||
      url.password ||
      (url.origin !== roomOrigin && url.origin !== "https://esm.sh") ||
      url.protocol !== "https:"
    )
      throw new Error(
        "Only room files and https://esm.sh are supported for " + name,
      );
    if (url.origin === roomOrigin) decodeURIComponent(url.pathname);
    if (key.endsWith("/") && !url.href.endsWith("/"))
      throw new Error("Target for " + name + " must end in /");
    result.set(key, url);
  }
  return result;
}

function resolveKey(specifier: string, table: Entries) {
  let key = table.has(specifier) ? specifier : "";
  if (!key)
    for (const candidate of table.keys()) {
      if (
        candidate.endsWith("/") &&
        candidate.length > key.length &&
        specifier.startsWith(candidate)
      )
        key = candidate;
    }
  if (!key) return;
  const target = table.get(key);
  if (!target) throw new Error("Import blocked by import map: " + specifier);
  if (key === specifier) return target;
  const remainder = specifier.slice(key.length);
  if (/%2f|%5c/i.test(remainder))
    throw new Error("Invalid separator in mapped import: " + specifier);
  const url = new URL(remainder, target);
  if (!url.href.startsWith(target.href))
    throw new Error("Import escapes mapped prefix: " + specifier);
  return url;
}

export function readImportMap(files: Sources) {
  const found = names.filter((name) => Object.hasOwn(files, name));
  if (!found.length) return;
  if (found.length > 1)
    throw new Error("Keep only one import map: " + found.join(" or "));
  const name = found[0];
  try {
    const map = object(JSON.parse(files[name]), "Import map");
    const imports = entries(map.imports === undefined ? {} : map.imports);
    const scopes = Object.entries(
      object(map.scopes === undefined ? {} : map.scopes, "scopes"),
    )
      .map(([path, items]) => ({
        prefix: new URL(path, root).href,
        items: entries(items),
      }))
      .sort((a, b) => b.prefix.length - a.prefix.length);
    function tables(importer: string) {
      const base = new URL(importer, root);
      return [
        ...scopes
          .filter(
            ({ prefix }) =>
              base.href === prefix ||
              (prefix.endsWith("/") && base.href.startsWith(prefix)),
          )
          .map((scope) => scope.items),
        imports,
      ];
    }
    return {
      entries(importer: string) {
        return new Map(
          tables(importer)
            .reverse()
            .flatMap((table) => [...table]),
        );
      },
      resolve(specifier: string, importer: string) {
        const key = urlLike(specifier)
          ? new URL(specifier, new URL(importer, root)).href
          : specifier;
        for (const table of tables(importer)) {
          const hit = resolveKey(key, table);
          if (hit) return hit;
        }
      },
    };
  } catch (error) {
    throw new Error(
      name +
        ": " +
        (error instanceof Error ? error.message : "Invalid import map"),
    );
  }
}
