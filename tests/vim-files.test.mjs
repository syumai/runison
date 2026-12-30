import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";

async function setup(t) {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  t.after(() => assert.deepEqual(errors, []));
  page.setDefaultTimeout(6000);
  await page.addInitScript(
    () =>
      (localStorage["jsplayground-options"] = JSON.stringify({
        vimMode: true,
      })),
  );
  await page.goto("http://localhost:8787");
  const button = (name) => page.getByRole("button", { name, exact: true });
  await page.getByLabel("Multiple files").check();
  await button("Create room").click();
  await page.getByText("Connected").waitFor();
  const editor = page.locator(".cm-content");
  const active = async (name) => {
    await page
      .getByRole("tab", { name, selected: true, exact: true })
      .waitFor();
    await page.locator(".cm-vimMode").waitFor();
  };
  await active("main.js");
  await editor.focus();
  const keys = page.keyboard;
  async function ex(command) {
    await keys.press(":");
    await page
      .locator(".cm-vim-panel input, .cm-dialog input")
      .first()
      .waitFor();
    await keys.type(command);
    await keys.press("Enter");
  }
  return { page, editor, keys, button, active, ex };
}
test("Vim cycles open tabs, respects counts and only closes local tabs", async (t) => {
  const { page, keys, button, active, ex, editor } = await setup(t);
  for (const name of ["b.js", "a.js"]) {
    await button("New file").click();
    await page.getByLabel("File path").fill(name);
    await button("Create file").click();
    await active(name);
  }
  for (const [command, name] of [
    ["gt", "main.js"],
    ["gT", "a.js"],
    ["2gt", "b.js"],
    ["2gT", "a.js"],
    ["1gt", "main.js"],
  ]) {
    await keys.type(command);
    await active(name);
  }
  await keys.type("igtgT");
  await keys.press("Escape");
  assert.match(await editor.innerText(), /^gtgT/);
  await ex("tabn");
  await active("b.js");
  await ex("tablast");
  await active("a.js");
  await ex("tabp");
  await active("b.js");
  await ex("q");
  await page.getByRole("tab", { name: "b.js" }).waitFor({ state: "hidden" });
  await button("b.js").waitFor();
  await active("a.js");
  await keys.type("gt");
  await active("main.js");
  await ex("e b.js");
  await active("b.js");
});

test("Vim writes a shared copy without switching tabs and protects existing files", async (t) => {
  const { page, editor, keys, active, ex } = await setup(t);
  const status = (message) =>
    page.getByText(message, { exact: true }).waitFor();
  const guest = await page.context().browser().newPage();
  guest.setDefaultTimeout(6000);
  await guest.goto(page.url());
  await guest.getByText("Connected").waitFor();
  await editor.focus();
  const original = await editor.innerText();
  await ex("w");
  await status('"main.js" written');
  await ex("w ../bad.js");
  await status("Enter a relative path, such as lib/helpers.js.");
  await ex("w lib/copy.js");
  await status('"lib/copy.js" written');
  await active("main.js");
  await guest.getByRole("button", { name: "copy.js", exact: true }).click();
  await guest.getByRole("tab", { name: "copy.js", selected: true }).waitFor();
  assert.equal(await guest.locator(".cm-content").innerText(), original);
  await guest.close();
  await editor.focus();
  await ex("e lib/copy.js");
  await active("copy.js");
  assert.equal(await editor.innerText(), original);
  await keys.type("i//copy");
  await keys.press("Escape");
  await ex("w main.js");
  await status("File exists. Use :w! to overwrite.");
  await ex("wq");
  await active("main.js");
  assert.equal(await editor.innerText(), original);
  await page.reload();
  await page.getByText("Connected").waitFor();
  await active("main.js");
  await editor.focus();
  await ex("e lib/copy.js");
  await active("copy.js");
  assert.match(await editor.innerText(), /^\/\/copy/);
  await ex("w! main.js");
  await status('"main.js" written');
  await keys.type("gt");
  await active("main.js");
  assert.match(await editor.innerText(), /^\/\/copy/);
});
