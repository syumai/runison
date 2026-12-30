import { editRoom, type Write } from "./mcp-room.ts";
import { usesTsx } from "../shared/esm-starters.ts";
import { starter } from "./project-starters.ts";
import { projects, isProject } from "../shared/projects.ts";
import { templates, isTemplate } from "../shared/templates.ts";
import { YDurableObjects } from "y-durableobjects";
import * as Y from "yjs";
import { languages, isLanguage, type Language } from "../shared/languages.ts";

export type Env = Record<(typeof languages)[Language]["binding"], Fetcher> & {
  SERVERS: DurableObjectNamespace<import("./http-session.ts").HttpSession>;
  ENVIRONMENT: string;
  ROOM_IDS: DurableObjectNamespace;
  ROOMS: DurableObjectNamespace;
  ASSETS: Fetcher;
};

// Keep the original namespace solely for deterministic ID derivation.
// Cloudflare lists historical object IDs but not their original room names.
export class JSSyncDurableObject {
  async fetch(): Promise<Response> {
    return new Response(null, { status: 410 });
  }
}

export function room(env: Env, id: string) {
  const key = env.ROOM_IDS.idFromName(id).toString();
  return env.ROOMS.get(env.ROOMS.idFromName(key));
}

export class RunisonRoom extends YDurableObjects<{ Bindings: Env }> {
  protected language?: Language;

  protected override async onStart() {
    await super.onStart();
    this.language = await this.state.storage.get<Language>("language");
  }

  override async webSocketMessage(
    ws: WebSocket,
    message: string | ArrayBuffer,
  ) {
    if (
      typeof message !== "string" ||
      !/^save:[0-9a-f-]{36}$/.test(message) ||
      !this.sessions.has(ws)
    )
      return super.webSocketMessage(ws, message);
    // The marker follows the edits on the same socket. An empty Yjs update
    // flushes pending writes through the public API without changing the doc.
    await this.updateYDoc(Y.encodeStateAsUpdate(new Y.Doc()));
    ws.send("saved:" + message.slice(5));
  }

  protected async initialize(
    language: Language,
    multi: boolean,
    template: string | null,
  ) {
    const seed = new Y.Doc();
    if (usesTsx(language, template))
      seed.getMap<boolean>("settings").set("tsx", true);
    if (multi) {
      const id = isProject(template) ? template : "basic";
      const { entry, files } = starter(id, language);
      const settings = seed.getMap<boolean>("settings");
      settings.set("multi", true);
      if (projects[id].server) settings.set("startInServerMode", true);
      seed.getText("codemirror").insert(0, entry);
      for (const [path, source] of Object.entries(files)) {
        const key = "file:" + crypto.randomUUID();
        seed.getMap<string>("paths").set(key, path);
        seed.getText(key).insert(0, source);
      }
    } else {
      const code = isTemplate(template)
        ? templates[template].code(language)
        : languages[language].sample;
      seed.getText("codemirror").insert(0, code);
    }
    await this.updateYDoc(Y.encodeStateAsUpdate(seed));
    await this.state.storage.put("language", language);
    this.language = language;
  }

  override async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    // Only the gateway can call this internal Durable Object route.
    if (url.pathname === "/project") {
      const language = this.language;
      if (!language) return new Response("Room not found", { status: 404 });
      const change =
        request.method === "POST" ? await request.json<Write>() : null;
      return this.state.blockConcurrencyWhile(async () => {
        try {
          return await editRoom(
            language,
            await this.getYDoc(),
            change,
            (update) => this.updateYDoc(update),
          );
        } catch (error) {
          return new Response(
            error instanceof Error ? error.message : "Invalid room update",
            { status: 400 },
          );
        }
      });
    }
    const creating = request.method === "POST";
    const choice = url.searchParams.get("language");
    if (creating && !isLanguage(choice))
      return new Response(null, { status: 400 });
    if (!this.language) {
      await this.state.blockConcurrencyWhile(async () => {
        if (!this.language) {
          await this.initialize(
            creating && isLanguage(choice) ? choice : "javascript",
            creating && url.searchParams.get("multi") === "1",
            creating ? url.searchParams.get("template") : null,
          );
        }
      });
    }
    if (url.pathname === "/metadata") {
      if (creating && choice !== this.language)
        return new Response(null, { status: 409 });
      return Response.json({ language: this.language });
    }
    return super.fetch(request);
  }
}
