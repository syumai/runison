import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium } from "playwright";

const base = "http://localhost:8787";

test("Room layout stays in place through lazy loading, initial sync and late fonts", async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  for (const [width, height, options] of [
    [1280, 720, { language: "typescript", multi: true, template: "hono" }],
    [390, 844, { language: "typescript", multi: true, template: "hono" }],
    [390, 844, { language: "javascript" }],
  ]) {
    const page = await browser.newPage({ viewport: { width, height } });
    page.setDefaultTimeout(15000);
    const response = await page.request.post(base + "/api/rooms", {
      data: options,
    });
    assert.equal(response.status(), 201);
    const { id } = await response.json();
    const bundle = Promise.withResolvers();
    const sync = Promise.withResolvers();
    const fonts = Promise.withResolvers();
    await page.route("**/web/room.tsx*", async (route) => {
      await bundle.promise;
      await route.continue();
    });
    await page.route("**/*.woff2", async (route) => {
      await fonts.promise;
      await route.continue();
    });
    await page.routeWebSocket("**/yjs/**", (socket) => {
      const server = socket.connectToServer();
      server.onMessage(async (message) => {
        await sync.promise;
        socket.send(message);
      });
    });
    await page.addInitScript(() => {
      window.shifts = [];
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries())
          if (!entry.hadRecentInput) window.shifts.push(entry.value);
      }).observe({ type: "layout-shift", buffered: true });
    });
    const bounds = () =>
      page
        .locator(".nav, .brand, .room-id, .tools, .editor-bar, .output, .status")
        .evaluateAll((els) =>
          els.map((el) => el.getBoundingClientRect().toJSON()),
        );
    try {
      await page.goto(base + "/rooms/" + id, { waitUntil: "domcontentloaded" });
      const message = page.getByText("Opening room…");
      await message.waitFor();
      const shell = await bounds();
      const loading = await message.boundingBox();
      bundle.resolve();
      await page.getByText("Connecting…").waitFor();
      assert.deepEqual(await bounds(), shell);
      assert.deepEqual(await message.boundingBox(), loading);
      assert.equal(await page.locator(".editor").isVisible(), false);
      sync.resolve();
      await page.getByText("Connected").waitFor();
      await page.locator(".cm-line").first().waitFor();
      assert.equal(
        await page.locator(".file-tabs").isVisible(),
        !!options.multi,
      );
      const editor = await page.locator(".editor").boundingBox();
      fonts.resolve();
      if (options.language === "typescript")
        await page.locator(".ts-problems").waitFor();
      await page.evaluate(async () => {
        await document.fonts.ready;
        await new Promise((done) =>
          requestAnimationFrame(() => requestAnimationFrame(done)),
        );
      });
      assert.deepEqual(await bounds(), shell);
      assert.deepEqual(await page.locator(".editor").boundingBox(), editor);
      assert.deepEqual(await page.evaluate(() => window.shifts), []);
    } finally {
      bundle.resolve();
      sync.resolve();
      fonts.resolve();
      await page.close();
    }
  }
});
