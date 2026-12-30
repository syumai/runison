import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium } from "playwright";

test("Home keeps room creation in view and the background behind the last row", async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto("http://localhost:8787");
  const create = page.getByRole("button", { name: "Create room" });
  await create.waitFor();
  await page.evaluate(() => document.fonts.ready);

  for (const [width, height] of [
    [1280, 720],
    [1366, 768],
    [768, 768],
    [390, 844],
    [375, 667],
  ]) {
    await page.setViewportSize({ width, height });
    const button = await create.boundingBox();
    assert.ok(
      button.y + button.height <= height,
      `Create room at ${width}×${height}`,
    );
    if (height >= 720) {
      const last = await page.locator(".features span").last().boundingBox();
      assert.ok(
        last.y + last.height < height,
        `Last row at ${width}×${height}`,
      );
    }
  }

  await page.setViewportSize({ width: 320, height: 568 });
  await page.getByLabel("Toggle theme").click();
  await page.getByLabel("Multiple files").check();
  await page.getByLabel("Starter template").selectOption("poll");
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const bottom = await page.locator(".features span").last().boundingBox();
  const app = await page.locator(".app").boundingBox();
  assert.ok(bottom.y > 0 && bottom.y + bottom.height < 568);
  assert.ok(Math.round(app.y + app.height) >= 568);
});
