// Run explicitly with node --test tests/esm-live.mjs to contact esm.sh.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";

test("Real esm.sh modules run in the isolated Preview", async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  for (const language of ["JavaScript", "TypeScript"])
    for (const multi of [false, true])
      for (const template of ["react", "hono"]) {
        await t.test(
          [language, multi ? "multiple" : "single", template].join(" "),
          async (t) => {
            const page = await browser.newPage();
            t.after(() => page.close());
            page.setDefaultTimeout(30000);
            const imports = [];
            page.on("request", (r) => {
              if (r.url().startsWith("https://esm.sh/")) imports.push(r.url());
            });
            await page.goto("http://localhost:8787");
            await page.getByText(language, { exact: true }).click();
            if (multi) await page.getByLabel("Multiple files").check();
            await page.getByLabel("Starter template").selectOption(template);
            await page.getByText("Create room").click();
            await page.getByText("Connected").waitFor();
            assert.deepEqual(imports, []);
            await page.locator(".actions .primary").click();
            await page.locator("pre.failed,#preview").first().waitFor();
            assert.equal(
              await page.locator("pre.failed").count(),
              0,
              (await page.locator("pre.failed").allTextContents()).join(""),
            );
            const frame = page.frameLocator("#preview");
            if (template === "react") {
              await frame.getByText("Count 0").click();
              await frame.getByText("Count 1").waitFor();
            } else {
              try {
                await frame.getByText("Visits: 1").waitFor();
                await frame.getByText("View JSON").click();
                await frame
                  .getByText(/"visits":1/)
                  .first()
                  .waitFor();
              } finally {
                await page.getByRole("button", { name: "Stop server" }).click();
              }
            }
            assert.ok(imports.length);
            if (language === "TypeScript") {
              await page.getByText("Loading TS…").waitFor({ state: "hidden" });
              assert.equal(
                await page.locator(".problem-count").innerText(),
                "0",
                (await page.locator("#problems").allTextContents()).join(""),
              );
            }
          },
        );
      }
});

test("A bare Day.js import formats HTML in the script sandbox", async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto("http://localhost:8787");
  await page.getByText("Create room").click();
  await page.getByText("Connected").waitFor();
  await page.locator(".cm-content").click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.insertText(`import dayjs from "dayjs@1.11.13";
 console.log("<p>"+dayjs("2025-01-02").format("YYYY/MM/DD")+"</p>");`);
  await page.locator(".actions .primary").click();
  await page.frameLocator("#preview").getByText("2025/01/02").waitFor();
});

test("Mustache renders inline and external templates", async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  for (const language of ["JavaScript", "TypeScript"]) {
    for (const multi of [false, true]) {
      const page = await browser.newPage();
      await page.goto("http://localhost:8787");
      await page.getByText(language, { exact: true }).click();
      if (multi) await page.getByLabel("Multiple files").check();
      await page.getByLabel("Starter template").selectOption("mustache");
      await page.getByText("Create room").click();
      await page.getByText("Connected").waitFor();
      await page.locator(".actions .primary").click();
      await page.locator("pre.failed,#preview").first().waitFor();
      assert.equal(
        await page.locator("pre.failed").count(),
        0,
        (await page.locator("pre.failed").allTextContents()).join(""),
      );
      await page
        .frameLocator("#preview")
        .getByText("Pride & Prejudice")
        .waitFor();
      if (language === "TypeScript")
        assert.equal(
          await page.locator(".problem-count").innerText(),
          "0",
          (await page.locator("#problems").allTextContents()).join(""),
        );
      await page.close();
    }
  }
});
