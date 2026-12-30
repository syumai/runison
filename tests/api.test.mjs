import { test } from "node:test";
import assert from "node:assert/strict";
import { languages } from "../shared/languages.ts";

const base = "http://localhost:8787";
function post(path, body) {
  return fetch(base + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

for (const [language, config] of Object.entries(languages)) {
  test(
    language + " room selects its runtime and runs the starter",
    async () => {
      const res = await post("/api/rooms", { language });
      assert.equal(res.status, 201);
      const { id } = await res.json();
      const info = await fetch(base + "/api/rooms/" + id);
      const metadata = await info.json();
      assert.equal(metadata.language, language);
      assert.match(metadata.engine, /^\S+ \d/);
      const run = await post("/api/run", {
        roomId: id,
        language: "unknown",
        code: config.sample,
      });
      assert.equal(run.status, 200);
      const output = await run.json();
      assert.equal(output.engine, metadata.engine);
      assert.equal(output.error, undefined);
      if (language === "php") {
        assert.match(output.engine, /^PHP 8\./);
        assert.ok(output.stdout.includes("<h1>Hello, Runison!</h1>"));
      } else assert.deepEqual(output.stdout, ["Hello, Runison!"]);
      assert.deepEqual(output.results, []);
    },
  );
}

test("legacy links and requests default to JavaScript", async () => {
  const room = await fetch(base + "/api/rooms/legacy-js");
  assert.equal((await room.json()).language, "javascript");
  const run = await post("/api/run", { code: "console.log(42)" });
  assert.deepEqual((await run.json()).stdout, ["42"]);
});

test("invalid input is rejected before execution", async () => {
  for (const language of [null, "constructor", "go", {}, 1]) {
    assert.equal((await post("/api/rooms", { language })).status, 400);
    assert.equal((await post("/api/run", { language, code: "" })).status, 400);
  }
  assert.equal((await post("/api/run", { code: 1 })).status, 400);
  assert.equal(
    (await post("/api/run", { code: "x".repeat(100001) })).status,
    413,
  );
  assert.equal((await fetch(base + "/rooms/" + "a".repeat(21))).status, 400);
});

test("runtime errors are returned as structured output", async () => {
  const res = await post("/api/run", {
    language: "python",
    code: "raise ValueError('example')",
  });
  assert.match((await res.json()).error.message, /example/);
});

test("Only the home page preloads the headline font", async () => {
  for (const path of ["/", "/rooms/preview", "/agents"]) {
    const html = await (await fetch(base + path)).text();
    assert.match(html, /inter-latin-wght-normal/);
    assert.equal(html.includes("nunito-latin-wght-normal"), path === "/");
  }
});

test("home and room links expose a shared preview without JavaScript", async () => {
  for (const path of ["/", "/rooms/preview"]) {
    const html = await (await fetch(base + path)).text();
    assert.match(
      html,
      /property="og:image"\s+content="https:\/\/runison\.syumai\.app\/og\.png"/,
    );
    assert.match(html, /name="twitter:card"\s+content="summary_large_image"/);
  }
  const response = await fetch(base + "/og.png");
  assert.equal(response.headers.get("content-type"), "image/png");
  const image = Buffer.from(await response.arrayBuffer());
  assert.equal(image.readUInt32BE(16), 1200);
  assert.equal(image.readUInt32BE(20), 630);
});
