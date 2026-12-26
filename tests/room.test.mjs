import { chromium } from "playwright";
import { test } from "node:test";
import assert from "node:assert/strict";

test("a guest joins by link, edits code, and the host runs and reloads it", async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const host = await browser.newPage({
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const guest = await browser.newPage({
    viewport: { width: 390, height: 844 },
  });
  host.setDefaultTimeout(7000);
  guest.setDefaultTimeout(7000);
  const url = "http://localhost:8787/";
  await host.goto(url);
  await host.getByText("Python", { exact: true }).click();
  await host.getByText("Create room").click();
  await host.getByText("Connected").waitFor();
  const runtime = host.locator(".room-language .runtime");
  await runtime.waitFor();
  assert.match(await runtime.innerText(), /^CPython 3[.]/);
  await host.getByText("Share room").click();
  await host.getByText("Copied").waitFor();
  const link = await host.evaluate(() => navigator.clipboard.readText());
  assert.equal(link, host.url());

  await guest.goto(url);
  await guest.getByRole("button", { name: "Personal settings" }).click();
  await guest.getByLabel("Display name").fill("Alex");
  await guest.getByLabel("Tab width").selectOption("4");
  await guest.getByText("Save settings").click();
  await guest.getByText("Join room").click();
  await guest.getByLabel("Room link or ID").fill(link);
  await guest.locator("main form button").click();
  await guest.getByText("Connected").waitFor();
  await host.locator(".people").getByText("2").waitFor();
  assert.equal(
    await guest.locator(".status .runtime").innerText(),
    await runtime.innerText(),
  );
  assert.equal(await guest.locator(".username").textContent(), "Alex");
  assert.equal(await guest.locator(".width").textContent(), "Spaces: 4");
  assert.equal(await host.locator(".width").textContent(), "Spaces: 2");
  await guest.locator(".cm-content").click();
  await guest.keyboard.press("ControlOrMeta+a");
  await guest.keyboard.insertText("print(13*17)");
  // Remote cursor widgets also add text inside the CodeMirror document.
  await host.locator(".cm-content").getByText("13", { exact: true }).waitFor();
  const name = host.locator(".cm-ySelectionInfo");
  assert.equal(await name.textContent(), "Alex");
  assert.equal(
    await name.evaluate((el) => getComputedStyle(el).fontFamily),
    await host
      .locator(".cm-scroller")
      .evaluate((el) => getComputedStyle(el).fontFamily),
  );
  await name.evaluate((el) =>
    el.getAnimations().forEach((anim) => anim.finish()),
  );
  await guest.keyboard.insertText(" ");
  await host.waitForFunction(
    () =>
      getComputedStyle(document.querySelector(".cm-ySelectionInfo")).opacity ===
      "1",
  );
  await guest.keyboard.press("Backspace");
  await host.waitForFunction(() =>
    document
      .querySelector(".cm-line")
      ?.textContent?.startsWith("print(13*17)\u2060"),
  );
  assert.equal(await host.locator("pre").isVisible(), false);
  await host.keyboard.press("Shift+Enter");
  await host.locator("pre").getByText("221", { exact: true }).waitFor();
  assert.doesNotMatch(
    await host.locator(".outputbar").innerText(),
    /\d+\s*ms\b/i,
  );
  await host.getByText("Copy run").click();
  await host.locator(".outputbar").getByText("Copied").waitFor();
  assert.match(
    await host.evaluate(() => navigator.clipboard.readText()),
    /print\(13\*17\)[\s\S]+221$/,
  );
  await host.getByRole("button", { name: "Output", exact: true }).click();
  assert.equal(await host.locator("pre").isVisible(), false);
  await guest.close();
  await host.reload();
  await host.getByText("Connected").waitFor();
  assert.equal(await host.locator(".cm-content").innerText(), "print(13*17)");
  await host.getByRole("link", { name: "Runison" }).click();
  await host.getByText("Create room").waitFor();
  assert.equal(await host.getByText("Recent rooms").count(), 0);
  assert.equal(
    await host.evaluate(() => localStorage.getItem("runisonRecent")),
    null,
  );
});

test("personal preferences survive a new session with only local storage", async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  const url = "http://localhost:8787/";
  await page.goto(url);
  await page.getByRole("button", { name: "Personal settings" }).click();
  await page.getByLabel("Display name").fill("Rin");
  await page.getByLabel("Tab width").selectOption("8");
  await page.getByLabel("Vim mode").check();
  await page.getByText("Save settings").click();
  await page.getByLabel("Toggle theme").click();
  const { origins } = await page.context().storageState();
  await page.close();
  const reopened = await browser.newPage({
    storageState: { cookies: [], origins },
  });
  await reopened.goto(url);
  await reopened.getByRole("button", { name: "Personal settings" }).click();
  assert.equal(await reopened.getByLabel("Display name").inputValue(), "Rin");
  assert.equal(await reopened.getByLabel("Tab width").inputValue(), "8");
  assert.equal(await reopened.getByLabel("Vim mode").isChecked(), true);
  assert.equal(await reopened.locator(".app.dark").count(), 1);
});

test("editor controls fold code, search it and retain layout preferences", async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(7000);
  await page.goto("http://localhost:8787/");
  await page.getByText("Create room").click();
  await page.getByText("Connected").waitFor();
  await page.locator(".cm-content").click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.insertText(
    "function greet() {\n  return 'hello';\n}\ngreet();",
  );
  await page
    .locator('.cm-foldGutter [title="Fold line"]:visible')
    .first()
    .click();
  await page.locator(".cm-foldPlaceholder").click();
  const toggle = page.getByLabel("Find and replace");
  await toggle.click();
  assert.equal(await toggle.getAttribute("aria-expanded"), "true");
  await toggle.click();
  assert.equal(await page.locator(".cm-search").count(), 0);
  await page.keyboard.press("ControlOrMeta+f");
  assert.equal(await toggle.getAttribute("aria-expanded"), "true");
  await page.locator('input[name="search"]').fill("greet");
  await page.keyboard.press("Enter");
  await page.locator(".cm-searchMatch").first().waitFor();
  await page.keyboard.press("Escape");
  assert.equal(await toggle.getAttribute("aria-expanded"), "false");
  const minimap = page.locator(".cm-minimap-gutter");
  assert.equal(await minimap.count(), 0);
  await page.getByLabel("Minimap").click();
  await minimap.waitFor();
  await page.getByLabel("Word wrap").click();
  await page.reload();
  await page.getByText("Connected").waitFor();
  await page.locator(".cm-lineWrapping").waitFor();
  await minimap.waitFor();
  await page.getByLabel("Minimap").click();
  await minimap.waitFor({ state: "hidden" });
});
