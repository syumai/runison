import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { languages } from "../shared/languages.ts";
import { templates } from "../shared/templates.ts";

const base = "http://localhost:8787";
const button = (page, name) => page.getByRole("button", { name, exact: true });
const starter = (page) =>
  page.getByRole("combobox", { name: "Starter template" });

test("The room API validates templates against the selected file mode", async () => {
  for (const options of [
    { template: "unknown" },
    { template: "react" },
    { template: "hono", multi: true },
    { template: "poll" },
    { multi: true, template: "unknown" },
    { template: "api", multi: true },
  ]) {
    const response = await fetch(base + "/api/rooms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ language: "ruby", ...options }),
    });
    assert.equal(response.status, 400);
  }
});

test("Single-file starters render HTML and switch to a stateful JSON API in every language", async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  for (const [language, config] of Object.entries(languages)) {
    await t.test(language, async () => {
      const page = await browser.newPage();
      page.setDefaultTimeout(15000);
      try {
        await page.goto(base);
        await page.getByText(config.name, { exact: true }).click();
        const multi = page.getByLabel("Multiple files");
        await multi.check();
        assert.equal(await starter(page).inputValue(), "basic");
        await multi.uncheck();
        await starter(page).selectOption("html");
        await button(page, "Create room").click();
        await page.getByText("Connected").waitFor();
        const run = page.locator(".actions .primary");
        await run.click();
        const frame = page.frameLocator("#preview");
        if (language === "php") {
          await frame.getByText("Clicks: 0").click();
          await frame.getByText("Clicks: 1").waitFor();
        } else {
          await frame.getByText("Next color").click();
          await frame.getByText("#087961").waitFor();
        }
        const pick = page.getByRole("combobox", { name: "Load template" });
        await pick.selectOption("api");
        await button(page, "Cancel").click();
        await frame.locator("button").waitFor();
        await pick.selectOption("api");
        await button(page, "Use template").click();
        assert.match(await run.textContent(), /Serve/);
        assert.equal(await page.locator("#preview").count(), 0);
        await run.click();
        const url = await page.locator(".server-bar a").getAttribute("href");
        await frame
          .locator("body")
          .getByText(/visits/)
          .first()
          .waitFor();
        const response = await fetch(url + "example", { method: "POST" });
        assert.deepEqual(await response.json(), {
          visits: 2,
          method: "POST",
          path: "/example",
        });
        await button(page, "Stop server").click();
        await page.locator(".server-bar").waitFor({ state: "hidden" });
        await pick.selectOption("console");
        await button(page, "Use template").click();
        assert.match(await run.textContent(), /Run/);
        await run.click();
        await page
          .locator("#output")
          .filter({ hasText: "Hello, Runison!" })
          .waitFor();
      } finally {
        await page.close();
      }
    });
  }
});

test("A server starter is seeded once for participants and never auto-runs", async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const host = await browser.newPage();
  await host.goto(base);
  await starter(host).selectOption("counter");
  await button(host, "Create room").click();
  await host.getByText("Connected").waitFor();
  const peer = await browser.newPage();
  await peer.goto(host.url());
  await peer.getByText("Connected").waitFor();
  for (const page of [host, peer]) {
    assert.match(
      await page.locator(".actions .primary").textContent(),
      /Serve/,
    );
    assert.equal(await page.locator(".server-bar").count(), 0);
    const content = await page.locator(".cm-line").allTextContents();
    assert.equal(
      content.join("\n").trim(),
      templates.counter.code("javascript").trim(),
    );
  }
});
