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
  const increment = () => setCount(value => value + 1);
  return <CountButton count={count} onIncrement={increment} />;
}

function CountButton({ count, onIncrement }${ts ? ": { count: number; onIncrement: () => void }" : ""}) {
  return <button onClick={onIncrement}>Count {count}</button>;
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
  const props = ts ? ": SeatsProps" : "";
  const view = `${ts ? "type SeatsProps = { seats: number[]; booked: Set<number> };\n\n" : ""}${multi ? "export " : ""}function Seats({ seats, booked }${props}) {
  return (
    <main>
      <style>{styles}</style>
      <h2>Workshop seats</h2>
      <p>{seats.length - booked.size} seats available · <a href="./">Refresh</a></p>
      <SeatGrid seats={seats} booked={booked} />
      <p>Everyone sharing this server can book or release any seat.</p>
    </main>
  );
}

function SeatGrid({ seats, booked }${props}) {
  return (
    <form method="post" action="./">
      {seats.map(seat => (
        <SeatButton key={seat} seat={seat} isBooked={booked.has(seat)} />
      ))}
    </form>
  );
}

function SeatButton({ seat, isBooked }${ts ? ": { seat: number; isBooked: boolean }" : ""}) {
  return (
    <button name="seat" value={seat} aria-pressed={isBooked}>
      {isBooked ? "Release" : "Book"} {seat}
    </button>
  );
}

const styles = \`
  main { font: 16px system-ui; max-width: 400px; margin: 2rem auto; color: #243353 }
  form { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px }
  button { padding: 14px 0; border: none; border-radius: 8px; background: #d6f7ea; color: #14543f; cursor: pointer }
  button[aria-pressed=true] { background: #374fc2; color: white }
\`;
`;
  const entry = `import { renderToStaticMarkup } from "${multi ? "react-dom/server" : reactServerUrl}";
${multi ? 'import { Seats } from "./views/Seats";\n' : ""}
const seats = Array.from({ length: 12 }, (_, index) => index + 1);
const booked = new Set${ts ? "<number>" : ""}();

function toggleSeat(seat${ts ? ": number" : ""}) {
  if (!seats.includes(seat)) return;
  if (booked.has(seat)) booked.delete(seat);
  else booked.add(seat);
}

${multi ? "" : view + "\n"}export default {
  async fetch(request${ts ? ": Request" : ""}) {
    if (request.method === "POST") {
      const form = new URLSearchParams(await request.text());
      toggleSeat(Number(form.get("seat")));
    }
    const html = renderToStaticMarkup(<Seats seats={seats} booked={booked} />);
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
    files[ts ? "views/Seats.tsx" : "views/Seats.jsx"] = view;
  }
  return { entry, files };
}

function hono(language: Language, multi: boolean) {
  const specifier = multi ? "hono" : "https://esm.sh/hono@5.0.6";
  const pragma = `/** @jsxImportSource ${specifier}/jsx */\n`;
  const ts = language === "typescript";
  const expose = multi ? "export " : "";
  const model = `${ts ? expose + "type Idea = { id: number; title: string; votes: number };\n\n" : ""}${expose}const maxIdeas = 20;
${expose}const maxTitleLength = 60;

const ideas${ts ? ": Idea[]" : ""} = [
  { id: 1, title: "Keyboard shortcuts", votes: 3 },
  { id: 2, title: "Custom themes", votes: 2 },
];

${expose}function rankedIdeas() {
  return [...ideas].sort((a, b) => b.votes - a.votes);
}

${expose}function findIdea(id${ts ? ": number" : ""}) {
  return ideas.find(idea => idea.id === id);
}

${expose}function addIdea(title${ts ? ": string" : ""}) {
  if (!title || title.length > maxTitleLength || ideas.length >= maxIdeas) return;
  ideas.push({ id: ideas.length + 1, title, votes: 0 });
}

${expose}function vote(id${ts ? ": number" : ""}) {
  const idea = findIdea(id);
  if (idea) idea.votes++;
}
`;
  const view = `${expose}function Board({ ideas }${ts ? ": { ideas: Idea[] }" : ""}) {
  return (
    <main>
      <style>{styles}</style>
      <h2>What should we build next?</h2>
      {ideas.length < maxIdeas && <IdeaForm />}
      {ideas.map(idea => <VoteForm key={idea.id} idea={idea} />)}
      <a href="./">Refresh</a> · <a href="./api/ideas">View JSON</a>
    </main>
  );
}

function IdeaForm() {
  return (
    <form method="post" action="./ideas">
      <input name="title" placeholder="Suggest an idea" maxlength={maxTitleLength} required />
      <button>Add idea</button>
    </form>
  );
}

function VoteForm({ idea }${ts ? ": { idea: Idea }" : ""}) {
  return (
    <form method="post" action="./vote">
      <button name="id" value={idea.id}>▲ {idea.votes}</button>
      <span>{idea.title}</span>
    </form>
  );
}

const styles = \`
  main { font: 16px system-ui; max-width: 440px; margin: 2rem auto; color: #243353 }
  form { display: flex; gap: 8px; align-items: center; margin-bottom: 12px }
  input { flex: 1; min-width: 0; padding: 8px }
  button { background: #4356c9; color: white; border: none; border-radius: 6px; padding: 8px 12px; cursor: pointer }
\`;
`;
  const imports = `import { addIdea, findIdea, rankedIdeas, vote } from "./ideas";
import { Board } from "./views/Board";
`;
  const entry = `${pragma}import { Hono } from "${specifier}";
${multi ? imports : "\n" + model + "\n" + view}
const app = new Hono();

app.get("/", c => c.html(<Board ideas={rankedIdeas()} />));

app.post("/ideas", async c => {
  const form = new URLSearchParams(await c.req.text());
  addIdea(form.get("title")?.trim() ?? "");
  return c.html(<Board ideas={rankedIdeas()} />);
});

app.post("/vote", async c => {
  const form = new URLSearchParams(await c.req.text());
  vote(Number(form.get("id")));
  return c.html(<Board ideas={rankedIdeas()} />);
});

app.get("/api/ideas", c => c.json(rankedIdeas()));
app.get("/api/ideas/:id", c => {
  const idea = findIdea(Number(c.req.param("id")));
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
    files[ts ? "ideas.ts" : "ideas.js"] = model;
    files[ts ? "views/Board.tsx" : "views/Board.jsx"] =
      pragma +
      `import { ${ts ? "type Idea, " : ""}maxIdeas, maxTitleLength } from "../ideas";\n\n` +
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
