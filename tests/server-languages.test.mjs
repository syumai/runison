import { test } from "node:test";
import assert from "node:assert/strict";
import { pack } from "../web/pack.ts";

const base = "http://localhost:8787";
for (const [language, entry, source] of [
  [
    "python",
    "main.py",
    `n = 0
def fetch(request):
    global n
    n += 1
    return {"status":201, "body":str(n)+request["path"]+request["body"]}`,
  ],
  [
    "ruby",
    "main.rb",
    `@n = 0
def fetch(request)
  @n += 1
  {status: 201, body: @n.to_s + request["path"] + request["body"]}
end`,
  ],
  [
    "perl",
    "main.pl",
    `my $n = 0;
sub fetch {
  my ($req) = @_;
  return {status => 201, body => ++$n . $req->{path} . $req->{body}};
}`,
  ],
  [
    "php",
    "main.php",
    `<?php
$status = 201;
$state['n'] = ($state['n'] ?? 0) + 1;
?><?= $state['n'] . $request['path'] . $request['body'] ?>`,
  ],
])
  test(language + " HTTP server shares state across requests", async (t) => {
    const code = await pack(language, entry, { [entry]: source }, true);
    const r = await fetch(base + "/api/servers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ language, code }),
    });
    if (!r.ok) assert.fail(await r.text());
    const server = await r.json();
    t.after(async () => {
      const stopped = await fetch(base + "/api/servers/" + server.id, {
        method: "DELETE",
        headers: { "X-Stop-Token": server.token },
      });
      assert.equal(stopped.status, 204);
      assert.equal((await fetch(server.url)).status, 410);
    });
    for (const n of [1, 2]) {
      const body = "世界'\\\n#{123} $test";
      const res = await fetch(server.url + "foo?a=b", { method: "POST", body });
      assert.equal(await res.text(), n + "/foo" + body);
      assert.equal(res.status, 201);
    }
  });
