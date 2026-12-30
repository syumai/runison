import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { readImportMap } from "../web/import-map.ts";
import { esmMode } from "../web/pack.ts";

const parse = (map) => readImportMap({ "importmap.json": JSON.stringify(map) });
test("Import maps resolve exact names, prefixes, scopes and URL references", () => {
  const map = parse({
    imports: {
      ui: "./ui/index.ts",
      "ui/": "./ui/",
      "ui/v2/": "./next/",
      "ui/v2/a": "./special.ts",
      "./old.ts": "./new.ts",
      blocked: null,
    },
    scopes: {
      "./feature/": { ui: "./feature/local.ts" },
      "./feature/child/": { "ui/": "https://esm.sh/pkg@1/" },
      "https://esm.sh/pkg@1/": { "https://esm.sh/old": "https://esm.sh/new" },
    },
  });
  assert.equal(map.resolve("ui", "main.ts").pathname, "/ui/index.ts");
  assert.equal(map.resolve("ui/v2/button", "main.ts").pathname, "/next/button");
  assert.equal(map.resolve("ui/v2/a", "main.ts").pathname, "/special.ts");
  assert.equal(
    map.resolve("ui", "feature/child/index.ts").pathname,
    "/feature/local.ts",
  );
  assert.equal(
    map.resolve("ui/v2/a", "feature/child/index.ts").href,
    "https://esm.sh/pkg@1/v2/a",
  );
  assert.equal(map.resolve("../old.ts", "feature/main.ts").pathname, "/new.ts");
  assert.equal(
    map.resolve("/old", "https://esm.sh/pkg@1/app.mjs").href,
    "https://esm.sh/new",
  );
  assert.equal(map.resolve("unmapped", "main.ts"), undefined);
  assert.throws(() => map.resolve("blocked", "main.ts"), /blocked/);
  assert.throws(() => map.resolve("ui/../other", "main.ts"), /escapes/);
});
test("Invalid import maps fail before fetching and cannot allow other origins", () => {
  for (const target of [
    "http://esm.sh/pkg",
    "https://elsewhere.invalid/pkg",
    "https://user@esm.sh/mod",
    "//outside.invalid/",
    "data:text/javascript,1",
    "other",
    42,
  ]) {
    assert.throws(() => parse({ imports: { bad: target } }), /importmap.json/);
  }
  assert.throws(() => parse({ imports: { "lib/": "./lib" } }), /end in/);
  assert.throws(
    () => readImportMap({ "importmap.json": "{" }),
    /importmap.json/,
  );
  assert.throws(
    () => readImportMap({ "importmap.json": "{}", "import-map.json": "{}" }),
    /only one/,
  );
  const files = { "main.js": 'import "./app.js"', "import-map.json": "{}" };
  assert.equal(esmMode("javascript", "main.js", files, false), "script");
  assert.equal(esmMode("typescript", "main.js", files, true), "server");
});
test("Editing the map retargets a TypeScript alias in the editor and at runtime", async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(16000);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const tab = (name) => page.getByRole("tab", { name, exact: true });
  const replace = async (source) => {
    await page.locator(".cm-content").click();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.insertText(source);
  };
  await page.goto("http://localhost:8787");
  await page.getByText("TypeScript", { exact: true }).click();
  await page.getByLabel("Multiple files").check();
  await button("Create room").click();
  await page.getByText("Connected").waitFor();
  for (const [name, text] of [
    ["lib/a.ts", "export const value = 42;"],
    ["lib/b.ts", 'export const value = "answer";'],
    ["importmap.json", '{"imports":{"alias":"./lib/a.ts"}}'],
  ]) {
    await button("New file").click();
    await page.getByLabel("File path").fill(name);
    await button("Create file").click();
    await page
      .getByRole("tab", {
        name: name.split("/").pop(),
        selected: true,
        exact: true,
      })
      .waitFor();
    await replace(text);
  }
  await tab("main.ts").click();
  await replace(
    'import {value} from "alias"; const x: string = value; console.log(x);',
  );
  await page.locator(".actions .primary").click();
  await page
    .locator(".problem-message")
    .filter({ hasText: /not assignable to type 'string'/ })
    .waitFor();
  await button("Output").click();
  await page.locator("pre").getByText("42", { exact: true }).waitFor();
  await tab("importmap.json").click();
  await replace('{"imports":{"alias":"./lib/b.ts"}}');
  await tab("main.ts").click();
  await page
    .locator(".problem-count")
    .getByText("0", { exact: true })
    .waitFor();
  await page.locator(".actions .primary").click();
  await page.locator("pre").getByText("answer", { exact: true }).waitFor();
  await tab("importmap.json").click();
  await replace("{");
  await page.locator(".actions .primary").click();
  await page
    .locator("pre.failed")
    .filter({ hasText: "importmap.json" })
    .waitFor();
});
