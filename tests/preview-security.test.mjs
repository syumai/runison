import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium, firefox, webkit } from "playwright";

const engine = { chromium, firefox, webkit }[
  process.env.PREVIEW_BROWSER ?? "chromium"
];

const editor = "http://localhost:8787";
const preview = "http://127.0.0.1:8787";

async function start(t, code) {
  const response = await fetch(editor + "/api/servers", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code }),
  });
  assert.equal(response.status, 201);
  const { url, id, token } = await response.json();
  t.after(() =>
    fetch(editor + "/api/servers/" + id, {
      method: "DELETE",
      headers: { "X-Stop-Token": token },
    }),
  );
  return url;
}

test("Preview documents cannot read or write browser cookies or storage", async (t) => {
  const url = await start(
    t,
    `globalThis.__serve = () => ({
    status:200, headers:{"Content-Type":"text/html","Set-Cookie":"probe=changed; Path=/"},
    body:"<p>preview</p><script>document.title='running'</script>"
  });void 0;`,
  );
  const browser = await engine.launch();
  t.after(() => browser.close());
  const ctx = await browser.newContext();
  await ctx.addCookies(
    [editor, preview].map((url) => ({ url, name: "probe", value: "original" })),
  );
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  const response = await page.goto(url);
  assert.equal(response.headers()["set-cookie"], undefined);
  const check = async (frame) => {
    await frame.waitForFunction(() => document.title === "running");
    const results = await frame.evaluate(() => {
      function denied(action) {
        try {
          action();
          return false;
        } catch (error) {
          return error.name === "SecurityError";
        }
      }
      return [
        self.origin === "null",
        denied(() => document.cookie),
        denied(() => {
          document.cookie = "probe=changed; Path=/";
        }),
        denied(() => localStorage.length),
        denied(() => sessionStorage.length),
        denied(() => indexedDB.open("preview-test")),
      ];
    });
    assert.deepEqual(results, [true, true, true, true, true, true]);
  };
  await check(page.mainFrame());
  await page.goto(editor + "/health");
  await page.setContent(
    '<iframe sandbox="allow-scripts allow-forms" src="' + url + '"></iframe>',
  );
  await check(page.frames()[1]);
  assert.deepEqual(
    (await ctx.cookies()).map((c) => [c.name, c.value]),
    [
      ["probe", "original"],
      ["probe", "original"],
    ],
  );
});

test("Preview only exchanges allowed HTTP headers", async (t) => {
  const url = await start(
    t,
    `globalThis.__serve = req => ({
    status:200,
    headers:{"Content-Type":"application/json","sEt-CoOkIe":"dummy=test",
      "Content-Security-Policy":"default-src *","Clear-Site-Data":"*",
      "Location":"./","Service-Worker-Allowed":"/","Access-Control-Allow-Credentials":"true"},
    body:JSON.stringify(Object.keys(req.headers).sort())
  });void 0;`,
  );
  const response = await fetch(url, {
    method: "POST",
    headers: {
      cookie: "dummy=test",
      authorization: "Bearer dummy",
      "content-type": "text/plain",
      "X-Stop-Token": "dummy",
      accept: "application/json",
    },
  });
  for (const name of [
    "set-cookie",
    "clear-site-data",
    "location",
    "service-worker-allowed",
    "access-control-allow-credentials",
  ])
    assert.equal(response.headers.get(name), null, name);
  assert.match(
    response.headers.get("content-security-policy"),
    /sandbox allow-scripts allow-forms/,
  );
  assert.deepEqual(await response.json(), ["accept", "content-type"]);
});

test("A preview can fetch its own API but cannot use fetch or forms across sessions", async (t) => {
  const other = await start(
    t,
    `globalThis.__serve=()=>({status:200,body:"other"});void 0;`,
  );
  const html = `<p>waiting</p><script>
    document.addEventListener("securitypolicyviolation", event=>{
      if (event.effectiveDirective === "connect-src") document.title = "blocked";
    });
    async function run(){
      document.querySelector("p").textContent = await (await fetch("./data")).text();
      try {await fetch("${other}");} catch {}
    }
  </script><form method="post" action="${other}"></form><script>run()</script>`;
  const url = await start(
    t,
    `globalThis.__serve=req=>({
    status:200,headers:{"Content-Type":"text/html"},
    body:req.path==="/data" ? "local" : ${JSON.stringify(html)}
  });void 0;`,
  );
  const browser = await engine.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  await page.goto(url);
  await page.getByText("local").waitFor();
  await page.waitForFunction(() => document.title === "blocked");
  // Wait for the CSP event directly. A rejected submission can leave
  // Playwright waiting for a navigation which never commits.
  const directive = await page.evaluate(
    () =>
      new Promise((resolve) => {
        document.addEventListener(
          "securitypolicyviolation",
          (event) => resolve(event.effectiveDirective),
          { once: true },
        );
        setTimeout(() => resolve("missing"), 3000);
        try {
          document.querySelector("form").submit();
        } catch {
          // Firefox can also throw synchronously. Still require a CSP event.
        }
      }),
  );
  assert.equal(directive, "form-action");
  assert.equal(page.url(), url);
  const sw = await fetch(url, { headers: { "Service-Worker": "script" } });
  assert.equal(sw.status, 403);
  const preflight = await fetch(url, { method: "OPTIONS" });
  assert.equal(
    preflight.headers.get("access-control-allow-headers"),
    "content-type",
  );
});
