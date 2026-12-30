import { Doc } from "yjs";
import { project, main } from "../web/project.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";

async function setup(t) {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  t.after(() => assert.deepEqual(errors, []));
  const button = (name) => page.getByRole("button", { name, exact: true });
  await page.goto("http://localhost:8787");
  await page.getByLabel("Multiple files").check();
  await page.getByLabel("Starter template").selectOption("leaderboard");
  await button("Create room").click();
  await page.getByText("Connected").waitFor();
  await button("main.js").waitFor();
  return { page, button, browser };
}

test("Explorer resizes, persists locally, and resets", async (t) => {
  const { page, button } = await setup(t);
  const grip = page.getByRole("separator", { name: "Resize explorer" });
  const width = async () =>
    (await page.locator(".file-tree").boundingBox()).width;
  const start = await width();
  const pos = await grip.boundingBox();
  await page.mouse.move(pos.x + 3, pos.y + 40);
  await page.mouse.down();
  await page.mouse.move(pos.x + 90, pos.y + 40, { steps: 8 });
  await page.mouse.up();
  const after = await width();
  assert.ok(after > start + 60);
  await page.reload();
  await button("main.js").waitFor();
  assert.equal(await width(), after);
  await grip.press("ArrowLeft");
  assert.equal(await width(), after - 16);
  await grip.dblclick();
  assert.equal(await width(), start);
});
test("Drop local files and folders, review replacements and move shared subtrees", async (t) => {
  const { page, button, browser } = await setup(t);
  const temp = await mkdtemp(join(tmpdir(), "runison-"));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const dir = join(temp, "src");
  await mkdir(join(dir, "nested"), { recursive: true });
  await writeFile(
    join(dir, "nested", "hello.js"),
    'console.log("こんにちは");',
  );
  await writeFile(join(dir, ".env"), "SECRET");
  await writeFile(join(dir, "raw.bin"), new Uint8Array([0, 1, 2]));
  await writeFile(join(temp, "main.js"), "console.log(123)");
  const cdp = await page.context().newCDPSession(page);
  async function drop(target, files) {
    const pos = await target.boundingBox();
    const data = { items: [], files, dragOperationsMask: 1 };
    for (const type of ["dragEnter", "dragOver", "drop"])
      await cdp.send("Input.dispatchDragEvent", {
        type,
        x: pos.x + 20,
        y: pos.y + 10,
        data,
      });
  }
  const top = page.locator(".tree-top");
  await drop(top, [dir, join(temp, "main.js")]);
  const modal = page.getByRole("dialog", { name: "Import files" });
  await modal.waitFor();
  assert.equal(await modal.getByRole("checkbox").count(), 2);
  assert.equal(await modal.getByLabel(/main.js/).isChecked(), false);
  assert.equal(await modal.getByLabel(/hello.js/).isChecked(), true);
  await button("Import 1 file").click();
  await page.getByRole("tab", { name: "hello.js", selected: true }).waitFor();
  assert.match(await page.locator(".cm-content").innerText(), /こんにちは/);
  const guest = await browser.newPage();
  guest.setDefaultTimeout(7000);
  await guest.goto(page.url());
  const path = (path) =>
    guest.locator('.file-row button[title="' + path + '"]');
  await path("src/nested/hello.js").waitFor();
  await button("src").dragTo(button("lib"));
  await path("lib/src/nested/hello.js").waitFor();
  await button("hello.js").dragTo(top);
  await path("hello.js").waitFor();
  await page.getByRole("tab", { name: "hello.js", selected: true }).waitFor();
  await button("main.js").click();
  assert.match(await page.locator(".cm-content").innerText(), /import/);
  await drop(button("lib"), [join(temp, "main.js")]);
  await modal.getByLabel("lib/main.js").waitFor();
  await button("Import 1 file").click();
  await path("lib/main.js").waitFor();
  await drop(top, [join(temp, "main.js")]);
  await modal.getByLabel(/main.js/).check();
  await button("Import 1 file").click();
  await guest.locator(".cm-content").getByText(/123/).waitFor();
});

test("Conflicting moves and stale drop reviews leave all files intact", () => {
  const doc = new Doc();
  const files = project(doc, "javascript", () => {});
  files.configure(true, false);
  const items = files.review([
    { path: "src/a.js", content: "a" },
    { path: "other/a.js", content: "b" },
  ]);
  files.importFiles(items);
  const review = files.review([
    { path: "copy.js", content: "copy" },
    { path: "main.js", content: "new" },
  ]);
  doc.getText(main).insert(0, "collaborator");
  const before = files.sources();
  assert.throws(() => files.importFiles(review), /changed/);
  assert.throws(
    () => files.move("src/a.js", "other/", files.files()),
    /already in use/,
  );
  assert.throws(
    () => files.move("src/", "src/nested/", files.files()),
    /itself/,
  );
  assert.throws(
    () => files.move("main.js", "src/", files.files()),
    /entry file/,
  );
  assert.deepEqual(files.sources(), before);
  doc.destroy();
});
