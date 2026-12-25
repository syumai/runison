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
  await host.getByText("Share room").click();
  await host.getByText("Copied").waitFor();
  const link = await host.evaluate(() => navigator.clipboard.readText());
  assert.equal(link, host.url());

  await guest.goto(url);
  await guest.getByText("Join room").click();
  await guest.getByLabel("Room link or ID").fill(link);
  await guest.locator("form button").click();
  await guest.getByText("Connected").waitFor();
  await host.locator(".people").getByText("2").waitFor();
  await guest.locator(".cm-content").click();
  await guest.keyboard.press("ControlOrMeta+a");
  await guest.keyboard.insertText("print(13*17)");
  // Remote cursor widgets also add text inside the CodeMirror document.
  await host.locator(".cm-content").getByText("13", { exact: true }).waitFor();
  await host.keyboard.press("Shift+Enter");
  await host.locator("pre").getByText("221", { exact: true }).waitFor();
  await host.getByText("Copy run").click();
  await host.locator(".outputbar").getByText("Copied").waitFor();
  assert.match(
    await host.evaluate(() => navigator.clipboard.readText()),
    /print\(13\*17\)[\s\S]+221$/,
  );
  await guest.close();
  await host.reload();
  await host.getByText("Connected").waitFor();
  assert.equal(await host.locator(".cm-content").innerText(), "print(13*17)");
  await host.getByRole("link", { name: "Runison" }).click();
  assert.equal(
    await host.locator(".recent a").getAttribute("href"),
    new URL(link).pathname,
  );
});
