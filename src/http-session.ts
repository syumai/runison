import { initialize, dispatch } from "./http-adapters.ts";
import { languages, type Language } from "../shared/languages.ts";
import { DurableObject } from "cloudflare:workers";
import type { Env } from "./room.ts";

import {
  InterpreterClient,
  type InterpreterExecuteRpcResult,
} from "@sandbox-workers/core";

const lifetime = 300_000;
type Lease = {
  language: Language;
  token: string;
  expiresAt: number;
  remaining: number;
};
export class HttpSession extends DurableObject<Env> {
  private client(language: Language) {
    const name = languages[language].binding;
    return new InterpreterClient(this.env[name], name);
  }
  private get key() {
    return this.ctx.id.toString();
  }
  async reserve(ip: string) {
    await this.ctx.storage.setAlarm(Date.now() + 120000);
    return this.ctx.storage.transactionSync(() => {
      const db = this.ctx.storage.sql;
      db.exec(
        "CREATE TABLE IF NOT EXISTS budget (key TEXT PRIMARY KEY, count INTEGER, expires INTEGER)",
      );
      const now = Date.now();
      db.exec("DELETE FROM budget WHERE expires <= ?", now);

      for (const [key, expires, max] of [
        ["ip:" + ip, now + 60000, 6],
        ["total", now + 60000, 60],
      ] as const) {
        const row = db
          .exec(
            "INSERT INTO budget VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1 RETURNING count",
            key,
            expires,
          )
          .one();
        if (Number(row.count) > max) return false;
      }
      return true;
    });
  }

  private async execute(language: Language, code: string) {
    const binding = this.env[languages[language].binding] as Fetcher & {
      executeServer(
        key: string,
        code: string,
      ): Promise<InterpreterExecuteRpcResult>;
    };
    const rpc = await binding.executeServer(this.key, code);
    if (!rpc.ok) throw new Error(JSON.stringify(rpc.body));
    const { error, results } = rpc.result;
    if (error) throw new Error(error.name + ": " + error.message);
    return results[0]?.json;
  }
  async start(language: Language, code: string, ttlSeconds: number) {
    const session = {
      language,
      token: crypto.randomUUID(),
      expiresAt: Date.now() + Math.min(lifetime, ttlSeconds * 1000),
      remaining: 100,
    };
    const storage = this.ctx.storage;
    await storage.put("interpreter", language);
    await storage.setAlarm(session.expiresAt);
    try {
      const res = await this.client(language).createContext(this.key, {
        id: "app",
        cwd: "/workspace",
      });
      const message = await res.text();
      if (!res.ok) throw new Error(message);
      await this.execute(language, initialize(language, code));
      await storage.put("lease", session);
      return session;
    } catch (error) {
      await this.alarm();
      throw error;
    }
  }
  async alarm() {
    const language = await this.ctx.storage.get<Language>("interpreter");
    if (language) {
      const response = await this.client(language).destroy(this.key);
      await response.body?.cancel();
      if (!response.ok && response.status !== 404)
        throw new Error("Failed to destroy interpreter");
    }
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }
  async stop(token: string) {
    const session = await this.ctx.storage.get<Lease>("lease");
    if (!session || token !== session.token) return false;
    await this.ctx.storage.delete("lease");
    await this.alarm();
    return true;
  }
  async serve(input: string) {
    const outcome = await this.ctx.storage.transaction(async (txn) => {
      const session = await txn.get<Lease>("lease");
      if (!session || Date.now() >= session.expiresAt) return 410;
      if (session.remaining <= 0) return 429;
      await txn.put("lease", { ...session, remaining: session.remaining - 1 });
      return session.language;
    });
    if (typeof outcome === "number") {
      const status = outcome;
      return new Response(
        status === 410 ? "Server expired" : "Request limit reached",
        { status },
      );
    }
    try {
      const language = outcome;
      const data = (await this.execute(
        language,
        dispatch(language, input),
      )) as { status: number; body: string; headers: Record<string, string> };
      if (!data || typeof data !== "object" || !("body" in data))
        throw new Error("Expected a response with a body");
      const status = data.status ?? 200;
      const headers = new Headers({
        "content-type": "text/plain;charset=UTF-8",
      });
      for (const [name, value] of Object.entries(data.headers ?? {})) {
        // Guest code only controls text representation, never browser state,
        // redirects, authentication challenges or policy headers.
        if (name.toLowerCase() === "content-language") headers.set(name, value);
        if (
          name.toLowerCase() === "content-type" &&
          typeof value === "string"
        ) {
          const type = value.split(";")[0].trim().toLowerCase();
          if (
            /^(text\/(plain|html|css|javascript|csv)|application\/(javascript|json|[a-z0-9.-]+\+json))$/.test(
              type,
            )
          )
            headers.set(name, type + "; charset=utf-8");
        }
      }
      return new Response(
        [204, 205, 304].includes(status) ? null : String(data.body),
        { status, headers },
      );
    } catch (e) {
      return new Response(e instanceof Error ? e.message : "Server failed", {
        status: 502,
      });
    }
  }
}
export async function limited(stream: ReadableStream<Uint8Array>, max: number) {
  const reader = stream.getReader();
  const parts: Uint8Array[] = [];
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.length;
    if (length > max) {
      void reader.cancel();
      throw new Error("Body too large");
    }
    parts.push(value);
  }
  const bytes = new Uint8Array(length);
  let pos = 0;
  for (const part of parts) {
    bytes.set(part, pos);
    pos += part.length;
  }
  return bytes;
}
