import { registerMcp } from "./mcp.ts";
import { available } from "../shared/language-starters.ts";
import { isProject } from "../shared/projects.ts";
import { isTemplate } from "../shared/templates.ts";
import { hosting } from "./hosting.ts";
export { HttpSession } from "./http-session.ts";
import { Hono } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import {
  InterpreterClient,
  MAX_CODE_BYTES,
  runCode,
  SandboxError,
} from "@sandbox-workers/core";
import { RoomKey, RunisonRoom, room, type Env } from "./room.ts";
import { languages, isLanguage, validRoomId } from "../shared/languages.ts";
import type { RunResponse } from "../shared/run-types.ts";

const app = new Hono<{ Bindings: Env }>();
hosting(app);
registerMcp(app);

// Only the home page uses Nunito for its headline.
function withoutHeadlineFont() {
  return new HTMLRewriter().on('link[as="font"][href*="/nunito-"]', {
    element(link) {
      link.remove();
    },
  });
}

app.get("/agents/", (c) => c.redirect("/agents"));
app.get("/agents", async (c) => {
  const page = await c.env.ASSETS.fetch(new URL("/", c.req.url));
  const title = "Runison MCP — Connect your coding agent";
  const description =
    "Connect Codex, Claude Code or another MCP client to Runison. Get setup prompts, sample projects and the Runison skill.";
  return withoutHeadlineFont()
    .on("title", {
      element(el) {
        el.setInnerContent(title);
      },
    })
    .on('meta[property="og:title"]', {
      element(el) {
        el.setAttribute("content", title);
      },
    })
    .on('meta[name="description"], meta[property="og:description"]', {
      element(el) {
        el.setAttribute("content", description);
      },
    })
    .transform(page);
});

app.get("/rooms/:id", async (c) => {
  if (!validRoomId(c.req.param("id"))) return c.text("Invalid room ID", 400);
  const page = await c.env.ASSETS.fetch(new URL("/", c.req.url));
  return withoutHeadlineFont().transform(page);
});

app.post("/api/rooms", async (c) => {
  const body = await c.req
    .json<{ language?: unknown; multi?: unknown; template?: unknown }>()
    .catch(() => null);
  if (!isLanguage(body?.language))
    return c.json({ error: "Choose a supported language." }, 400);
  if (
    body.template !== undefined &&
    (typeof body.template !== "string" ||
      !available(body.template, body.language) ||
      !(body.multi === true
        ? isProject(body.template)
        : isTemplate(body.template)))
  )
    return c.json(
      { error: "Choose a template for the selected file mode." },
      400,
    );
  const id = crypto.randomUUID().replaceAll("-", "").slice(0, 16);
  const response = await room(c.env, id).fetch(
    "https://room/metadata?language=" +
      body.language +
      (body.multi === true ? "&multi=1" : "") +
      (body.template ? "&template=" + body.template : ""),
    { method: "POST" },
  );
  if (!response.ok) return c.json({ error: "Unable to create room." }, 503);
  return c.json({ id }, 201);
});

app.get("/api/rooms/:id", async (c) => {
  const id = c.req.param("id");
  if (!validRoomId(id)) return c.json({ error: "Invalid room ID" }, 400);
  const metadata = await room(c.env, id).fetch("https://room/metadata");
  if (!metadata.ok) return metadata;
  const { language } = await metadata.json<{ language: unknown }>();
  if (!isLanguage(language))
    return c.json({ error: "Unsupported language" }, 400);
  const binding = languages[language].binding;
  try {
    const { engine } = await new InterpreterClient(
      c.env[binding],
      binding,
    ).info();
    return c.json({ language, engine });
  } catch (error) {
    // Keep collaboration available even when the runtime is down.
    console.warn("Unable to read runtime metadata", binding, error);
    return c.json({ language });
  }
});

app.post("/api/run", async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Request body must be JSON" }, 400);
  }

  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    typeof (body as { code?: unknown }).code !== "string"
  ) {
    return c.json({ error: "'code' must be a string" }, 400);
  }

  const code = (body as { code: string }).code;
  if (new TextEncoder().encode(code).length > MAX_CODE_BYTES) {
    return c.json({ error: "'code' is too long" }, 413);
  }

  const { roomId, language = "javascript" } = body as {
    roomId?: unknown;
    language?: unknown;
  };
  let target = language;
  if (roomId !== undefined) {
    if (typeof roomId !== "string" || !validRoomId(roomId))
      return c.json({ error: "Invalid room ID" }, 400);
    const metadata = await room(c.env, roomId).fetch("https://room/metadata");
    target = (await metadata.json<{ language: unknown }>()).language;
  }
  if (!isLanguage(target))
    return c.json({ error: "Unsupported language" }, 400);
  try {
    const result = await runCode(c.env[languages[target].binding], code, {
      timeout: 15000,
    });
    const response: RunResponse = {
      engine: result.engine,
      stdout: result.logs.stdout,
      stderr: result.logs.stderr,
      results: result.results.reduce<string[]>((acc, entry) => {
        if (typeof entry.text === "string") {
          acc.push(entry.text);
        } else if (entry.json !== undefined) {
          try {
            acc.push(JSON.stringify(entry.json, null, 2));
          } catch {
            acc.push(String(entry.json));
          }
        }
        return acc;
      }, []),
      ...(result.error ? { error: result.error } : {}),
      durationMs: result.durationMs,
    };
    return c.json(response, 200);
  } catch (error) {
    if (error instanceof SandboxError) {
      const status =
        typeof error.httpStatus === "number" &&
        error.httpStatus >= 400 &&
        error.httpStatus <= 599
          ? error.httpStatus
          : 502;
      return c.json(
        { error: error.message, code: error.code },
        status as ContentfulStatusCode,
      );
    }

    if (
      (error instanceof DOMException && error.name === "TimeoutError") ||
      (error instanceof Error && error.name === "AbortError")
    ) {
      return c.json({ error: "Execution timed out" }, 504);
    }

    console.error("Error running code:", error);
    return c.json({ error: "Internal Server Error" }, 500);
  }
});

app.get("/yjs/:id", (c) => {
  const id = c.req.param("id");
  if (!validRoomId(id)) return c.text("Invalid room ID", 400);
  if (c.req.header("Upgrade")?.toLowerCase() !== "websocket")
    return c.text("Expected websocket", 426);
  return room(c.env, id).fetch("https://room/rooms/" + encodeURIComponent(id), {
    headers: c.req.raw.headers,
  });
});

// Health check endpoint
app.get("/health", (c) => {
  return c.json({ status: "ok", timestamp: new Date().toISOString() });
});

// 404 handler
app.notFound((c) => {
  return c.text("Not Found", 404);
});

// Error handler
app.onError((error, c) => {
  console.error("Worker error:", error);
  return c.text("Internal Server Error", 500);
});

export default app;
export { RoomKey, RunisonRoom };
