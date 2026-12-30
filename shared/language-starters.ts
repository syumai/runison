import { esmStarters, supportsEsm } from "./esm-starters.ts";
import type { Language } from "./languages.ts";

const page = (content: string) => `<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<style>
  body { font: 16px system-ui; margin: 2rem; color: #2c2941 }
  main { max-width: 24rem; margin: auto }
  h2 { font-size: 1.25rem }
  ul { list-style: none; padding: 0 }
  li { background: #f1efff; border-radius: .6rem; padding: .8rem; margin: .5rem 0 }
</style>
<main>
  <h2>Reading list</h2>
${content}
</main>
`;

type View = { entry: string; files: Record<string, string> };
function view(
  language: Language,
  title: string,
  description: string,
  make: (multi: boolean) => View,
  server = false,
) {
  return {
    language,
    title,
    description,
    server,
    project: (_: Language, multi: boolean) => make(multi),
    code: (_: Language) => make(false).entry,
  };
}

function erb(multi: boolean, server: boolean): View {
  const html = page(`  <ul>
    <% books.each do |title| %>
      <li><%= ERB::Util.html_escape(title) %></li>
    <% end %>
  </ul>${server ? '\n  <p>Visits: <%= visits %></p>\n  <a href="./">Refresh</a>' : ""}`);
  const source = multi
    ? 'File.read(File.join(__dir__, "views/list.html.erb"))'
    : `<<~'HTML'
${html}HTML`;
  const entry = `require "erb"

BOOKS = ["Pride & Prejudice", "The Time Machine", "Little Women"]
source = ${source}
LIST = ERB.new(source)

${
  server
    ? `@visits = 0

def fetch(request)
  @visits += 1
  {
    headers: { "Content-Type" => "text/html; charset=utf-8" },
    body: LIST.result_with_hash(books: BOOKS, visits: @visits),
  }
end`
    : "puts LIST.result_with_hash(books: BOOKS)"
}
`;
  return { entry, files: multi ? { "views/list.html.erb": html } : {} };
}

function python(multi: boolean): View {
  const html = page("  <ul>$items</ul>");
  const source = multi
    ? 'Path("views/list.html").read_text(encoding="utf-8")'
    : `"""${html}"""`;
  return {
    entry: `from html import escape
${multi ? "from pathlib import Path\n" : ""}from string import Template

books = ["Pride & Prejudice", "The Time Machine", "Little Women"]
items = "".join(f"<li>{escape(title)}</li>" for title in books)
source = ${source}
print(Template(source).substitute(items=items))
`,
    files: multi ? { "views/list.html": html } : {},
  };
}

function php(multi: boolean): View {
  const html = page(`  <ul>
    <?php foreach ($books as $title): ?>
      <li><?= htmlspecialchars($title, ENT_QUOTES, 'UTF-8') ?></li>
    <?php endforeach; ?>
  </ul>`);
  return {
    entry: `<?php
$books = ["Pride & Prejudice", "The Time Machine", "Little Women"];
${multi ? "require __DIR__ . '/views/list.php';\n" : "?>\n" + html}`,
    files: multi ? { "views/list.php": html } : {},
  };
}

function perl(multi: boolean): View {
  const html = page("  <ul>%s</ul>");
  const layout = `sub layout {
    return <<'HTML';
${html}HTML
}
`;
  return {
    entry: `${multi ? "use Views::List;" : layout}
my @books = ("Pride & Prejudice", "The Time Machine", "Little Women");
my $items = "";
for my $title (@books) {
    $title =~ s/&/&amp;/g;
    $title =~ s/</&lt;/g;
    $title =~ s/>/&gt;/g;
    $items .= "<li>$title</li>";
}
print sprintf(${multi ? "Views::List::" : ""}layout(), $items);
undef;
`,
    files: multi
      ? { "Views/List.pm": "package Views::List;\n\n" + layout + "1;\n" }
      : {},
  };
}

function mustache(multi: boolean): View {
  const html = page(`  <ul>
    {{#books}}
      <li>{{.}}</li>
    {{/books}}
  </ul>`);
  return {
    entry: `import Mustache from "https://esm.sh/mustache@4.2.0";
${multi ? 'import source from "./views/list.mustache";' : "const source = `" + html + "`;"}

const books = ["Pride & Prejudice", "The Time Machine", "Little Women"];
console.log(Mustache.render(source, { books }));
`,
    files: multi ? { "views/list.mustache": html } : {},
  };
}

export const languageStarters = {
  ...esmStarters,
  erb: view(
    "ruby",
    "ERB template",
    "Press Run to render a reading list with Ruby’s ERB and HTML escaping.",
    (multi) => erb(multi, false),
  ),
  "erb-server": view(
    "ruby",
    "ERB server",
    "Press Serve to render an ERB page on each request. Refresh to see the shared visit count.",
    (multi) => erb(multi, true),
    true,
  ),
  "string-template": view(
    "python",
    "string.Template",
    "Press Run to substitute escaped book titles into an HTML template.",
    python,
  ),
  "perl-format": view(
    "perl",
    "Perl sprintf",
    "Press Run to fill an HTML layout with a list using Perl’s built-in sprintf.",
    perl,
  ),
  "php-view": view(
    "php",
    "PHP view",
    "Press Run to render a list with a PHP loop and HTML escaping.",
    php,
  ),
  mustache: {
    title: "Mustache template",
    description:
      "Press Run to load Mustache from esm.sh and render a list with HTML escaping.",
    server: false,
    project: (_: Language, multi: boolean) => mustache(multi),
    code: (_: Language) => mustache(false).entry,
  },
};
export function available(id: string, language: Language) {
  if (!Object.hasOwn(languageStarters, id)) return true;
  const item = languageStarters[id as keyof typeof languageStarters];
  return "language" in item
    ? item.language === language
    : supportsEsm(language);
}
