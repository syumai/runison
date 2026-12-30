import type { Language } from "./languages.ts";

export function supportsEsm(language: Language) {
  return language === "javascript" || language === "typescript";
}

export function usesTsx(language: Language, template: string | null) {
  return (
    language === "typescript" &&
    (template === "react" || template === "react-server" || template === "hono")
  );
}

function importMap(imports: Record<string, string>) {
  return JSON.stringify({ imports }, null, 2) + "\n";
}

function react(language: Language, multi: boolean) {
  const ts = language === "typescript";
  const component = `function Counter({ initial }${ts ? ": { initial: number }" : ""}) {
  const [count, setCount] = useState(initial);
  return (
    <button onClick={() => setCount(count + 1)}>
      Count {count}
    </button>
  );
}
`;
  const hooks = `import { useState } from "${multi ? "react" : "https://esm.sh/react@19.3.1"}";`;
  const imports = multi ? 'import { Counter } from "./Counter";' : hooks;
  const entry = `// @preview
${imports}
import { createRoot } from "${multi ? "react-dom/client" : "https://esm.sh/react-dom@19.3.1/client"}";

${multi ? "" : component + "\n"}const root = createRoot(document.getElementById("root")${ts ? "!" : ""});
root.render(<Counter initial={0} />);
`;
  const files: Record<string, string> = {};
  if (multi) {
    files["importmap.json"] = importMap({
      react: "https://esm.sh/react@19.3.1",
      "react/": "https://esm.sh/react@19.3.1/",
      "react-dom/": "https://esm.sh/react-dom@19.3.1/",
    });
    files[ts ? "Counter.tsx" : "Counter.jsx"] =
      hooks + "\n\nexport " + component;
  }
  return { entry, files };
}

// The streaming entry point needs MessageChannel, unavailable in the JS guest.
export const reactServerUrl =
  "https://esm.sh/react-dom@19.3.1/cjs/react-dom-server-legacy.browser.production.js?bundle";

function reactServer(language: Language, multi: boolean) {
  const ts = language === "typescript";
  const view = `function Seats({ booked }${ts ? ": { booked: Set<number> }" : ""}) {
  return (
    <main>
      <style>{\`
        main { font: 16px system-ui; max-width: 400px; margin: 2rem auto; color: #243353 }
        form { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px }
        button { padding: 14px 0; border: none; border-radius: 8px; background: #d6f7ea; color: #14543f; cursor: pointer }
        button[aria-pressed=true] { background: #374fc2; color: white }
      \`}</style>
      <h2>Workshop seats</h2>
      <p>{12 - booked.size} seats available · <a href="./">Refresh</a></p>
      <form method="post" action="./">
        {Array.from({ length: 12 }, (_, index) => {
          const seat = index + 1;
          return (
            <button key={seat} name="seat" value={seat} aria-pressed={booked.has(seat)}>
              {booked.has(seat) ? "Release" : "Book"} {seat}
            </button>
          );
        })}
      </form>
      <p>Everyone sharing this server can book or release any seat.</p>
    </main>
  );
}
`;
  const entry = `import { renderToStaticMarkup } from "${multi ? "react-dom/server" : reactServerUrl}";
${multi ? 'import { Seats } from "./views/Seats";\n' : ""}
const booked = new Set${ts ? "<number>" : ""}();

${multi ? "" : view + "\n"}export default {
  async fetch(request${ts ? ": Request" : ""}) {
    if (request.method === "POST") {
      const form = new URLSearchParams(await request.text());
      const seat = Number(form.get("seat"));
      if (Number.isInteger(seat) && seat >= 1 && seat <= 12) {
        if (booked.has(seat)) booked.delete(seat);
        else booked.add(seat);
      }
    }
    const html = renderToStaticMarkup(<Seats booked={booked} />);
    return new Response("<!doctype html>" + html, {
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  },
};
`;
  const files: Record<string, string> = {};
  if (multi) {
    files["importmap.json"] = importMap({
      "react/": "https://esm.sh/react@19.3.1/",
      "react-dom/server": reactServerUrl,
    });
    files[ts ? "views/Seats.tsx" : "views/Seats.jsx"] = "export " + view;
  }
  return { entry, files };
}

function hono(language: Language, multi: boolean) {
  const specifier = multi ? "hono" : "https://esm.sh/hono@5.0.6";
  const pragma = `/** @jsxImportSource ${specifier}/jsx */\n`;
  const ts = language === "typescript";
  const model = ts
    ? "type Idea = { id: number; title: string; votes: number };\n"
    : "";
  const view = `function Board({ ideas }${ts ? ": { ideas: Idea[] }" : ""}) {
  return (
    <main style="font: 16px system-ui; max-width: 440px; margin: 2rem auto; color: #243353">
      <style>{\`
        form { display: flex; gap: 8px; align-items: center; margin-bottom: 12px }
        input { flex: 1; min-width: 0; padding: 8px }
        button { background: #4356c9; color: white; border: none; border-radius: 6px; padding: 8px 12px; cursor: pointer }
      \`}</style>
      <h2>What should we build next?</h2>
      {ideas.length < 20 && (
        <form method="post" action="./ideas">
          <input name="title" placeholder="Suggest an idea" maxlength="60" required />
          <button>Add idea</button>
        </form>
      )}
      {ideas.map(idea => (
        <form method="post" action="./vote" key={idea.id}>
          <button name="id" value={idea.id}>▲ {idea.votes}</button>
          <span>{idea.title}</span>
        </form>
      ))}
      <a href="./">Refresh</a> · <a href="./api/ideas">View JSON</a>
    </main>
  );
}
`;
  const entry = `${pragma}import { Hono } from "${specifier}";
${multi ? 'import { Board } from "./views/Board";\n' : ""}
const app = new Hono();
${multi && ts ? "export " : ""}${model}const ideas${ts ? ": Idea[]" : ""} = [
  { id: 1, title: "Keyboard shortcuts", votes: 3 },
  { id: 2, title: "Custom themes", votes: 2 },
];

${multi ? "" : view + "\n"}function ranked() {
  return [...ideas].sort((a, b) => b.votes - a.votes);
}

app.get("/", c => c.html(<Board ideas={ranked()} />));

app.post("/ideas", async c => {
  const form = new URLSearchParams(await c.req.text());
  const title = form.get("title")?.trim();
  if (title && title.length <= 60 && ideas.length < 20) {
    ideas.push({ id: ideas.length + 1, title, votes: 0 });
  }
  return c.html(<Board ideas={ranked()} />);
});

app.post("/vote", async c => {
  const form = new URLSearchParams(await c.req.text());
  const idea = ideas.find(item => item.id === Number(form.get("id")));
  if (idea) idea.votes++;
  return c.html(<Board ideas={ranked()} />);
});

app.get("/api/ideas", c => c.json(ranked()));
app.get("/api/ideas/:id", c => {
  const idea = ideas.find(item => item.id === Number(c.req.param("id")));
  return idea ? c.json(idea) : c.json({ error: "Idea not found" }, 404);
});

export default app;
`;
  const files: Record<string, string> = {};
  if (multi) {
    files["importmap.json"] = importMap({
      hono: "https://esm.sh/hono@5.0.6",
      "hono/": "https://esm.sh/hono@5.0.6/",
    });
    files[ts ? "views/Board.tsx" : "views/Board.jsx"] =
      pragma +
      (ts ? 'import type { Idea } from "../main";\n\n' : "") +
      "export " +
      view;
  }
  return { entry, files };
}

export const esmStarters = {
  react: {
    title: "React counter",
    description:
      "Press Run to load React from esm.sh, then click the counter in Preview.",
    server: false,
    project: react,
    code: (language: Language) => react(language, false).entry,
  },
  "react-server": {
    title: "React server",
    description:
      "Press Serve to book and release seats on a shared server-rendered React page.",
    server: true,
    project: reactServer,
    code: (language: Language) => reactServer(language, false).entry,
  },
  hono: {
    title: "Hono server",
    description:
      "Press Serve to suggest ideas, vote and explore the shared board’s JSON API.",
    server: true,
    project: hono,
    code: (language: Language) => hono(language, false).entry,
  },
};
