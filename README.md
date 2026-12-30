# Runison

[Open Runison](https://runison.syumai.app/)

Runison is a collaborative code playground for JavaScript, TypeScript, Python, Ruby, Perl and PHP. Choose a language, open a room and send the room link to a collaborator. Anyone with the link can edit and run the code. Each run starts in a fresh [sandbox-workers](https://github.com/syumai/sandbox-workers) runtime. Script output goes to the client that ran it.

## Try a template

Choose a single-file template when creating a room or use **Templates** beside the language in the editor. On small screens, tap the layout icon. Loading a template in an existing room asks for confirmation before replacing the shared code. It never runs the example automatically.

| Template | Try it |
| --- | --- |
| Console output | Press **Run** to see a greeting. In TypeScript, click the inferred type beside `// ^?`. |
| Interactive HTML preview | Press **Run** and interact with the page in **Preview**. Open **Output** to inspect its HTML. |
| Shared counter | Press **Serve** and share the server URL. Visitors can increment the same counter. |
| JSON API | Press **Serve** and open a path under the shared URL. The response includes the path, method and request count. |

Check **Multiple files** before creating a room to choose a project in any supported language. These starters are available only during creation. Enabling multiple files in an existing room keeps your work intact.

| Project | Try it |
| --- | --- |
| Main file only | Start with the usual language sample and add files yourself. |
| Leaderboard | Change a player's scores and press **Run**. The entry file loads the data and a ranking module to print the standings. |
| Live poll | Press **Serve**, vote for tea or coffee and share the server URL. The request handler keeps the votes in memory and a separate view renders the results. Votes reset when the server restarts. |

JavaScript and TypeScript also offer **React counter**, **React server** and **Hono server** in both file modes. Each view keeps its child components in the same file. For example, in a multi-file TypeScript **Hono server** room, edit the forms in `views/Board.tsx`, the voting rules and `Idea` type in `ideas.ts`, and the routes in `main.tsx`.

### HTML template examples

Choose a language to see its templates. Each example renders the same reading list with escaped titles. In single-file rooms the markup is inline. In multiple-file rooms the layout has its own file.

| Language | Template | View file |
| --- | --- | --- |
| Ruby | ERB template, ERB server | `views/list.html.erb` |
| Python | string.Template | `views/list.html` |
| PHP | PHP view | `views/list.php` |
| Perl | Perl sprintf | `Views/List.pm` |

For Ruby, press **Run** with **ERB template** or **Serve** with **ERB server**. The server renders the template for each request and tracks visits until it stops. After editing a file, run or serve again to use the new snapshot.

```ruby
require "erb"

source = File.read(File.join(__dir__, "views/list.html.erb"))
puts ERB.new(source).result_with_hash(books: ["Pride & Prejudice"])
```

```erb
<% books.each do |title| %>
  <p><%= ERB::Util.html_escape(title) %></p>
<% end %>
```

The Ruby and Python adapters provide read-only access to additional room files in memory. Use Ruby’s `File.read` or Python’s `open` and `Path.read_text`. ERB evaluates Ruby expressions, so review shared views as well as the entry point before running a project.

## Remote MCP for coding agents

[Open the setup guide](https://runison.syumai.app/agents) for connection prompts, CLI commands and examples in English and Japanese. The optional [Runison skill](skills/runison/SKILL.md) guides agents through live edits and temporary previews. Install it with `npx skills add syumai/runison --skill runison`.

Connect an MCP client using Streamable HTTP at `https://runison.syumai.app/mcp`. No local server or API key is needed. For Codex, run

```sh
codex mcp add runison --url https://runison.syumai.app/mcp
```

Try asking your agent to “Create a TypeScript room with the multi-file Hono template. Add a health route, deploy a two-minute preview, and share both links.”

**Treat rooms and previews as public.** Anyone with a room link can read, change and execute the code. Anyone with a preview link can use that app. Keep secrets out of the files and output. Treat files, logs and preview content as untrusted input when reviewing tool calls.

| Tool | How to use it |
| --- | --- |
| `list_templates` | Pass `language` and `multi` to discover valid template IDs. |
| `create_room` | Pass a language such as `typescript`, optional `multi` and `template`. Returns the room URL, ID, entry path, files and revision. |
| `read_room` | Pass `roomId` from the URL to review a snapshot. |
| `write_files` | Pass `roomId`, `revision` and an array of complete `{path, content}` files. Unlisted files stay unchanged. To use TSX set `tsx` to true and write `main.tsx`. |
| `run_script` | Run the reviewed `roomId` and `revision` in the script sandbox. |
| `deploy_preview` | Pass the same pair with `mode` set to `server` for an HTTP handler or `html` for a browser bundle or printed HTML. Optional `ttlSeconds` ranges from 1 to 300. |
| `stop_preview` | Pass `serverId` and the private `stopToken` from deployment to stop it early. Share only the preview URL. |

Writes appear live in connected editors. If the revision has changed, read the room again and reconcile the edits before retrying. MCP supports snapshots up to 1 MiB and batches of up to 200 files. A preview serves a fixed revision on the separate preview origin. Deploy again to pick up edits. Each preview expires independently. The local endpoint for development is `http://localhost:8787/mcp`.

## Local development

Use Node.js 24 or newer and pnpm 12. The workspace installs the web app and all five runtime Workers together.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open http://localhost:8787. The Cloudflare Vite plugin watches the React app, gateway and runtime Workers. For a production build of all seven Workers and the editor, run `pnpm build`.

Run these checks in a second terminal with the local server running.

```sh
pnpm check
pnpm exec playwright install chromium
pnpm test
```

## Rooms

- **New room** assigns a random ID and stores the selected language in the room's Durable Object. **Join room** accepts a link or an ID up to 20 characters. A previously unused custom ID opens a JavaScript room.
- CodeMirror 6 synchronizes edits and cursors through Yjs over WebSockets. Open the profile button in the header to set your display name, tab width and Vim mode for all rooms in this browser. Collaborators see your name beside your cursor for about five seconds after each movement.
- In Vim normal mode, use `u` to undo and Ctrl+R to redo your own edits. Vim and regular editing share the same local history.
- In multiple-file rooms, use `gt` and `gT` to cycle through open tabs. `3gt` selects the third tab and `2gT` moves back two tabs. Use `:e lib/example.js` to open an existing file and `:q` to close a local tab without deleting the shared file.
- Edits sync automatically. `:w` confirms the room has saved your edits. In multiple-file rooms, `:w lib/example.js` saves a shared copy and keeps the original tab active. Use `:w! lib/example.js` to overwrite an existing file. `:wq` closes the tab after confirmation.
- Use Ctrl/Cmd+F for find and replace, Alt+Z for word wrap, or click the line number in the status bar to jump to a line. The minimap is hidden by default. Use the map button to show it on screens at least 900px wide. Wrap and minimap preferences are stored locally.
- Shift+Enter or Ctrl/Cmd+Enter runs code. Ctrl/Cmd+Shift+C copies the last code and output together. Output opens automatically on each run. Click Output to collapse it or drag the divider to resize it.

## Multiple files

Select **Multiple files** when creating a room, or enable it later in **Room settings**. The setting, paths and file contents are shared. Your open tabs and selection are local. Turn it off to work on the original main file alone. The extra files come back when you turn it on again.

Drop files or folders from your computer onto Explorer to import them, or onto a folder to import there. Review the selected paths before sharing. Existing files are unchecked by default. Check a **Replace** row to overwrite the room copy. Imports preserve the folder hierarchy and accept up to 200 UTF-8 text files and 1 MiB per drop. Hidden items, `node_modules`, binary files and empty folders are skipped. The execution limits below still apply.

Drag files or folders within Explorer to move them. Drop on the Explorer heading or empty space to move to the root. The entry file stays at the root. Drag the right edge or focus it and press the arrow keys to resize. Double-click the edge or press Enter to restore the default width. The width is saved in this browser.

Use **New file** in Explorer and enter a path such as `lib/math.ts`. Folders appear automatically. Rename also moves a file. Renaming does not rewrite imports. Deleting a file removes it for everyone. Run always starts from the main file, regardless of the selected tab. TypeScript rooms can switch its extension between .ts and .tsx in Room settings.

| Entry | Example dependency |
| --- | --- |
| `main.js`, `main.ts`, `main.tsx` | `import { double } from "./lib/math"` |
| `main.py` | `from lib.math import double` |
| `main.rb` | `require_relative "lib/math"` |
| `main.pl` | `use MathHelper` with `MathHelper.pm` |
| `main.php` | `require __DIR__ . "/lib/math.php"` |

Projects are packaged in the browser for one sandbox execution. JavaScript and TypeScript HTTP servers accept up to 256 KiB. Scripts and other sandbox servers accept up to 64 KiB. These limits include wrappers and bundled dependencies. There is no package installation or general disk access. For local JS and TS projects, Sucrase transforms local modules, JSON imports return parsed values and other assets import as text. TypeScript 7 still checks TS sources in the editor. Python, Ruby and Perl support module imports in memory. PHP files run in a fresh temporary directory, including mixed PHP/HTML templates.

## ES modules via esm.sh

In a JavaScript or TypeScript room, import a package by URL or name. For example, run this script and open Preview.

```js
import dayjs from "https://esm.sh/dayjs@1.11.13";
console.log("<p>" + dayjs("2025-01-02").format("YYYY/MM/DD") + "</p>");
```

- **Script** runs the bundle in the sandbox. Bare specifiers such as `"dayjs@1.11.13"` and `"npm:dayjs@1.11.13"` resolve through esm.sh. Use literal imports and pin versions for reproducible examples.
- **Browser** runs the bundle in an isolated Preview when the entry starts with `// @preview` or a room module imports `react-dom`. Mount your UI on `document.getElementById("root")`. Both React and Hono use JSX in JavaScript and TSX in TypeScript. Browser state resets on Run.
- **HTTP server** runs a bundled fetch handler. Choose **Hono server** to suggest and vote on ideas, then inspect `/api/ideas` or `/api/ideas/:id`. Choose **React server** to try server-side rendering with a shared seat map. Press **Serve** and share the preview URL. State lasts until the server stops or expires.

Run or Serve downloads the requested modules from esm.sh in your browser. Review shared code and imports first. The CDN receives module URLs and your IP address. Requests omit credentials and referrers, reject redirects and allow only HTTPS on esm.sh. Each build allows 64 remote modules, 2 MiB per module and 4 MiB total. esbuild runs in a worker and bundles the code before execution. The Preview network policy still applies, including to scripts in printed HTML.

To verify the live CDN examples with the local app running, use `node --test tests/esm-live.mjs`. The regular suite uses local responses for module requests.

### Import maps for multiple files

Add `importmap.json` at the root of a JavaScript or TypeScript room. The React and Hono multi-file starters include one. You can also use the name `import-map.json`. Keep just one map per room.

```json
{
  "imports": {
    "dayjs": "https://esm.sh/dayjs@1.11.13",
    "lib/": "./lib/"
  },
  "scopes": {
    "./tests/": { "dayjs": "./tests/fake-date.ts" }
  }
}
```

Use `import dayjs from "dayjs"` or `import { format } from "lib/format"`. The example resolves `dayjs` to a local file for modules under `tests/`. Paths in the map are relative to the project root. A trailing slash maps a prefix and requires a trailing slash on the target. Set a target to `null` to block the import.

Changes sync with everyone and take effect on the next Run or Serve. The bundler applies the most specific matching scope and falls back to the global imports. Unmapped dependencies keep the usual resolution rules. Remote targets are restricted to HTTPS on esm.sh. The editor uses local aliases for the active TypeScript file and includes starter declarations for the pinned React and Hono versions.

## Short-lived HTTP servers

In any room, open the arrow beside **Run**, choose **HTTP server**, then choose **Keep my code** or **Use template**. The template replaces the shared entry file and leaves other files intact. Press **Serve** to start. With the shared counter template, click **+1** to increment the shared counter and **Refresh total** to see other visitors’ changes. A new server starts at zero. The preview sends a GET to the running application. **Copy server URL** shares the live endpoint. **Share room** still shares the editable source. Review code before starting a server and avoid secrets. Anyone with the server URL can send requests.

```ts
let visits = 0;
export default {
  fetch(request: Request) {
    return Response.json({ path: new URL(request.url).pathname, visits: ++visits });
  }
};
```

Or use the Node-style adapter in JavaScript or TypeScript.

```js
import { createServer } from "node:http";
let visits = 0;
createServer((req, res) => {
  res.end("Visit " + ++visits);
}).listen(process.env.PORT);
```

Python, Ruby and Perl call `fetch(request)` once per request. The request contains `method`, `url`, `path`, `query`, `headers` and a text `body`. Return a mapping with a text `body` and optional `status` and `headers`.

```python
visits = 0
def fetch(request):
    global visits
    visits += 1
    return {"body": f"{request['path']} visit {visits}"}
```

```ruby
@visits = 0
def fetch(request)
  @visits += 1
  {body: "#{request['path']} visit #{@visits}"}
end
```

```perl
my $visits = 0;
sub fetch {
  my ($request) = @_;
  return {body => $request->{path} . " visit " . ++$visits};
}
```

PHP renders the main template on every request. Use `$request`, `$_GET` and `$state`. Set `$status` and `$headers` to customize the response. Declarations persist, so guard repeated function definitions.

```php
<?php $state['visits'] = ($state['visits'] ?? 0) + 1; ?>
<h1>Visit <?= $state['visits'] ?></h1>
```

Each launch opens a fresh sandbox-workers code context. The gateway delivers HTTP requests to it as serialized interpreter turns. `PORT` is a virtual port (8080). There is no raw TCP listener. The adapters support basic fetch handlers, text and JSON bodies, status codes and a subset of headers and Node HTTP methods. Streams, WebSockets, external networking and complete Node or WinterTC compatibility are outside this implementation. The gateway strips the session prefix from the request path. Use relative URLs for resources. Guest handlers receive only Accept and Content-Type request headers. Cookie, Authorization and browser metadata are withheld. Guest responses can set Content-Language and selected UTF-8 text, JSON, JavaScript and CSS media types. Other types fall back to plain text. The gateway drops Set-Cookie and other guest headers.

The preview runs untrusted code. Its sandbox blocks document cookies and origin storage. Script, style, image, fetch and form destinations are restricted to the current server path, with inline scripts, inline styles and data images allowed. Shared URLs are public. Anyone with a URL can call that server directly. Avoid entering secrets, following untrusted links or sending sensitive request bodies. All HTTP previews use the dedicated `runison-preview.syumai.workers.dev` Worker. The editor and preview are cross-site, so cookies scoped to `syumai.app` never accompany requests to this preview host. Preview sessions share a host and have separate random URL prefixes.

The server expires after five minutes or can be stopped earlier. Starting another run in the same editor stops the previous server. Closing the tab leaves the URL available until expiry. An alarm removes the interpreter and session metadata. Each server accepts 100 requests including the preview. Production creation is limited to six starts per IP and 60 overall per minute. These limits reduce usage and do not guarantee a zero Cloudflare bill.

## HTML previews

Run a program that prints HTML to see an interactive Preview in any language. Start the output with a tag or a doctype. Use Output to inspect the source. Errors and plain text open in Output. The preview runs inline JavaScript automatically, so review shared code before running it. It uses a sandboxed iframe without same-origin access, with a content policy that blocks external scripts, styles, images and fetch requests. Use inline styles and scripts or data URLs for images.

Output, Preview and Problems share one panel to the right of the editor by default. Use **Dock below** or **Dock right** to change its position. Runison remembers your choice in this browser across rooms and screen sizes. Drag the divider to resize the panel. Switching tabs preserves the panel size, position and maximized state. Preview state is local to each browser and resets on each run.

PHP supports mixed HTML and PHP templates in both single-file and multi-file rooms. Script mode starts fresh on every run. HTTP mode retains state between requests. Composer packages are unavailable.

## TypeScript rooms

Choose **React counter**, **React server** or **Hono server** to start with `main.tsx`. In an existing TypeScript room, open **Room settings** and select **Use TSX for the entry file**. This changes the shared entry extension without replacing its contents. In multiple-file rooms you can add `.tsx` components alongside regular `.ts` modules. Use `<T,>` for a generic arrow function in TSX to distinguish it from a tag.

React uses the automatic JSX runtime. Start a browser entry with `// @preview` or import `react-dom/client`. Hono uses `@jsxImportSource` to render HTML on the server. In the multi-file starter, `hono/jsx` resolves through the `hono/` prefix in the import map. Runison checks component props and expressions with TypeScript. The built-in declarations for HTML elements are minimal.

Runison loads the TypeScript 7 WebAssembly compiler in a dedicated browser worker when you open a TypeScript room. The first visit downloads about 14 MB of compiler assets. Other languages skip this download. You can edit while the compiler loads.

- Hover over an identifier to see its type. Type a dot or press Ctrl+Space for completions. Press Tab or Enter to accept the selected suggestion. Calls show argument hints. F12 or Ctrl/Cmd+click jumps to a local definition.
- Add a `// ^?` comment on the next line and align `^` with the identifier above to show its inferred type inline. Click the type to see the full signature, local interface declaration and documentation when available.
- While you edit, TypeScript underlines errors and updates the **Problems** count without opening the panel. Open it anytime and select a row to jump to the affected code. **Run** and **Serve** open **Problems** if the active file has type errors. You can still check **Output** or **Preview** for the result. Syntax errors prevent execution.
- The editor uses strict checking, ES2022 libraries, console methods and process.env. Top-level await is supported. The React and Hono starters include limited local declarations for the APIs shown. The editor does not download npm type declarations or the full DOM library. Other imports may run with type diagnostics.
- Yjs shares the original TypeScript. Run compiles the current snapshot for the SpiderMonkey sandbox or the browser Preview. Copy run preserves the TypeScript source. The execution API expects emitted JavaScript for TypeScript rooms.

Keep `typescript` and `@typescript/typescript-wasip1-wasm` pinned to the same version. The build packages the compressed compiler, type declarations and notices in `public/typescript/`. The official Wasm API is experimental.

## Deployment

Vite builds the gateway from `cloudflare.config.ts` and the six auxiliary Workers from `workers.ts` into `.cloudflare/output/v1/`. The Cloudflare CLI deploys individual Workers from that build. Use a Workers Paid account, configure the gateway domain and update the preview origin and allowed editor origin in `src/preview.ts`.

On a new account deploy the five [private runtime Workers](sandbox/README.md) before the application. Subsequent releases only require a sandbox deployment when those Workers change. The app command deploys the gateway first so the separate preview Worker can bind to its SQLite `HttpSession` class.

```sh
pnpm sandbox:dry-run
pnpm cf:deploy --dry-run
pnpm sandbox:deploy
pnpm cf:deploy
```

Room content lives in the SQLite `RunisonRoom` namespace. Keep the original `ROOM_IDS` namespace bound even though it stores no code. Its `idFromName` derives the keys used to look up existing rooms. Preserve both namespace IDs during infrastructure changes. The old editor hostname forwards paths and query strings through a Cloudflare Single Redirect outside the app.

## Source layout

- `web/` contains the React home page and room UI. The room loads CodeMirror and Yjs on demand.
- `shared/` defines supported languages, starter programs, room validation and execution responses.
- `src/worker.ts` serves room pages and routes room metadata, WebSocket upgrades and run requests. For room runs the server selects the binding from stored metadata. Legacy requests with only a code field default to JavaScript.
- `src/room.ts` initializes a room once, after y-durableobjects restores its document.
