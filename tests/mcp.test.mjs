import { test } from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { chromium } from "playwright";

const url = new URL("http://localhost:8787/mcp");

async function connect(t) {
  const client = new Client({ name: "runison-test", version: "1" });
  t.after(() => client.close());
  await client.connect(new StreamableHTTPClientTransport(url));
  assert.equal(client.getServerVersion().name, "runison-mcp");
  const tools = await client.listTools();
  assert.equal(tools.tools.length, 7);
  return async (name, args, error) => {
    const response = await client.callTool({ name, arguments: args });
    const text = response.content[0].text;
    if (error) {
      assert.ok(response.isError);
      assert.match(text, error);
      return;
    }
    assert.ok(!response.isError, text);
    return JSON.parse(text);
  };
}

const target = ({ roomId, revision }) => ({ roomId, revision });
async function stop(call, { serverId, stopToken, url }) {
  await call("stop_preview", { serverId, stopToken: "wrong" }, /404/);
  await call("stop_preview", { serverId, stopToken });
  assert.equal((await fetch(url)).status, 410);
}

test("Remote MCP publishes reviewed changes live and rejects stale or partial writes", async (t) => {
  const call = await connect(t);
  const room = await call("create_room", {
    language: "typescript",
    multi: true,
  });
  const { roomId } = room;
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  assert.equal(new URL(room.roomUrl).origin, url.origin);
  await page.goto(room.roomUrl);
  await page.getByText("Connected").waitFor();
  const main = {
    path: room.entry,
    content: 'import { value } from "./lib/math";\nconsole.log(value);',
  };
  await call(
    "write_files",
    { ...target(room), files: [main, { path: "../bad", content: "bad" }] },
    /relative path/,
  );
  assert.deepEqual(await call("read_room", { roomId }), room);
  const next = await call("write_files", {
    ...target(room),
    files: [
      main,
      { path: "lib/math.ts", content: "export const value: number = 42;" },
    ],
  });
  await page
    .locator(".cm-content")
    .getByText("value", { exact: true })
    .first()
    .waitFor();
  await call("write_files", { ...target(room), files: [main] }, /Room changed/);
  await call("deploy_preview", target(room), /Room changed/);
  assert.deepEqual(await call("read_room", { roomId }), next);
  assert.match(JSON.stringify(await call("run_script", target(next))), /42/);
  await page.locator(".cm-content").click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.insertText("// collaborator");
  const until = Date.now() + 8000;
  while (
    (await call("read_room", { roomId })).files[room.entry] !==
    "// collaborator"
  ) {
    assert.ok(Date.now() < until, "Editor update did not reach MCP");
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  await call("write_files", { ...target(next), files: [main] }, /Room changed/);
});
test("Remote MCP serves a stateful app and an isolated HTML snapshot", async (t) => {
  const call = await connect(t);
  const templates = await call("list_templates", {
    language: "typescript",
    multi: true,
  });
  assert.ok(templates.some((item) => item.id === "react-server"));
  const room = await call("create_room", {
    language: "javascript",
    template: "counter",
  });
  const server = await call("deploy_preview", {
    ...target(room),
    ttlSeconds: 60,
  });
  assert.match(await (await fetch(server.url)).text(), /Shared counter/i);
  await stop(call, server);
  const next = await call("write_files", {
    ...target(room),
    files: [{ path: room.entry, content: 'console.log("<h1>Snapshot</h1>")' }],
  });
  const html = await call("deploy_preview", { ...target(next), mode: "html" });
  const response = await fetch(html.url);
  assert.match(
    response.headers.get("content-security-policy"),
    /sandbox allow-scripts/,
  );
  assert.match(await response.text(), /<h1>Snapshot<\/h1>/);
  await stop(call, html);
});
test("MCP rejects cross-origin browser requests and has no server event stream", async () => {
  assert.equal(
    (
      await fetch(url, {
        method: "POST",
        headers: { Origin: "https://example.org" },
      })
    ).status,
    403,
  );
  assert.equal((await fetch(url)).status, 405);
});

test("Remote MCP bundles TSX locally in the Worker without external dependencies", async (t) => {
  const call = await connect(t);
  const room = await call("create_room", {
    language: "typescript",
    multi: true,
  });
  const next = await call("write_files", {
    ...target(room),
    tsx: true,
    files: [
      {
        path: "main.tsx",
        content:
          'import {answer} from "./value"; export default {fetch(){return new Response(String(answer))}}',
      },
      { path: "value.ts", content: "export const answer: number = 42;" },
    ],
  });
  assert.equal(next.entry, "main.tsx");
  const server = await call("deploy_preview", target(next));
  assert.equal(await (await fetch(server.url)).text(), "42");
  await stop(call, server);
});
