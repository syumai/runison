import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = "http://localhost:8787";
const start = (ttlSeconds) =>
  fetch(base + "/api/servers", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      ttlSeconds,
      code: 'globalThis.__serve=()=>({status:200,body:"ok",headers:{}});void 0;',
    }),
  });
test("HTTP leases have a hard deadline, even with traffic", async () => {
  assert.equal((await start(301)).status, 400);
  const r = await start(3);
  assert.equal(r.status, 201);
  const server = await r.json();
  assert.equal(await (await fetch(server.url)).text(), "ok");
  assert.equal(
    (await fetch(base + "/api/servers/" + server.id, { method: "DELETE" }))
      .status,
    404,
  );
  await new Promise((r) =>
    setTimeout(r, Math.max(0, server.expiresAt - Date.now() + 250)),
  );
  assert.equal((await fetch(server.url)).status, 410);
});
test("HTTP mode shares one stateful context, supports Node listen and replaces old URLs", async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const p = await browser.newPage({
    permissions: ["clipboard-read", "clipboard-write"],
  });
  p.setDefaultTimeout(15000);
  const btn = (name) => p.getByRole("button", { name, exact: true });
  const edit = async (code) => {
    await p.locator(".cm-content").click();
    await p.keyboard.press("ControlOrMeta+a");
    await p.keyboard.insertText(code);
  };
  await p.goto(base);
  await p.getByText("TypeScript", { exact: true }).click();
  await p.getByLabel("Multiple files").check();
  await btn("Create room").click();
  await p.getByText("Connected").waitFor();
  await btn("Run mode").click();
  await btn("HTTP server").click();
  await btn("Keep my code").click();
  await btn("New file").click();
  await p.getByLabel("File path").fill("lib/value.ts");
  await btn("Create file").click();
  await p.getByRole("tab", { name: "value.ts", selected: true }).waitFor();
  await edit("export let start = 0;");
  await p.getByRole("tab", { name: "main.ts" }).click();
  await edit(
    'import {start} from "./lib/value";let count=start;export default {async fetch(req:Request){return Response.json({count:++count,path:new URL(req.url).pathname,body:await req.text()})}}',
  );
  await p.locator(".actions .primary").click();
  const preview = p.frameLocator("#preview");
  await preview.getByText(/"count":1/).waitFor();
  await btn("Copy server URL").click();
  const url = await p.evaluate(() => navigator.clipboard.readText());
  assert.equal(url, await p.locator(".server-bar a").getAttribute("href"));
  const result = await fetch(url + "hello", {
    method: "POST",
    body: "hello 世界",
  });
  assert.match(result.headers.get("content-type"), /application\/json/);
  assert.deepEqual(await result.json(), {
    count: 2,
    path: "/hello",
    body: "hello 世界",
  });
  await edit(
    'import {createServer} from "node:http";let count=0;createServer((req,res)=>res.end("node "+ ++count+" "+req.url)).listen(process.env.PORT);',
  );
  await p.locator(".actions .primary").click();
  await preview.getByText("node 1 /").waitFor();
  const second = await p.locator(".server-bar a").getAttribute("href");
  assert.notEqual(second, url);
  assert.equal((await fetch(url)).status, 410);
  assert.equal(await (await fetch(second + "test")).text(), "node 2 /test");
  await btn("Stop server").click();
  await p.locator(".server-bar").waitFor({ state: "hidden" });
  assert.equal((await fetch(second)).status, 410);
});

test("Only JS and TS servers accept programs up to 256 KiB", async () => {
  const create = (language, bytes) =>
    fetch(base + "/api/servers", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        language,
        ttlSeconds: 5,
        code: 'globalThis.__serve=()=>({status:200,body:"ok",headers:{}});void 0;'.padEnd(
          bytes,
        ),
      }),
    });
  const result = await create("javascript", 256 * 1024);
  assert.equal(result.status, 201);
  assert.equal(await (await fetch((await result.json()).url)).text(), "ok");
  for (const language of ["typescript", "javascript", "ruby"]) {
    const limit = language === "ruby" ? 64 : 256;
    const rejected = await create(language, limit * 1024 + 1);
    assert.equal(rejected.status, 400);
    assert.match(await rejected.text(), new RegExp(limit + " KiB"));
  }
});
