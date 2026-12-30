import type { Language } from "../shared/languages.ts";

// The count lives in the interpreter. Visitors can reload without voting twice.
const page = (count: string) => `<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<style>
  body { font: 16px system-ui; text-align: center; margin: 1rem; color: #252339 }
  strong { display: block; font-size: 2.5rem; margin: .15em }
  form { margin: 0 0 .5rem }
  a { color: #5440bb; font-size: .875rem }
  button { background: #6547dc; color: white; border: 0; border-radius: .5rem;
           font: inherit; padding: .6em 1.4em; cursor: pointer }
</style>
Shared counter
<strong>${count}</strong>
<form method="post" action="./"><button>+1</button></form>
<a href="./">Refresh total</a>`;

const javascript = (typed: boolean) => `let count = 0;

export default {
  fetch(request${typed ? ": Request" : ""}) {
    if (request.method === "POST") count++;

    const html = \`${page("${count}")}\`;
    return new Response(html, {
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  },
};
`;

export const serverTemplates: Record<Language, string> = {
  javascript: javascript(false),
  typescript: javascript(true),
  python: `count = 0

def fetch(request):
    global count
    if request["method"] == "POST":
        count += 1

    html = """${page("%d")}""" % count
    return {
        "headers": {"Content-Type": "text/html; charset=utf-8"},
        "body": html,
    }
`,
  ruby: `@count = 0

def fetch(request)
  @count += 1 if request["method"] == "POST"

  html = <<~HTML
${page("#{@count}")}
HTML
  { headers: { "Content-Type" => "text/html; charset=utf-8" }, body: html }
end
`,
  perl: `my $count = 0;

sub fetch {
    my ($request) = @_;
    $count++ if $request->{method} eq "POST";

    my $html = <<HTML;
${page("$count")}
HTML
    return {
        headers => { "Content-Type" => "text/html; charset=utf-8" },
        body => $html,
    };
}
`,
  php: `<?php
$state['count'] ??= 0;
if ($request['method'] === 'POST') {
    $state['count']++;
}
?>
${page("<?= $state['count'] ?>")}
`,
};
