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
  assert.equal(await guest.locator(".status .runtime").innerText(), await runtime.innerText());
  assert.equal(await guest.locator(".username").textContent(), "Alex");
  assert.equal(await guest.locator(".width").textContent(), "Spaces: 4");
  assert.equal(await host.locator(".width").textContent(), "Spaces: 2");
  await guest.locator(".cm-content").click();
  await guest.keyboard.press("ControlOrMeta+a");
  await guest.keyboard.insertText("print(13*17)");
  await host.locator(".cm-content").getByText("13", { exact: true }).waitFor();
  const name = host.locator(".cm-ySelectionInfo");
  assert.equal(await name.textContent(), "Alex");
  assert.equal(
    // CodeMirror may replace the cursor layer between locator resolution and evaluation.
    await host.evaluate(() => getComputedStyle(document.querySelector(".cm-ySelectionInfo")).fontFamily),
    await host.locator(".cm-scroller").evaluate((el) => getComputedStyle(el).fontFamily),
  );
  await name.evaluate((el) => el.getAnimations().forEach((anim) => anim.finish()));
  await guest.keyboard.insertText(" ");
  await host.waitForFunction(
    () => getComputedStyle(document.querySelector(".cm-ySelectionInfo")).opacity === "1",
  );
  await guest.keyboard.press("Backspace");
  await host.waitForFunction(
    () => document.querySelector(".cm-line")?.textContent === "print(13*17)",
  );
  assert.equal(await host.locator("pre").isVisible(), false);
  await host.keyboard.press("Shift+Enter");
  await host.locator("pre").getByText("221", { exact: true }).waitFor();
  assert.doesNotMatch(await host.locator(".outputbar").innerText(), /\d+\s*ms\b/i);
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
  assert.equal(await host.evaluate(() => localStorage.getItem("runisonRecent")), null);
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
  await page.keyboard.insertText("function greet() {\n  return 'hello';\n}\ngreet();");
  await page.locator('.cm-foldGutter [title="Fold line"]:visible').first().click();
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

test("Vim undo and redo share local Yjs history without rolling back a collaborator", async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  const guest = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(8000);
  guest.setDefaultTimeout(8000);
  const keys = page.keyboard;
  const editor = page.locator(".cm-content");
  const first = editor.locator(".cm-line").first();
  const toggle = async (enabled) => {
    await page.getByRole("button", { name: "Personal settings" }).click();
    await page.getByLabel("Vim mode").setChecked(enabled);
    await page.getByText("Save settings").click();
    await page.locator(".cm-vimMode").waitFor({ state: enabled ? "visible" : "hidden" });
    await editor.focus();
  };
  await page.goto("http://localhost:8787/");
  await page.getByText("Create room").click();
  await page.getByText("Connected").waitFor();
  await toggle(true);
  const mode = page.locator(".status .vim-mode");
  assert.equal(await mode.innerText(), "Vim · Normal");
  for (const [key, expected] of [
    ["i", "Vim · Insert"],
    ["R", "Vim · Replace"],
    ["v", "Vim · Visual"],
    ["V", "Vim · Visual Line"],
    ["Control+v", "Vim · Visual Block"],
    [":", "Vim · Command"],
    ["/", "Vim · Search"],
  ]) {
    await keys.press(key);
    assert.equal(await mode.innerText(), expected);
    await keys.press("Escape");
    assert.equal(await mode.innerText(), "Vim · Normal");
  }
  const original = await first.textContent();
  await keys.type("gg0iU");
  // Pause beyond the default 500 ms Yjs capture interval.
  await page.waitForTimeout(600);
  await keys.type("uu");
  await keys.press("Escape");
  assert.equal(await first.textContent(), "Uuu" + original);
  await keys.type("u");
  assert.equal(await first.textContent(), original);
  await keys.press("Control+r");
  assert.equal(await first.textContent(), "Uuu" + original);
  await keys.type("0vllu");
  assert.equal(await first.textContent(), "uuu" + original);
  await keys.type("u");
  assert.equal(await first.textContent(), "Uuu" + original);
  await keys.type("0xx");
  assert.equal(await first.textContent(), "u" + original);
  await keys.type("2u");
  assert.equal(await first.textContent(), "Uuu" + original);
  await keys.type(":undo");
  await keys.press("Enter");
  assert.equal(await first.textContent(), original);
  await keys.type(":redo");
  await keys.press("Enter");
  assert.equal(await first.textContent(), "Uuu" + original);
  await toggle(false);
  assert.equal(await mode.count(), 0);
  await keys.press("ControlOrMeta+z");
  assert.equal(await first.textContent(), original);
  await toggle(true);
  await keys.type("gg0cwlet");
  await keys.press("Escape");
  assert.equal(await first.textContent(), original.replace("const", "let"));
  await guest.goto(page.url());
  const syncedWord = (word) =>
    guest.locator(".cm-content").getByText(word, { exact: true }).waitFor();
  await guest.getByText("Connected").waitFor();
  await syncedWord("let");
  await guest.locator(".cm-line").nth(1).click();
  await guest.keyboard.press("End");
  await guest.keyboard.insertText("// remote edit");
  const remote = page
    .locator(".cm-content")
    .getByText(/remote edit/)
    .last();
  await remote.waitFor();
  await editor.focus();
  await keys.type("u");
  assert.equal(await first.textContent(), original);
  assert.ok(await remote.isVisible());
  await syncedWord("const");
  await keys.press("Control+r");
  await syncedWord("let");
  assert.ok(await remote.isVisible());
  assert.deepEqual(errors, []);
});

test("moving a peer cursor or selecting lines keeps every glyph in place", async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const host = await browser.newPage();
  const peer = await browser.newPage();
  host.setDefaultTimeout(7000);
  peer.setDefaultTimeout(7000);
  await host.goto("http://localhost:8787/");
  await host.getByText("Create room").click();
  await host.getByText("Connected").waitFor();
  await host.evaluate(() => document.fonts.ready);
  const positions = () =>
    host.locator(".cm-content").evaluate((root) => {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      const result = [];
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        for (let i = 0; i < node.length; i++) {
          range.setStart(node, i);
          range.setEnd(node, i + 1);
          const { x, y } = range.getBoundingClientRect();
          result.push([x, y]);
        }
      }
      return result;
    });
  const before = await positions();
  assert.ok(before.length > 0);
  await peer.goto(host.url());
  await peer.getByText("Connected").waitFor();
  await peer.locator(".cm-content").focus();
  const caret = host.locator(".cm-ySelectionCaret");
  await caret.waitFor();
  const start = (await caret.boundingBox()).x;
  await peer.keyboard.press("ArrowRight");
  await host.waitForFunction(
    (x) => document.querySelector(".cm-ySelectionCaret").getBoundingClientRect().x > x,
    start,
  );
  assert.deepEqual(await positions(), before);
  await peer.keyboard.press("ControlOrMeta+a");
  await host.locator(".cm-ySelection").first().waitFor();
  assert.deepEqual(await positions(), before);
});

test("idle peers keep one connection and resume editing after hibernation", async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const host = await browser.newPage();
  const errors = [];
  host.on("pageerror", (error) => errors.push(error.message));
  let connections = 0;
  let pongs = 0;
  host.on("websocket", (socket) => {
    if (!socket.url().includes("/yjs/")) return;
    connections++;
    socket.on("framereceived", ({ payload }) => {
      if (payload === "pong") pongs++;
    });
  });
  await host.goto("http://localhost:8787/");
  await host.getByText("Create room").click();
  await host.getByText("Connected").waitFor();
  const peer = await browser.newPage();
  await peer.goto(host.url());
  const people = host.locator(".people");
  await people.getByText("2").waitFor();
  // Cross both the server sleep threshold and y-websocket's 30s timeout.
  await host.waitForTimeout(36000);
  assert.equal(connections, 1);
  assert.ok(pongs >= 2);
  assert.deepEqual(errors, []);
  await people.getByText("2").waitFor();
  await peer.locator(".cm-content").click();
  await peer.keyboard.insertText("afterIdle");
  await host.locator(".cm-line").filter({ hasText: "afterIdle" }).first().waitFor();
  await peer.close();
  await people.getByText("1").waitFor();
});
