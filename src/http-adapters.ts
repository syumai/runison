import type { Language } from "../shared/languages.ts";

// A request must always be data, even in languages with string interpolation.
// Single-quoted Ruby, Perl and PHP literals escape only backslash and quote.
function literal(input: string) {
  return "'" + input.replaceAll("\\", "\\\\").replaceAll("'", "\\'") + "'";
}
export function initialize(language: Language, code: string) {
  switch (language) {
    case "python":
      return (
        code +
        "\nif not callable(globals().get('fetch')): raise TypeError('Define fetch(request)')"
      );
    case "ruby":
      return (
        code +
        "\nraise 'Define fetch(request)' unless respond_to?(:fetch, true)\nnil"
      );
    case "perl":
      return code + "\n;die 'Define sub fetch' unless defined &fetch; undef;";
    default:
      return code;
  }
}
export function dispatch(language: Language, input: string) {
  switch (language) {
    case "python":
      return `fetch(__import__("json").loads(${JSON.stringify(input)}))`;
    case "ruby":
      return `fetch(JSON.parse(${literal(input)}))`;
    case "perl":
      return `fetch(JSON::PP->new->decode(${literal(input)}));`;
    case "php":
      return `
$request = json_decode(${literal(input)}, true, 32, JSON_THROW_ON_ERROR);
$_SERVER['REQUEST_METHOD'] = $request['method'];
$_SERVER['REQUEST_URI'] = $request['path'].($request['query'] === '' ? '' : '?'.$request['query']);
parse_str($request['query'], $_GET);
$status = 200;
$headers = ['content-type' => 'text/html; charset=utf-8'];
ob_start();
__writeFiles();
require '/workspace/main.php';
return ['body'=>ob_get_clean(), 'status'=>$status, 'headers'=>$headers];`;
    default:
      return "await globalThis.__serve(" + input + ")";
  }
}
