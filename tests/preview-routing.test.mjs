import { test } from "node:test";
import assert from "node:assert/strict";
import { Hono } from "hono";
import { hosting } from "../src/hosting.ts";
import preview from "../src/preview.ts";

const origin = "https://runison-preview.syumai.workers.dev";
const editors = [
  "https://runison.syumai.app",
  "https://jssync.syumai.dev",
  "https://runison-preview.syumai.app",
];
test("Only the dedicated workers.dev Worker can serve a production preview", async () => {
  const app = new Hono();
  hosting(app);
  let requests = 0;
  const env = {
    ENVIRONMENT: "production",
    SERVERS: {
      getByName: () => ({
        reserve: async () => true,
        start: async () => ({ token: "stop", expiresAt: Date.now() + 300000 }),
        serve: async (input) => {
          requests++;
          assert.equal(JSON.parse(input).url, origin + "/path?key=value");
          return new Response("preview");
        },
      }),
    },
  };
  const response = await app.request(
    editors[0] + "/api/servers",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code: "" }),
    },
    env,
  );
  assert.equal(response.status, 201);
  const { id, url } = await response.json();
  assert.equal(url, origin + "/s/" + id + "/");
  const path = "/s/" + id + "/path?key=value";
  for (const host of editors) {
    assert.equal((await app.request(host + path, {}, env)).status, 404);
    assert.equal((await preview.request(host + path, {}, env)).status, 404);
  }
  for (const suffix of [
    "/",
    "/rooms/room",
    "/api/servers",
    "/api/rooms",
    "/yjs/room",
  ]) {
    assert.equal((await preview.request(origin + suffix, {}, env)).status, 404);
  }
  assert.equal(requests, 0);
  const live = await preview.request(origin + path, {}, env);
  assert.equal(await live.text(), "preview");
  assert.equal(requests, 1);
  const policy = live.headers.get("content-security-policy");
  assert.ok(policy.includes("connect-src " + url + ";"));
  assert.ok(policy.includes("form-action " + url));
});
