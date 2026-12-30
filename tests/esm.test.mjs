import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";

test("ESM loads only on Run, restricts transitive imports and keeps Preview isolated", async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(16000);
  const requests = [];
  const blocked = [];
  await page.route("https://outside.invalid/**", (route) => {
    blocked.push(route.request().url());
    return route.abort();
  });
  await page.route("https://esm.sh/**", (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    requests.push({
      path,
      referer: req.headers().referer,
      cookie: req.headers().cookie,
    });
    const body = {
      "/example@1": 'export {message} from "/pkg/value.mjs";',
      "/pkg/value.mjs": 'export const message = "Module loaded";',
      "/bad": 'import "https://outside.invalid/bad.js";',
    }[path];
    return route.fulfill({
      contentType: "text/javascript",
      body: body ?? "",
      headers: { "Access-Control-Allow-Origin": "*" },
    });
  });
  await page.goto("http://localhost:8787");
  const starter = page.getByLabel("Starter template");
  await starter.selectOption("react");
  await page.getByText("Python", { exact: true }).click();
  assert.equal(await starter.inputValue(), "console");
  assert.equal(
    await starter.locator('option[value="hono"],option[value="react"]').count(),
    0,
  );
  await page.getByText("JavaScript", { exact: true }).click();
  await page.getByText("Create room").click();
  await page.getByText("Connected").waitFor();
  const run = async (code) => {
    await page.locator(".cm-content").click();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.insertText(code);
    await page.locator(".actions .primary").click();
  };
  assert.deepEqual(requests, []);
  await run(`// @preview
import { message } from "example@1";
let result = message;
try { parent.document.title } catch { result += " isolated"; }
try { await fetch("https://outside.invalid/request"); } catch { result += " offline"; }
document.getElementById("root").textContent = result;`);
  await page
    .frameLocator("#preview")
    .getByText("Module loaded isolated offline")
    .waitFor();
  assert.deepEqual(
    requests.map((r) => r.path),
    ["/example@1", "/pkg/value.mjs"],
  );
  assert.ok(requests.every((r) => !r.referer && !r.cookie));
  await run('import "https://esm.sh/bad";');
  await page
    .locator("pre.failed")
    .filter({ hasText: "Only imports from https://esm.sh" })
    .waitFor();
  assert.deepEqual(blocked, []);
});
