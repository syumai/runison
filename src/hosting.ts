import { serverBundleKiB, scriptBundleKiB } from "../shared/limits.ts";
import { isLanguage, type Language } from "../shared/languages.ts";
import type { Hono, Context } from "hono";
import type { Env } from "./room.ts";
import { limited } from "./limited.ts";
import preview, { previewOrigin, validServerId } from "./preview.ts";

export function hosting(app: Hono<{ Bindings: Env }>) {
  // Wrangler runs both origins in one local development process.
  // Never expose the preview handler on a production editor hostname.
  app.all("/s/*", (c) =>
    c.env.ENVIRONMENT === "development"
      ? preview.fetch(c.req.raw, c.env)
      : c.notFound(),
  );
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
        new TextDecoder().decode(await limited(c.req.raw.body, 384 * 1024)),
      ));
    } catch {
      return c.text("Invalid server project or project over 384 KiB", 400);
    }
    if (!Number.isInteger(ttlSeconds) || ttlSeconds < 1 || ttlSeconds > 300)
      return c.text("Choose a lifetime of 1–300 seconds", 400);
    if (!isLanguage(language)) return c.text("Unsupported language", 400);
    return startPreview(c, language, code, ttlSeconds);
  });
  app.delete("/api/servers/:id", async (c) => {
    const id = c.req.param("id");
    if (!validServerId.test(id)) return c.notFound();
    const stopped = await c.env.SERVERS.getByName(id).stop(
      c.req.header("X-Stop-Token") || "",
    );
    return c.body(null, stopped ? 204 : 404);
  });
}

export async function startPreview(
  c: Context<{ Bindings: Env }>,
  language: Language | "html",
  code: string,
  ttlSeconds: number,
) {
  const limit =
    language === "html" ||
    language === "javascript" ||
    language === "typescript"
      ? serverBundleKiB
      : scriptBundleKiB;
  if (
    typeof code !== "string" ||
    new TextEncoder().encode(code).length > limit * 1024
  )
    return c.text(
      `Invalid server program or program exceeds ${limit} KiB`,
      400,
    );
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
}
