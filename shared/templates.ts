import { languageStarters } from "./language-starters.ts";
import { languages, type Language } from "./languages.ts";
import { apiTemplates, serverTemplates } from "./server-templates.ts";

const html = `<!doctype html>
<style>
  body { font: 16px system-ui; text-align: center; margin: 2rem }
  button { padding: .7em 1.2em; border: 0; border-radius: .6em;
           color: white; font: inherit; cursor: pointer }
</style>
<h2>Pick a color</h2>
<button>Next color</button>
<script>
  const colors = ["#6547dc", "#087961", "#bc3967"];
  const button = document.querySelector("button");
  let index = 0;
  function paint() {
    const color = colors[index++ % colors.length];
    document.querySelector("h2").textContent = color;
    button.style.background = color;
  }
  button.onclick = paint;
  paint();
</script>`;

const htmlTemplates: Record<Language, string> = {
  javascript: "console.log(`" + html + "`);\n",
  typescript: "console.log(`" + html + "`);\n",
  python: `print("""${html}""")\n`,
  ruby: `puts <<~HTML\n${html}\nHTML\n`,
  perl: `print <<'HTML';\n${html}\nHTML\nundef;\n`,
  php: languages.php.sample,
};

export const templates = {
  ...languageStarters,
  console: {
    title: "Console output",
    description:
      "Run a script and inspect its output. Edit together by sharing the room link.",
    server: false,
    code: (language: Language) =>
      language === "php"
        ? '<?php\necho "Hello, Runison!";\n'
        : languages[language].sample,
  },
  html: {
    title: "Interactive HTML preview",
    description:
      "Run a script that prints HTML, then try the CSS and JavaScript in Preview.",
    server: false,
    code: (language: Language) => htmlTemplates[language],
  },
  counter: {
    title: "Shared counter",
    description:
      "Press Serve to share a live counter. Anyone with the server URL can add to the same total for up to 5 minutes.",
    server: true,
    code: (language: Language) => serverTemplates[language],
  },
  api: {
    title: "JSON API",
    description:
      "Press Serve to host a JSON endpoint for up to 5 minutes. Open the URL and refresh to see the request count grow.",
    server: true,
    code: (language: Language) => apiTemplates[language],
  },
};
export type Template = keyof typeof templates;
export const templateIds = Object.keys(templates) as Template[];
export function isTemplate(value: unknown): value is Template {
  return typeof value === "string" && Object.hasOwn(templates, value);
}
export function defaultTemplate(language: Language): Template {
  return language === "php" ? "html" : "console";
}
