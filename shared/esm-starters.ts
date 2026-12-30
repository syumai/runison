import type { Language } from "./languages.ts";

export function supportsEsm(language: Language) {
  return language === "javascript" || language === "typescript";
}

function react(language: Language, multi: boolean) {
  const ts = language === "typescript";
  const component = `function Counter() {
  const [count, setCount] = useState(0);
  ${ts ? 'return h("button", { onClick: () => setCount(count + 1) }, "Count " + count);' : "return <button onClick={() => setCount(count + 1)}>Count {count}</button>;"}
}
`;
  const hooks = `import ${ts ? "{ createElement as h, useState }" : "React, { useState }"} from "https://esm.sh/react@19.1.0";`;
  const imports = multi
    ? `import ${ts ? "{ createElement as h }" : "React"} from "https://esm.sh/react@19.1.0";
import { Counter } from "./Counter";`
    : hooks;
  const entry = `// @preview
${imports}
import { createRoot } from "https://esm.sh/react-dom@19.1.0/client";

${multi ? "" : component + "\n"}const root = createRoot(document.getElementById("root")${ts ? "!" : ""});
root.render(${ts ? "h(Counter)" : "<Counter />"});
`;
  const files: Record<string, string> = {};
  if (multi)
    files[ts ? "Counter.ts" : "Counter.jsx"] =
      hooks + "\n\nexport " + component;
  return { entry, files };
}

function hono(language: Language, multi: boolean) {
  const view = `function page(visits${language === "typescript" ? ": number" : ""}) {
  return \`<!doctype html>
    <style>body { font: 16px system-ui; text-align: center; margin: 3rem }</style>
    <h2>Hello from Hono!</h2>
    <p>Visits: \${visits}</p>
    <a href="./api/visits">View JSON</a>\`;
}
`;
  const entry = `import { Hono } from "https://esm.sh/hono@4.7.11";
${multi ? 'import { page } from "./views/home";\n' : ""}
const app = new Hono();
let visits = 0;

${multi ? "" : view + "\n"}app.get("/", c => c.html(page(++visits)));
app.get("/api/visits", c => c.json({ visits }));

export default app;
`;
  const files: Record<string, string> = {};
  if (multi)
    files[language === "typescript" ? "views/home.ts" : "views/home.js"] =
      "export " + view;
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
export function available(id: string, language: Language) {
  return !Object.hasOwn(esmStarters, id) || supportsEsm(language);
}
