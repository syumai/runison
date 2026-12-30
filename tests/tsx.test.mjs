import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";

test("TSX supports shared entry settings, typed props and editing imported components", async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(15000);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const active = (name) =>
    page.getByRole("tab", { name, selected: true, exact: true }).waitFor();
  const replace = async (source) => {
    await page.locator(".cm-content").click();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.insertText(source);
  };
  const problems = page.locator("#problems");
  await page.goto("http://localhost:8787");
  await page.getByText("TypeScript", { exact: true }).click();
  await page.getByLabel("Multiple files").check();
  await page.getByLabel("Starter template").selectOption("react");
  await button("Create room").click();
  await page.getByText("Connected").waitFor();
  await active("main.tsx");
  await replace(
    'import { Counter } from "./Counter";\nconst element = <Counter initial="bad" />;',
  );
  await page.locator(".cm-lintRange-error").first().waitFor();
  assert.equal(await problems.isVisible(), false);
  await page.locator(".ts-problems").click();
  await problems.getByText(/not assignable to type 'number'/).waitFor();
  await replace(
    'import { Counter } from "./Counter";\nconst element = <Counter initial={2} />;',
  );
  await page
    .locator(".problem-count")
    .getByText("0", { exact: true })
    .waitFor();
  await button("Counter.tsx").click();
  await active("Counter.tsx");
  await replace(
    "export function Counter({initial}: {initial:number}) { return <p>{initial.missing}</p>; }",
  );
  await problems.getByText(/Property 'missing'/).waitFor();
  await replace(
    "export function Counter({initial}: {initial:number}) { return <p>{initial}</p>; }",
  );
  await page
    .locator(".problem-count")
    .getByText("0", { exact: true })
    .waitFor();
  await button("Room settings").click();
  await page.getByLabel("Use TSX for the entry file").uncheck();
  await button("Save room settings").click();
  await button("main.ts").click();
  await active("main.ts");
  assert.match(await page.locator(".cm-content").innerText(), /initial=\{2\}/);
  await page.reload();
  await page.getByText("Connected").waitFor();
  await active("main.ts");
  await button("Room settings").click();
  await page.getByLabel("Use TSX for the entry file").check();
  await button("Save room settings").click();
  await active("main.tsx");
  await page
    .locator(".problem-count")
    .getByText("0", { exact: true })
    .waitFor();
});

test("Loading a TSX template in an existing single-file room enables completion", async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(15000);
  await page.goto("http://localhost:8787");
  await page.getByText("TypeScript", { exact: true }).click();
  await page.getByText("Create room").click();
  await page.getByText("Connected").waitFor();
  await page.getByLabel("Load template", { exact: true }).selectOption("react");
  await page.getByRole("button", { name: "Use template" }).click();
  const editor = page.locator(".cm-content");
  await editor
    .getByText(/root.render/)
    .first()
    .waitFor();
  await page.getByRole("button", { name: "Room settings" }).click();
  assert.ok(await page.getByLabel("Use TSX for the entry file").isChecked());
  await page.keyboard.press("Escape");
  await editor.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.insertText(
    "const info = {title: 'Runison'};\nconst heading = <h1>{info}</h1>;",
  );
  await page.keyboard.press("End");
  for (let i = 0; i < 7; i++) await page.keyboard.press("ArrowLeft");
  await page.keyboard.type(".");
  await page
    .locator(".cm-completionLabel")
    .filter({ hasText: "title" })
    .first()
    .waitFor();
  await page.keyboard.press("Tab");
  assert.match(await editor.innerText(), /info\.title/);
});
