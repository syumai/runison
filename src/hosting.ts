import { isLanguage } from "../shared/languages.ts";
import type { Hono } from "hono";
import type { Env } from "./room.ts";
import { limited } from "./http-session.ts";

const domain = "runison-preview.syumai.app";
const previewOrigin = (local: boolean) =>
  local ? "http://127.0.0.1:8787" : "https://" + domain;

// All sessions share a host. Keep documents opaque and scope resource loads
// to a validated URL prefix, never the whole preview origin.
function previewPolicy(local: boolean, id: string) {
  const scope = previewOrigin(local) + "/s/" + id + "/";
  const editors = local
    ? "http://localhost:8787"
    : "https://runison.syumai.app https://jssync.syumai.dev";
  return [
    "sandbox allow-scripts allow-forms",
    "default-src 'none'",
    "base-uri 'none'",
    "worker-src 'none'",
    "frame-ancestors " + editors,
    "script-src 'unsafe-inline' " + scope,
    "style-src 'unsafe-inline' " + scope,
    "img-src data: " + scope,
    "connect-src " + scope,
    "form-action " + scope,
  ].join("; ");
}

const valid = /^[0-9a-f]{32}$/;

export function hosting(app: Hono<{ Bindings: Env }>) {
  app.use("*", async (c, next) => {
    if (new URL(c.req.url).hostname === domain && !c.req.path.startsWith("/s/"))
      return c.notFound();
    await next();
  });
  app.post("/api/servers", async (c) => {
    if (c.req.header("content-type") !== "application/json" || !c.req.raw.body)
      return c.text("Expected JSON", 400);
    let language: unknown;
    let code: string;
    let ttlSeconds: number;
    try {
      ({
        language = "javascript",
        code,
        ttlSeconds = 300,
      } = JSON.parse(
        new TextDecoder().decode(await limited(c.req.raw.body, 96 * 1024)),
      ));
    } catch {
      return c.text("Invalid server project or project over 96 KiB", 400);
    }
    if (!Number.isInteger(ttlSeconds) || ttlSeconds < 1 || ttlSeconds > 300)
      return c.text("Choose a lifetime of 1–300 seconds", 400);
    if (
      typeof code !== "string" ||
      new TextEncoder().encode(code).length > 65536
    )
      return c.text("Invalid server program or program exceeds 64 KiB", 400);
    if (!isLanguage(language)) return c.text("Unsupported language", 400);
    const ns = c.env.SERVERS;
    const local = c.env.ENVIRONMENT === "development";
    if (
      !local &&
      !(await ns
        .getByName("quota")
        .reserve(c.req.header("cf-connecting-ip") || "unknown"))
    )
      return c.text("Server creation limit reached", 429);
    const id = crypto.randomUUID().replaceAll("-", "");
    const base = previewOrigin(local);
    let session;
    try {
      session = await ns.getByName(id).start(language, code, ttlSeconds);
    } catch (e) {
      return c.text(e instanceof Error ? e.message : "Failed to start", 400);
    }
    return c.json(
      {
        token: session.token,
        expiresAt: session.expiresAt,
        id,
        url: base + "/s/" + id + "/",
      },
      201,
      { "Cache-Control": "no-store" },
    );
  });
  app.delete("/api/servers/:id", async (c) => {
    const id = c.req.param("id");
    if (!valid.test(id)) return c.notFound();
    const stopped = await c.env.SERVERS.getByName(id).stop(
      c.req.header("X-Stop-Token") || "",
    );
    return c.body(null, stopped ? 204 : 404);
  });
  app.all("/s/:id/*", async (c) => {
    const url = new URL(c.req.url);
    const id = c.req.param("id");
    const local = c.env.ENVIRONMENT === "development";
    // Wrangler normalizes both loopback names to localhost.
    if (local) url.host = "127.0.0.1:8787";
    if (
      !valid.test(id) ||
      url.origin !== previewOrigin(local) ||
      !url.pathname.startsWith("/s/" + id + "/")
    )
      return c.notFound();
    if (
      c.req.raw.headers.has("Service-Worker") ||
      c.req.raw.headers.has("upgrade") ||
      c.req.header("Sec-Fetch-Dest") === "serviceworker"
    )
      return c.text("Not supported", 403);
    const method = c.req.method;
    if (method === "OPTIONS")
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET, HEAD, POST, PUT, DELETE, PATCH",
          "Access-Control-Allow-Headers": "content-type",
        },
      });
    // Never pass browser or proxy credentials, including implicit HTTP auth.
    const headers = new Headers();
    for (const name of ["accept", "content-type"]) {
      const value = c.req.header(name);
      if (value) headers.set(name, value);
    }
    url.pathname = url.pathname.slice(("/s/" + id).length);
    let body;
    try {
      body = c.req.raw.body ? await limited(c.req.raw.body, 64 * 1024) : null;
    } catch {
      return c.text("Request too large", 413);
    }
    const input = JSON.stringify({
      url: url.href,
      path: url.pathname,
      query: url.search.slice(1),
      method,
      headers: Object.fromEntries(headers),
      body: new TextDecoder().decode(body ?? undefined),
    });
    if (new TextEncoder().encode(input).length > 65000)
      return c.text("Request too large", 413);
    const result = await c.env.SERVERS.getByName(id).serve(input);
    return new Response(result.body, {
      status: result.status,
      headers: {
        ...Object.fromEntries(result.headers),
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": previewPolicy(local, id),
        "Cross-Origin-Opener-Policy": "same-origin",
        "Permissions-Policy":
          "camera=(), microphone=(), geolocation=(), payment=(), display-capture=(), usb=(), clipboard-read=(), clipboard-write=()",
        "X-DNS-Prefetch-Control": "off",
        "X-Robots-Tag": "noindex, nofollow, noarchive",
        "Referrer-Policy": "no-referrer",
        "Cache-Control": "no-store",
        "Access-Control-Allow-Origin": "*",
      },
    });
  });
}
