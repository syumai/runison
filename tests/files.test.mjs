import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { pack } from "../web/pack.ts";

const base = "http://localhost:8787";
for (const [language, entry, code, path, other] of [
  [
    "javascript",
    "main.js",
    'import {n} from "./lib/helper"; console.log(n)',
    "lib/helper.js",
    "export const n=42;",
  ],
  [
    "typescript",
    "main.ts",
    'import {n} from "./lib/helper"; console.log(n)',
    "lib/helper.ts",
    "export const n:number=42;",
  ],
  [
    "php",
    "main.php",
    '<?php require __DIR__."/lib/test.php"; ?><?= $msg ?>',
    "lib/test.php",
    "<?php $msg=42;",
  ],
  [
    "python",
    "main.py",
    "from lib.helper import n\nprint(n)",
    "lib/helper.py",
    "n=42",
  ],
  [
    "ruby",
    "main.rb",
    'require_relative "lib/helper"\nputs X',
    "lib/helper.rb",
    "X=42",
  ],
  [
    "perl",
    "main.pl",
    "use Foo;print Foo::n();undef;",
    "Foo.pm",
    "package Foo;sub n {42} 1;",
  ],
]) {
  test(language + " loads local modules", async () => {
    const packed = await pack(language, entry, {
      [entry]: code,
      [path]: other,
    });
    const res = await fetch(base + "/api/run", {
      method: "POST",
      body: JSON.stringify({ language, code: packed }),
    });
    const data = await res.json();
    assert.equal(data.error, undefined);
    assert.deepEqual(data.stdout, ["42"]);
  });
}
async function edit(page, source) {
  await page.locator(".cm-content").click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.insertText(source);
}
test("shared paths and content, independent tabs, TypeScript modules and non-destructive mode changes", async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const host = await browser.newPage();
  const guest = await browser.newPage();
  const errors = [];
  for (const p of [host, guest]) {
    p.on("pageerror", (e) => errors.push(e.message));
    p.setDefaultTimeout(12000);
  }
  const button = (name) => host.getByRole("button", { name, exact: true });
  const toggle = async () => {
    await button("Room settings").click();
    await host.getByLabel("Multiple files").click();
    await button("Save room settings").click();
  };
  await host.goto(base);
  await host.getByText("TypeScript", { exact: true }).click();
  await button("Create room").click();
  await host.getByText("Connected").waitFor();
  await guest.goto(host.url());
  await guest.getByText("Connected").waitFor();
  await toggle();
  await button("New file").click();
  await host.getByLabel("File path").fill("../math.ts");
  await button("Create file").click();
  await host.getByRole("alert").waitFor();
  await host.getByLabel("File path").fill("lib/math.ts");
  await button("Create file").click();
  await host.getByRole("tab", { name: "math.ts", selected: true }).waitFor();
  await edit(host, "export const answer: number = 42;");
  await guest.getByRole("tab", { name: "main.ts", selected: true }).waitFor();
  await edit(guest, 'import {answer} from "./lib/math";\nconsole.log(answer);');
  // Wait for the remote change before running from a different tab.
  await host.getByRole("tab", { name: "main.ts" }).click();
  await host
    .locator(".cm-content")
    .getByText("answer", { exact: true })
    .first()
    .waitFor();
  await host.getByRole("tab", { name: "math.ts" }).click();
  await host.locator(".actions .primary").click();
  await host.locator("pre").getByText("42", { exact: true }).waitFor();
  await guest.getByRole("button", { name: "math.ts", exact: true }).click();
  await guest.locator(".cm-content").getByText("42", { exact: true }).waitFor();
  await edit(guest, "export const answer = 43;");
  await host.locator(".cm-content").getByText("43", { exact: true }).waitFor();
  await host.locator(".file-row[data-current=true]").hover();
  await button("Rename lib/math.ts").click();
  await host.getByLabel("File path").fill("number.ts");
  await button("Rename").click();
  await guest.getByRole("tab", { name: "number.ts", selected: true }).waitFor();
  await toggle();
  await guest.locator(".file-tabs").waitFor({ state: "hidden" });
  await guest.reload();
  await guest.getByText("Connected").waitFor();
  await toggle();
  await guest.getByRole("button", { name: "number.ts", exact: true }).click();
  await guest.locator(".cm-content").getByText("43", { exact: true }).waitFor();
  await host.getByRole("button", { name: "number.ts", exact: true }).hover();
  await button("Delete number.ts").click();
  await button("Delete").click();
  await guest.getByRole("tab", { name: "main.ts", selected: true }).waitFor();
  assert.deepEqual(errors, []);
});
