import assert from "node:assert/strict";
import { test } from "node:test";
import { tsxLanguage } from "@codemirror/lang-javascript";
import { usesTsx } from "../shared/esm-starters.ts";
import { available } from "../shared/language-starters.ts";
import { projects } from "../shared/projects.ts";
import { starter } from "../src/project-starters.ts";
import { resolveModule } from "../web/bundle-modules.ts";
import { readImportMap } from "../web/import-map.ts";

for (const language of ["javascript", "typescript"]) {
  for (const id of Object.keys(projects)) {
    if (!available(id, language)) continue;
    test(`${language} ${id} has no circular imports, including types`, () => {
      const { entry, files } = starter(id, language);
      const ext =
        language === "javascript" ? "js" : usesTsx(language, id) ? "tsx" : "ts";
      const sources = { [`main.${ext}`]: entry, ...files };
      const map = readImportMap(sources);
      const checked = new Set();

      function visit(file, stack = []) {
        if (checked.has(file) || file.endsWith(".json")) return;
        const chain = [...stack, file];
        assert.ok(!stack.includes(file), chain.join(" -> "));
        // Read the original declarations before the bundler erases type imports.
        const source = sources[file];
        const root = tsxLanguage.parser.parse(source).topNode;
        for (let node = root.firstChild; node; node = node.nextSibling) {
          if (!["ImportDeclaration", "ExportDeclaration"].includes(node.name))
            continue;
          const literal = node.getChild("String");
          if (!literal) continue;
          const name = source.slice(literal.from + 1, literal.to - 1);
          const target = resolveModule(
            name,
            file,
            false,
            sources,
            map?.resolve(name, "/" + file),
          );
          if (target.namespace === "room") visit(target.path, chain);
        }
        checked.add(file);
      }

      for (const file of Object.keys(sources)) visit(file);
    });
  }
}
