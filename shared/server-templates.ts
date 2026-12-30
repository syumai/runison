import type { Language } from "./languages.ts";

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

function renderCounter(count${typed ? ": number" : ""}) {
  return \`${page("${count}")}\`;
}

export default {
  fetch(request${typed ? ": Request" : ""}) {
    if (request.method === "POST") count++;
    return new Response(renderCounter(count), {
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

const jsonApi = (typed: boolean) => `let visits = 0;

export default {
  fetch(request${typed ? ": Request" : ""}) {
    return Response.json({
      path: new URL(request.url).pathname,
      method: request.method,
      visits: ++visits,
    });
  },
};
`;

export const apiTemplates: Record<Language, string> = {
  javascript: jsonApi(false),
  typescript: jsonApi(true),
  python: `import json

visits = 0

def fetch(request):
    global visits
    visits += 1
    data = {
        "path": request["path"],
        "method": request["method"],
        "visits": visits,
    }
    return {
        "headers": {"Content-Type": "application/json"},
        "body": json.dumps(data),
    }
`,
  ruby: `require "json"

@visits = 0

def fetch(request)
  @visits += 1
  data = {
    path: request["path"],
    method: request["method"],
    visits: @visits,
  }
  { headers: { "Content-Type" => "application/json" }, body: JSON.generate(data) }
end
`,
  perl: `use JSON::PP;

my $visits = 0;

sub fetch {
    my ($request) = @_;
    return {
        headers => { "Content-Type" => "application/json" },
        body => JSON::PP->new->encode({
            path => $request->{path},
            method => $request->{method},
            visits => ++$visits,
        }),
    };
}
`,
  php: `<?php
$headers['Content-Type'] = 'application/json';
$state['visits'] ??= 0;

echo json_encode([
    'path' => $request['path'],
    'method' => $request['method'],
    'visits' => ++$state['visits'],
]);
`,
};
