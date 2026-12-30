import type { Language } from "./languages.ts";

export function supportsEsm(language: Language) {
  return language === "javascript" || language === "typescript";
}

export function usesTsx(language: Language, template: string | null) {
  return (
    language === "typescript" && (template === "react" || template === "hono")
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
  const hooks = `import { useState } from "${multi ? "react" : "https://esm.sh/react@19.1.0"}";`;
  const imports = multi ? 'import { Counter } from "./Counter";' : hooks;
  const entry = `// @preview
${imports}
import { createRoot } from "${multi ? "react-dom/client" : "https://esm.sh/react-dom@19.1.0/client"}";

${multi ? "" : component + "\n"}const root = createRoot(document.getElementById("root")${ts ? "!" : ""});
root.render(<Counter initial={0} />);
`;
  const files: Record<string, string> = {};
  if (multi) {
    files["importmap.json"] = importMap({
      react: "https://esm.sh/react@19.1.0",
      "react/": "https://esm.sh/react@19.1.0/",
      "react-dom/": "https://esm.sh/react-dom@19.1.0/",
    });
    files[ts ? "Counter.tsx" : "Counter.jsx"] =
      hooks + "\n\nexport " + component;
  }
  return { entry, files };
}

function hono(language: Language, multi: boolean) {
  const specifier = multi ? "hono" : "https://esm.sh/hono@4.7.11";
  const honoPragma = `/** @jsxImportSource ${specifier}/jsx */\n`;
  const ts = language === "typescript";
  const view = `function Home({ visits }${ts ? ": { visits: number }" : ""}) {
  return (
    <main style="font: 16px system-ui; text-align: center; margin: 3rem">
      <h2>Hello from Hono!</h2>
      <p>Visits: {visits}</p>
      <a href="./api/visits">View JSON</a>
    </main>
  );
}
`;
  const entry = `${honoPragma}import { Hono } from "${specifier}";
${multi ? 'import { Home } from "./views/Home";\n' : ""}
const app = new Hono();
let visits = 0;

${multi ? "" : view + "\n"}app.get("/", c => c.html(<Home visits={++visits} />));
app.get("/api/visits", c => c.json({ visits }));

export default app;
`;
  const files: Record<string, string> = {};
  if (multi) {
    files["importmap.json"] = importMap({
      hono: "https://esm.sh/hono@4.7.11",
      "hono/": "https://esm.sh/hono@4.7.11/",
    });
    files[ts ? "views/Home.tsx" : "views/Home.jsx"] =
      honoPragma + "export " + view;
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
  hono: {
    title: "Hono server",
    description:
      "Press Serve to load Hono from esm.sh. Open the JSON route in Preview to see the shared visit count.",
    server: true,
    project: hono,
    code: (language: Language) => hono(language, false).entry,
  },
};
