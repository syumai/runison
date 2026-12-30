import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

test("MCP guide copies client setup and prompts and delivers the Runison skill", async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({
    locale: "ja-JP",
    permissions: ["clipboard-read", "clipboard-write"],
  });
  await page.goto("http://localhost:8787/");
  await page.getByRole("link", { name: "MCP", exact: true }).click();
  await page.locator(".guide-tabs").waitFor();
  assert.match(await page.title(), /Runison MCP/);
  const copy = async (container) => {
    await container.locator(".guide-copy").click();
    await container.locator(".lucide-check").waitFor();
    return page.evaluate(() => navigator.clipboard.readText());
  };
  const panel = page.locator(".guide-panel").first();
  const endpoint = "https://runison.syumai.app/mcp";
  assert.ok((await copy(panel)).includes(endpoint));
  await page.getByRole("button", { name: "English" }).click();
  for (const [name, expected] of [
    ["Codex", "codex mcp add runison --url " + endpoint],
    ["Claude Code", "claude mcp add --transport http runison " + endpoint],
    ["URL", endpoint],
  ]) {
    await page.getByRole("button", { name, exact: true }).click();
    assert.equal(await copy(panel), expected);
  }
  for (const card of await page.locator(".guide-grid article").all()) {
    assert.equal(await copy(card), await card.locator("p").innerText());
  }
  await page.getByRole("link", { name: "Runison Skill" }).click();
  assert.ok(page.url().endsWith("#skill"));
  assert.equal(
    await copy(page.locator("#skill")),
    "npx skills add syumai/runison --skill runison",
  );
  const downloading = page.waitForEvent("download");
  await page.getByText("SKILL.md", { exact: true }).click();
  const file = await downloading;
  assert.equal(file.suggestedFilename(), "SKILL.md");
  assert.deepEqual(
    await readFile(await file.path()),
    await readFile(new URL("../skills/runison/SKILL.md", import.meta.url)),
  );
  await page.getByRole("button", { name: "Toggle theme" }).click();
  await page.getByRole("button", { name: "日本語" }).click();
  for (const width of [320, 375, 768, 1280]) {
    await page.setViewportSize({ width, height: 720 });
    assert.equal(await page.evaluate(() => document.body.scrollWidth), width);
  }
});
