import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { languages } from "../shared/languages.ts";

test("Multi-file starters run in every language and are available only at creation", async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  for (const { name } of Object.values(languages)) {
    await t.test(name, async (t) => {
      const page = await browser.newPage();
      t.after(() => page.close());
      page.setDefaultTimeout(10000);
      const starter = page.getByLabel("Starter template");
      const action = page.locator(".actions .primary");
      for (const id of ["leaderboard", "poll"]) {
        await page.goto("http://localhost:8787");
        await page.getByText(name, { exact: true }).click();
        await page.getByLabel("Multiple files").check();
        await starter.selectOption(id);
        await page.getByRole("button", { name: "Create room" }).click();
        await page.getByText("Connected").waitFor();
        assert.equal(
          await page
            .locator('option[value="poll"], option[value="leaderboard"]')
            .count(),
          0,
        );
        await page.getByRole("tab", { name: /main\./ }).waitFor();
        if (id === "leaderboard") {
          const response = page.waitForResponse((res) =>
            res.url().endsWith("/api/run"),
          );
          await action.click();
          const result = await (await response).json();
          assert.equal(result.error, undefined);
          assert.equal(
            result.stdout.join("\n").trim(),
            "Lin: 27\nAda: 25\nSam: 21",
          );
        } else {
          await page.reload();
          await page.getByText("Connected").waitFor();
          assert.match(await action.textContent(), /Serve/);
          await action.click();
          const url = await page.locator(".server-bar a").getAttribute("href");
          try {
            const frame = page.frameLocator("#preview");
            await frame.getByText("Tea · 0").click();
            await frame.getByText("Tea · 1").waitFor();
            const other = await fetch(url + "coffee", { method: "POST" });
            const body = await other.text();
            assert.match(body, /Tea &middot; 1/);
            assert.match(body, /Coffee &middot; 1/);
          } finally {
            await page.getByRole("button", { name: "Stop server" }).click();
          }
        }
      }
    });
  }
});
