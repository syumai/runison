import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";

for (const language of [
  "TypeScript",
  "JavaScript",
  "Ruby",
  "PHP",
  "Python",
  "Perl",
]) {
  test(
    language + " Serve template shares a counter between preview and visitors",
    async (t) => {
      const browser = await chromium.launch();
      t.after(() => browser.close());
      const page = await browser.newPage();
      page.setDefaultTimeout(9000);
      const button = (name) => page.getByRole("button", { name, exact: true });
      await page.goto("http://localhost:8787");
      await page.getByText(language, { exact: true }).click();
      await button("Create room").click();
      await page.getByText("Connected").waitFor();
      await button("Run mode").click();
      await button("HTTP server").click();
      await button("Use template").click();
      await page
        .locator(".cm-content")
        .getByText(/Shared counter/)
        .first()
        .waitFor();
      await page.locator(".actions .primary").click();
      const link = page.locator(".server-bar a");
      await link.waitFor();
      const url = await link.getAttribute("href");
      const frame = page.frameLocator("#preview");
      await frame.getByText("0", { exact: true }).waitFor();
      await frame.getByRole("button", { name: "+1" }).click();
      await frame.getByText("1", { exact: true }).waitFor();
      assert.match(
        await (await fetch(url, { method: "POST" })).text(),
        /<strong>2<\/strong>/,
      );
      await frame.getByText("Refresh total").click();
      await frame.getByText("2", { exact: true }).waitFor();
      if (language === "TypeScript") {
        await button("Dock below").waitFor();
        const box = () => page.locator(".output").boundingBox();
        const size = await box();
        await button("Output").click();
        assert.deepEqual(await box(), size);
        await button("Maximize output").click();
        await page.locator(".ts-problems").click();
        assert.equal(await page.locator(".editor").isVisible(), false);
        await button("Restore problems").click();
        assert.deepEqual(await box(), size);
        await button("Preview").click();
        await frame.getByText("2", { exact: true }).waitFor();
        await page.setViewportSize({ width: 375, height: 720 });
        for (const name of ["Output", "Problems 0", "Preview"]) {
          await button(name).click();
          assert.equal(
            await page.locator(".panel").getAttribute("data-layout"),
            "right",
          );
          assert.ok(
            await page
              .locator(".outputbar")
              .evaluate((el) => el.scrollWidth <= el.clientWidth),
          );
        }
      }
      await button("Stop server").click();
      await link.waitFor({ state: "hidden" });
    },
  );
}

test("Template replacement checks remote edits, changes only the entry and supports undo", async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const host = await browser.newPage();
  const guest = await browser.newPage();
  for (const p of [host, guest]) p.setDefaultTimeout(10000);
  const button = (name) => host.getByRole("button", { name, exact: true });
  const text = (page, value) =>
    page.locator(".cm-content").getByText(value, { exact: true }).first();
  await host.goto("http://localhost:8787");
  await host.getByLabel("Multiple files").check();
  await button("Create room").click();
  await host.getByText("Connected").waitFor();
  await guest.goto(host.url());
  await guest.getByText("Connected").waitFor();
  const switchMode = async () => {
    await button("Run mode").click();
    await button("HTTP server").click();
  };
  await switchMode();
  await host.keyboard.press("Escape");
  await host.locator(".actions .primary").filter({ hasText: "Run" }).waitFor();
  await button("New file").click();
  await host.getByLabel("File path").fill("extra.js");
  await button("Create file").click();
  await host.getByRole("tab", { name: "extra.js", selected: true }).waitFor();
  await host.locator(".cm-content").click();
  await host.keyboard.insertText("// helper");
  await switchMode();
  await guest.locator(".cm-content").click();
  await guest.keyboard.press("ControlOrMeta+a");
  await guest.keyboard.insertText("// remote");
  await text(guest, "// remote").waitFor();
  await host.getByRole("dialog").getByText("main.js").waitFor();
  await button("Use template").click();
  await host.getByText(/The code changed/).waitFor();
  await button("Use template").click();
  await host.getByRole("tab", { name: "main.js", selected: true }).waitFor();
  await guest
    .locator(".cm-content")
    .getByText(/Shared counter/)
    .waitFor();
  await host.locator(".cm-content").click();
  await host.keyboard.press("ControlOrMeta+z");
  await text(guest, "// remote").waitFor();
  await host.getByRole("tab", { name: "extra.js" }).click();
  await text(host, "// helper").waitFor();
});
