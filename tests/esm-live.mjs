// Run explicitly with node --test tests/esm-live.mjs to contact esm.sh.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";

test("Real esm.sh modules run in the isolated Preview", async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  for (const language of ["JavaScript", "TypeScript"])
    for (const multi of [false, true])
      for (const template of ["react", "hono", "react-server"]) {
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
                const url = await page
                  .locator(".server-bar a")
                  .getAttribute("href");
                if (template === "react-server") {
                  await frame.getByText("Book 1", { exact: true }).click();
                  await frame.getByText(/11 seats available/).waitFor();
                  assert.match(await (await fetch(url)).text(), /Release 1/);
                  await frame.getByText("Refresh").click();
                  await frame.getByText("Release 1", { exact: true }).click();
                  await frame.getByText(/12 seats available/).waitFor();
                } else {
                  await frame
                    .getByPlaceholder("Suggest an idea")
                    .fill("More examples");
                  await frame.getByText("Add idea").click();
                  await frame.getByText("More examples").waitFor();
                  await frame.getByText("▲ 0").click();
                  await frame.getByText("▲ 1").waitFor();
                  assert.deepEqual(
                    await (await fetch(new URL("api/ideas/3", url))).json(),
                    { id: 3, title: "More examples", votes: 1 },
                  );
                  assert.equal(
                    (await fetch(new URL("api/ideas/99", url))).status,
                    404,
                  );
                  await frame.getByText("View JSON").click();
                  await frame
                    .getByText(/"More examples","votes":1/)
                    .first()
                    .waitFor();
                }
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
