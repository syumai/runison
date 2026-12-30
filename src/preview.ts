import { Hono } from "hono";
import type { Env } from "./room.ts";
import { limited } from "./limited.ts";

export const previewOrigin = (local: boolean) =>
  local
    ? "http://127.0.0.1:8787"
    : "https://runison-preview.syumai.workers.dev";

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

export const validServerId = /^[0-9a-f]{32}$/;

// Only this Worker handles untrusted responses in production. Its only
// binding is the existing session namespace owned by the editor Worker.
const preview = new Hono<{
  Bindings: Pick<Env, "SERVERS"> & { ENVIRONMENT?: string };
}>();

preview.all("/s/:id/*", async (c) => {
  const url = new URL(c.req.url);
  const id = c.req.param("id");
  const local = c.env.ENVIRONMENT === "development";
  // Wrangler normalizes both loopback names to localhost.
  if (local) url.host = "127.0.0.1:8787";
  if (
    !validServerId.test(id) ||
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

export default preview;
