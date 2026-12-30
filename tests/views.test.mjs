import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { pack } from "../web/pack.ts";
import { languageStarters } from "../shared/language-starters.ts";

const base = "http://localhost:8787";
for (const [id, entry] of [
  ["erb", "main.rb"],
  ["string-template", "main.py"],
  ["php-view", "main.php"],
  ["perl-format", "main.pl"],
]) {
  test(
    id + " renders an escaped list from inline and separate views",
    async () => {
      const starter = languageStarters[id];
      const language = starter.language;
      for (const multi of [false, true]) {
        const view = starter.project(language, multi);
        const code = multi
          ? await pack(language, entry, { [entry]: view.entry, ...view.files })
          : view.entry;
        const result = await (
          await fetch(base + "/api/run", {
            method: "POST",
            body: JSON.stringify({ language, code }),
          })
        ).json();
        assert.equal(result.error, undefined);
        assert.match(
          result.stdout.join("\n"),
          /<li>Pride &amp; Prejudice<\/li>/,
        );
      }
    },
  );
}
test("Ruby loads an editable ERB view and retains visits across requests", async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(15000);
  await page.goto(base);
  await page.getByText("Ruby", { exact: true }).click();
  await page.getByLabel("Multiple files").check();
  await page.getByLabel("Starter template").selectOption("erb-server");
  await page.getByText("Create room").click();
  await page.getByText("Connected").waitFor();
  await page
    .getByRole("button", { name: "list.html.erb", exact: true })
    .click();
  await page
    .getByRole("tab", { name: "list.html.erb", selected: true })
    .waitFor();
  await page.locator(".cm-content").click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.insertText(
    '<h1><%= books.last %></h1><p>Visits: <%= visits %></p><a href="./">Refresh</a>',
  );
  await page.locator(".actions .primary").click();
  await page.locator("pre.failed,#preview").first().waitFor();
  assert.equal(
    await page.locator("pre.failed").count(),
    0,
    (await page.locator("pre.failed").allTextContents()).join(""),
  );
  try {
    const frame = page.frameLocator("#preview");
    await frame.getByText("Little Women").waitFor();
    await frame.getByText("Visits: 1").waitFor();
    await frame.getByText("Refresh").click();
    await frame.getByText("Visits: 2").waitFor();
  } finally {
    await page.getByRole("button", { name: "Stop server" }).click();
  }
});
