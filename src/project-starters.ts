import { languageStarters } from "../shared/language-starters.ts";
import { languages, type Language } from "../shared/languages.ts";
import type { ProjectId } from "../shared/projects.ts";

type Starter = { entry: string; files: Record<string, string> };

function leaderboard(language: Language): Starter {
  switch (language) {
    case "typescript":
    case "javascript": {
      const typed = language === "typescript";
      const ext = typed ? "ts" : "js";
      return {
        entry: `import { scores } from "./scores";
import { rank } from "./lib/rank";

for (const { name, total } of rank(scores)) {
  console.log(name + ": " + total);
}
`,
        files: {
          ["scores." + ext]: `export const scores = {
  Ada: [8, 10, 7],
  Lin: [9, 8, 10],
  Sam: [7, 8, 6],
};
`,
          ["lib/rank." + ext]:
            `export function rank(scores${typed ? ": Record<string, number[]>" : ""}) {
  return Object.entries(scores)
    .map(([name, rounds]) => ({
      name,
      total: rounds.reduce((sum, n) => sum + n, 0),
    }))
    .sort((a, b) => b.total - a.total);
}
`,
        },
      };
    }
    case "python":
      return {
        entry: `from scores import scores
from lib.rank import rank

for name, total in rank(scores):
    print(f"{name}: {total}")
`,
        files: {
          "scores.py": `scores = {
    "Ada": [8, 10, 7],
    "Lin": [9, 8, 10],
    "Sam": [7, 8, 6],
}
`,
          "lib/rank.py": `def rank(scores):
    totals = [(name, sum(rounds)) for name, rounds in scores.items()]
    return sorted(totals, key=lambda row: row[1], reverse=True)
`,
        },
      };
    case "ruby":
      return {
        entry: `require_relative "scores"
require_relative "lib/rank"

rank(SCORES).each do |name, total|
  puts "#{name}: #{total}"
end
`,
        files: {
          "scores.rb": `SCORES = {
  "Ada" => [8, 10, 7],
  "Lin" => [9, 8, 10],
  "Sam" => [7, 8, 6],
}
`,
          "lib/rank.rb": `def rank(scores)
  scores.transform_values(&:sum).sort_by { |_, total| -total }
end
`,
        },
      };
    case "perl":
      return {
        entry: `use Scores;
use Lib::Rank;

my %totals = Lib::Rank::totals(Scores::rounds());
for my $name (sort { $totals{$b} <=> $totals{$a} } keys %totals) {
    print "$name: $totals{$name}\\n";
}
undef;
`,
        files: {
          "Scores.pm": `package Scores;

sub rounds {
    return (
        Ada => [8, 10, 7],
        Lin => [9, 8, 10],
        Sam => [7, 8, 6],
    );
}
1;
`,
          "Lib/Rank.pm": `package Lib::Rank;

sub totals {
    my %scores = @_;
    my %result;
    for my $name (keys %scores) {
        $result{$name} += $_ for @{$scores{$name}};
    }
    return %result;
}
1;
`,
        },
      };
    case "php":
      return {
        entry: `<?php
require 'lib/rank.php';
$scores = require 'scores.php';

foreach (rankScores($scores) as $name => $total) {
    echo "$name: $total\\n";
}
`,
        files: {
          "scores.php": `<?php
return [
    'Ada' => [8, 10, 7],
    'Lin' => [9, 8, 10],
    'Sam' => [7, 8, 6],
];
`,
          "lib/rank.php": `<?php
function rankScores(array $scores): array {
    $totals = array_map('array_sum', $scores);
    arsort($totals);
    return $totals;
}
`,
        },
      };
  }
}

const pollPage = (buttons: string) => `<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>Break time</title>
<style>
  body { font-family: system-ui; text-align: center }
  button { font: inherit; padding: .7rem 1rem; margin-bottom: 1rem;
           border: 0; border-radius: .5rem; color: white; cursor: pointer }
  .tea { background: #147354 }
  .coffee { background: #904829 }
</style>
<h2>Time for a break?</h2>
<form method="post">
${buttons}
</form>
<a href="./">Refresh votes</a>`;

const page = (tea: string, coffee: string) =>
  pollPage(`  <button class="tea" formaction="./tea">Tea &middot; ${tea}</button>
  <button class="coffee" formaction="./coffee">Coffee &middot; ${coffee}</button>`);

function poll(language: Language): Starter {
  switch (language) {
    case "javascript":
    case "typescript": {
      const typed = language === "typescript";
      return {
        entry: `import { render } from "./views/poll";

let tea = 0;
let coffee = 0;

export default {
  fetch(request${typed ? ": Request" : ""}) {
    const path = new URL(request.url).pathname;
    if (request.method === "POST") {
      if (path === "/tea") tea++;
      if (path === "/coffee") coffee++;
    }
    return new Response(render(tea, coffee), {
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  },
};
`,
        files: {
          [typed ? "views/poll.ts" : "views/poll.js"]:
            `export function render(${typed ? "tea: number, coffee: number" : "tea, coffee"}) {
  return \`${pollPage(`  \${voteButton("Tea", tea)}
  \${voteButton("Coffee", coffee)}`)}\`;
}

function voteButton(${typed ? 'label: "Tea" | "Coffee", votes: number' : "label, votes"}) {
  const name = label.toLowerCase();
  return \`<button class="\${name}" formaction="./\${name}">\${label} &middot; \${votes}</button>\`;
}
`,
        },
      };
    }
    case "python":
      return {
        entry: `from views.poll import render

votes = {"/tea": 0, "/coffee": 0}

def fetch(request):
    path = request["path"]
    if request["method"] == "POST" and path in votes:
        votes[path] += 1
    return {
        "headers": {"Content-Type": "text/html; charset=utf-8"},
        "body": render(votes["/tea"], votes["/coffee"]),
    }
`,
        files: {
          "views/poll.py": `def render(tea, coffee):
    return """${page("%d", "%d")}""" % (tea, coffee)
`,
        },
      };
    case "ruby":
      return {
        entry: `require_relative "views/poll"

@votes = { "/tea" => 0, "/coffee" => 0 }

def fetch(request)
  path = request["path"]
  if request["method"] == "POST" && @votes.key?(path)
    @votes[path] += 1
  end
  {
    headers: { "Content-Type" => "text/html; charset=utf-8" },
    body: render(@votes["/tea"], @votes["/coffee"]),
  }
end
`,
        files: {
          "views/poll.rb": `def render(tea, coffee)
  <<~HTML
${page("#{tea}", "#{coffee}")}
HTML
end
`,
        },
      };
    case "perl":
      return {
        entry: `use Views::Poll;

my %votes = ("/tea" => 0, "/coffee" => 0);

sub fetch {
    my ($request) = @_;
    my $path = $request->{path};
    $votes{$path}++ if $request->{method} eq "POST" && exists $votes{$path};
    return {
        headers => { "Content-Type" => "text/html; charset=utf-8" },
        body => Views::Poll::render($votes{"/tea"}, $votes{"/coffee"}),
    };
}
`,
        files: {
          "Views/Poll.pm": `package Views::Poll;

sub render {
    my ($tea, $coffee) = @_;
    return <<HTML;
${page("$tea", "$coffee")}
HTML
}
1;
`,
        },
      };
    case "php":
      return {
        entry: `<?php
$state['votes'] ??= ['/tea' => 0, '/coffee' => 0];
$path = $request['path'];
if ($request['method'] === 'POST' && isset($state['votes'][$path])) {
    $state['votes'][$path]++;
}

$votes = $state['votes'];
require __DIR__ . '/views/poll.php';
`,
        files: {
          "views/poll.php":
            page("<?= $votes['/tea'] ?>", "<?= $votes['/coffee'] ?>") + "\n",
        },
      };
  }
}

export function starter(id: ProjectId, language: Language): Starter {
  switch (id) {
    case "basic":
      return { entry: languages[language].sample, files: {} };
    case "poll":
      return poll(language);
    case "leaderboard":
      return leaderboard(language);
    default: return languageStarters[id].project(language,true);
  }
}
