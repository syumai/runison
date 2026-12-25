import { YDurableObjects } from "y-durableobjects";
import * as Y from "yjs";
import { languages, isLanguage, type Language } from "../shared/languages.ts";

export type Env = Record<(typeof languages)[Language]["binding"], Fetcher> & {
  ROOMS: DurableObjectNamespace;
  ASSETS: Fetcher;
};

// Keep the deployed class identity so existing links resolve to the same data.
export class JSSyncDurableObject extends YDurableObjects<{ Bindings: Env }> {
  private language?: Language;
  constructor(
    private readonly ctx: DurableObjectState,
    env: Env,
  ) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.language = await ctx.storage.get<Language>("language");
    });
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const creating = request.method === "POST";
    const choice = url.searchParams.get("language");
    if (creating && !isLanguage(choice))
      return new Response(null, { status: 400 });
    if (!this.language) {
      await this.ctx.blockConcurrencyWhile(async () => {
        if (this.language) return;
        // y-durableobjects 0.2.2 restores its private doc in the constructor.
        // Only seed an entirely new room. An existing blank document stays blank.
        const existing = (await this.ctx.storage.get("doc")) !== undefined;
        this.language =
          existing || !creating || !isLanguage(choice) ? "javascript" : choice;
        if (!existing) {
          const { doc } = this as unknown as { doc: Y.Doc };
          doc.getText("codemirror").insert(0, languages[this.language].sample);
          await this.ctx.storage.put({
            language: this.language,
            doc: btoa(String.fromCharCode(...Y.encodeStateAsUpdate(doc))),
          });
        } else {
          await this.ctx.storage.put("language", this.language);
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
