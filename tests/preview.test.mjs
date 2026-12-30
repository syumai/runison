import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";

async function openRoom(t, language) {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(12000);
  await page.goto("http://localhost:8787/");
  await page.getByText(language, { exact: true }).click();
  await page.getByText("Create room").click();
  await page.getByText("Connected").waitFor();
  return page;
}

async function run(page, source) {
  if (source) {
    await page.locator(".cm-content").click();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.insertText(source);
  }
  await page.locator(".actions .primary").click();
}

test("PHP renders an interactive page and preserves it across layouts and raw output", async (t) => {
  const page = await openRoom(t, "PHP");
  const button = (name) => page.getByRole("button", { name, exact: true });
  const preview = page.frameLocator("#preview");
  const frame = page.locator("#preview");
  await run(page);
  await preview.getByText("Hello, Runison!").waitFor();
  await preview.getByText("Clicks: 0").click();
  await preview.getByText("Clicks: 1").waitFor();
  await button("Dock below").waitFor();
  const bounds = await frame.boundingBox();
  assert.ok(bounds.x > 400);
  await page
    .getByRole("separator", { name: "Resize preview" })
    .press("ArrowLeft");
  assert.ok((await frame.boundingBox()).width > bounds.width);
  await button("Dock below").click();
  assert.equal((await frame.boundingBox()).x, 0);
  await button("Maximize preview").click();
  assert.equal(await page.locator(".editor").isVisible(), false);
  await button("Restore preview").click();
  await button("Output").click();
  await page
    .locator("pre")
    .filter({ hasText: "<h1>Hello, Runison!</h1>" })
    .waitFor();
  await button("Preview").click();
  await preview.getByText("Clicks: 1").waitFor();
  await button("Dock right").click();
  await page.setViewportSize({ width: 375, height: 720 });
  await page.locator('[data-layout="right"]').waitFor();
  const narrow = await frame.boundingBox();
  assert.ok(narrow.x > 0 && narrow.x + narrow.width <= 375);
  assert.ok(
    await page
      .locator(".outputbar")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  );
  await run(page, '<?php echo "plain text";');
  await page.locator("pre").getByText("plain text").waitFor();
  assert.equal(await frame.count(), 0);
  await run(page, '<?php echo "<p>partial</p>"; throw new Exception("oops");');
  await page.locator("pre.failed").filter({ hasText: "oops" }).waitFor();
  assert.equal(await frame.count(), 0);
});

test("Dock preference follows the browser across rooms and viewport changes", async (t) => {
  const page = await openRoom(t, "JavaScript");
  const button = (name) => page.getByRole("button", { name, exact: true });
  const layout = (dock) =>
    page.locator(`.panel[data-layout="${dock}"] .grip`).waitFor();
  const preference = () =>
    page.evaluate(() => localStorage.getItem("runisonPanelDock"));
  await page.setViewportSize({ width: 390, height: 844 });
  await run(page, 'console.log("<h1>Hello</h1>");');
  await page.locator("#preview").waitFor();
  await layout("right");
  assert.equal(await preference(), null);
  await button("Dock below").click();
  await layout("bottom");
  assert.equal(await preference(), "bottom");
  await page.setViewportSize({ width: 1200, height: 800 });
  await button("Output").click();
  await layout("bottom");
  await page.reload();
  await page.getByText("Connected").waitFor();
  await run(page);
  await page.locator("#preview").waitFor();
  await layout("bottom");
  await page.goto("http://localhost:8787/");
  await button("Create room").click();
  await page.getByText("Connected").waitFor();
  await button("Output").click();
  await layout("bottom");
  await button("Dock right").click();
  await layout("right");
  assert.equal(await preference(), "right");
  await page.evaluate(() =>
    localStorage.setItem("runisonPreviewDock", "bottom"),
  );
  await page.reload();
  await page.getByText("Connected").waitFor();
  await button("Output").click();
  await layout("right");
  await page.evaluate(() => localStorage.removeItem("runisonPanelDock"));
  await page.reload();
  await page.getByText("Connected").waitFor();
  await button("Output").click();
  await layout("bottom");
});

test("JavaScript output can run inline scripts but cannot read the room or fetch resources", async (t) => {
  const page = await openRoom(t, "JavaScript");
  const requests = [];
  page.on("request", (r) => {
    if (r.url().includes("preview-probe")) requests.push(r.url());
  });
  const html = `<!DOCTYPE html><p>waiting</p><script>
  let state = "";
  try { parent.document.title } catch { state += "isolated "; }
  try { localStorage.length } catch { state += "private "; }
  fetch("/preview-probe").catch(()=>document.querySelector("p").textContent = state + "offline");
  </script>`;
  await run(page, "console.log(" + JSON.stringify(html) + ");");
  await page
    .frameLocator("#preview")
    .getByText("isolated private offline")
    .waitFor();
  assert.deepEqual(requests, []);
  await page.getByRole("button", { name: "Output", exact: true }).click();
  await page.getByRole("button", { name: "Clear output" }).click();
  assert.equal(await page.locator("#preview").count(), 0);
});
