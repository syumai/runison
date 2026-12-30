import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = "http://localhost:8787/";
async function replace(page, source) {
  await page.locator(".cm-content").click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.insertText(source);
}
test("TypeScript tools follow local and remote edits and run the current emitted script", async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const host = await browser.newPage({
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const guest = await browser.newPage({
    viewport: { width: 375, height: 812 },
  });
  const errors = [];
  for (const page of [host, guest]) {
    page.setDefaultTimeout(10000);
    page.on("pageerror", (e) => errors.push(e.message));
  }
  await host.goto(base);
  await host.getByText("TypeScript", { exact: true }).click();
  await host.getByText("Create room").click();
  await host.getByText("Connected").waitFor();
  const run = host.locator(".actions .primary");
  const problems = host.locator(".ts-problems");
  await problems.waitFor();
  assert.match(await host.locator(".room-language").innerText(), /7\.\d+\.\d+/);
  await run.click();
  await host
    .locator("pre")
    .getByText("Hello, Runison!", { exact: true })
    .waitFor();
  const starter = host.locator(".cm-content");
  await starter.getByText("user", { exact: true }).last().hover();
  await host.locator(".ts-info").getByText("user: User").waitFor();
  await host.mouse.move(1, 1);
  await replace(host, "function greet(name: string) { return name }\ngreet(");
  await host.locator(".ts-info").filter({ hasText: "name: string" }).waitFor();
  await replace(host, "const user = { name: 'Ada' };\nuser");
  await host.keyboard.type(".");
  await host
    .locator(".cm-completionLabel")
    .filter({ hasText: "name" })
    .first()
    .waitFor();
  await host.keyboard.press("Tab");
  const lastLine = starter.locator(".cm-line").last();
  assert.equal(await lastLine.textContent(), "user.name");
  await host.locator(".cm-tooltip-autocomplete").waitFor({ state: "hidden" });
  await host.keyboard.press("Tab");
  assert.equal(await lastLine.textContent(), "  user.name");
  await host.keyboard.press("Shift+Tab");
  assert.equal(await lastLine.textContent(), "user.name");
  await host.keyboard.press("Home");
  await host.keyboard.press("ArrowRight");
  await host.keyboard.press("F12");
  await host.locator(".position").filter({ hasText: "Ln 1, Col 7" }).waitFor();

  await guest.goto(host.url());
  await guest.getByText("Connected").waitFor();
  await guest.locator(".ts-problems").waitFor();
  await replace(
    guest,
    '// 🦊 日本語\nconst a: number = "oops";\nconsole.log(Array.of<number>(42));',
  );
  await problems.filter({ hasText: "1" }).waitFor();
  assert.equal(await host.locator("pre").isVisible(), true);
  await guest.locator(".ts-problems").filter({ hasText: "1" }).waitFor();
  assert.equal(await guest.locator("#problems").isVisible(), false);
  await guest.locator(".ts-problems").click();
  const guestRow = guest.locator(".problem").filter({ hasText: "TS2322" });
  await guestRow.waitFor();
  assert.match(await guestRow.innerText(), /Ln 2, Col 7/);
  assert.equal(
    await guestRow.evaluate((el) => el.scrollWidth <= el.clientWidth),
    true,
  );
  await guest.locator(".ts-problems").click();
  await host.locator(".cm-lintRange-error").first().hover();
  const tooltip = host.locator(".cm-tooltip-hover");
  await tooltip.getByText("ts(2322)").waitFor();
  await tooltip.getByText("a: number").waitFor();
  await problems.click();
  await host
    .locator("#problems")
    .getByText(/TS2322/)
    .click();
  await host.locator(".position").filter({ hasText: "Ln 2, Col 7" }).waitFor();
  await problems.click();
  await run.click();
  await host.locator("#problems").getByText("TS2322").waitFor();
  await host.getByRole("button", { name: "Output", exact: true }).click();
  await host.locator("pre").getByText("[42]", { exact: true }).waitFor();
  await host.getByText("Copy run").click();
  assert.match(
    await host.evaluate(() => navigator.clipboard.readText()),
    /Array.of<number>/,
  );
  await replace(guest, "console.log(await Promise.resolve(55))");
  await starter.getByText("55").waitFor();
  await problems.filter({ hasText: "0" }).waitFor();
  await guest.locator("#problems").waitFor({ state: "hidden" });
  await run.click();
  await host.locator("pre").getByText("55", { exact: true }).waitFor();
  await replace(host, "const a: = ;");
  await run.click();
  await host
    .locator("pre")
    .getByText(/TS\d+:/)
    .waitFor();
  await replace(host, "export const x = 42; console.log(x);");
  await run.click();
  await host.locator("pre").getByText("42", { exact: true }).waitFor();
  assert.deepEqual(errors, []);
});

test("Only Run and Serve reveal current type errors, even before linting catches up", async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const problems = page.locator("#problems");
  await page.goto(base);
  await page.getByText("TypeScript", { exact: true }).click();
  await button("Create room").click();
  await page.getByText("Connected").waitFor();
  await page.locator(".ts-problems").waitFor();

  await replace(page, 'const x: number = "hello"; console.log(x);');
  await page.keyboard.press("Shift+Enter");
  await problems.getByText("TS2322").waitFor();
  await button("Output").click();
  await page.locator("#output").getByText("hello").waitFor();
  await button("Output").click();
  await replace(page, "console.log(42);");
  await page.keyboard.press("Shift+Enter");
  await page.locator("#output").getByText("42").waitFor();
  await button("Output").click();

  await button("Run mode").click();
  await button("HTTP server").click();
  await button("Keep my code").click();
  await replace(
    page,
    'const value: number = "served"; export default { fetch() { return new Response(String(value)); } };',
  );
  await page.locator(".cm-lintRange-error").first().waitFor();
  assert.equal(await problems.isVisible(), false);
  assert.equal(await page.locator(".grip").count(), 0);
  await page.locator(".actions .primary").click();
  await button("Stop server").waitFor();
  try {
    await problems.getByText("TS2322").waitFor();
    await button("Preview").click();
    await page.frameLocator("#preview").getByText("served").waitFor();
  } finally {
    await button("Stop server").click();
  }
});

test("only TypeScript loads Wasm and a failed download leaves the editor usable", async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  let downloads = 0;
  await page.context().route("**/compiler.bin", (route) => {
    downloads++;
    return route.abort();
  });
  await page.goto(base);
  await page.getByText("Create room").click();
  await page.getByText("Connected").waitFor();
  await page.locator(".actions .primary").click();
  await page.locator("pre").getByText("Hello, Runison!").waitFor();
  assert.equal(downloads, 0);
  await page.goto(base);
  await page.getByText("TypeScript", { exact: true }).click();
  await page.getByText("Create room").click();
  await page.getByText("Connected").waitFor();
  await page.getByText("TS failed · Retry").waitFor();
  assert.equal(downloads, 1);
  assert.equal(await page.locator(".actions .primary").isDisabled(), true);
  await replace(page, "const saved: number = 42");
  await page.locator(".cm-content").getByText("saved").waitFor();
  await page.context().unroute("**/compiler.bin");
  await page.getByText("TS failed · Retry").click();
  await page.locator(".ts-problems").waitFor();
  await page.getByText("Connected").waitFor();
  await page.locator(".cm-content").getByText("saved").waitFor();
});

test("TypeScript query comments show inferred types locally and follow remote edits", async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const host = await browser.newPage({
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const guest = await browser.newPage();
  host.setDefaultTimeout(10000);
  guest.setDefaultTimeout(10000);
  await host.goto(base);
  await host.getByText("TypeScript", { exact: true }).click();
  await host.getByText("Create room").click();
  await host.getByText("Connected").waitFor();
  const labels = host.locator(".ts-query");
  await labels.filter({ hasText: "(user: User) => string" }).waitFor();
  const source = [
    'const user = { name: "Ada" };',
    "//    ^?",
    "const n = user.name;",
    "//             ^?",
    "let size = 123;",
    "// ^?",
    "const text = `hello",
    "// ^?",
    "`;",
    "console.log(n);",
  ].join("\n");
  await replace(host, source);
  await labels.nth(2).waitFor();
  assert.deepEqual(await labels.allTextContents(), [
    "{ name: string; }",
    "string",
    "number",
  ]);
  await host.locator(".actions .primary").click();
  await host.locator("pre").getByText("Ada", { exact: true }).waitFor();
  await host.getByText("Copy run").click();
  const copy = await host.evaluate(() => navigator.clipboard.readText());
  assert.ok(copy.includes(source));
  assert.ok(!copy.includes("name: string"));
  await guest.goto(host.url());
  await guest.getByText("Connected").waitFor();
  await guest.locator(".ts-query").nth(2).waitFor();
  const detail = host.locator(".ts-detail");
  await labels.first().click();
  await detail.filter({ hasText: "user: {" }).waitFor();
  assert.match(await detail.textContent(), /\n +name: string;/);
  await labels.first().click();
  await detail.waitFor({ state: "detached" });
  await labels.nth(1).click();
  await detail.filter({ hasText: "name: string" }).waitFor();
  await host.keyboard.press("Escape");
  await detail.waitFor({ state: "detached" });
  await labels.first().click();
  await detail.waitFor();
  await replace(guest, source.replace('"Ada"', "123"));
  await labels.first().filter({ hasText: "name: number" }).waitFor();
  await detail.waitFor({ state: "detached" });
  assert.equal(await labels.nth(1).innerText(), "number");
  await replace(guest, "let size = 123;");
  await labels.first().waitFor({ state: "detached" });
});

test("Type details reveal local interfaces, docs and the end of long types on touch screens", async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({
    hasTouch: true,
    viewport: { width: 375, height: 720 },
  });
  page.setDefaultTimeout(10000);
  await page.goto(base);
  await page.getByText("TypeScript", { exact: true }).click();
  await page.getByText("Create room").click();
  await page.getByText("Connected").waitFor();
  const label = page.locator(".ts-query");
  const detail = page.locator(".ts-detail");
  await label.waitFor();
  await replace(
    page,
    [
      "interface User { name: string; age?: number }",
      "/** Active account */",
      'const account: User = { name: "Ada" };',
      "//    ^?",
    ].join("\n"),
  );
  await label.filter({ hasText: /^User$/ }).tap();
  await detail.filter({ hasText: "Active account" }).waitFor();
  assert.match(
    await detail.textContent(),
    /account: User[\s\S]+interface User .*age\?: number/,
  );
  await page.locator(".cm-content").tap();
  await detail.waitFor({ state: "detached" });
  const fields = Array.from({ length: 50 }, (_, i) => "field" + i + ": 0");
  await replace(page, "const data = {" + fields.join(", ") + "};\n//    ^?");
  await label.filter({ hasText: "field0" }).tap();
  await detail.filter({ hasText: "field49: number" }).waitFor();
  const box = await detail.boundingBox();
  assert.ok(box.x >= 0 && box.x + box.width <= 375);
});
