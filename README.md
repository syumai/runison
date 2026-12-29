# Runison

[Open Runison](https://runison.syumai.app/)

Runison is a collaborative code playground for JavaScript, TypeScript, Python, Ruby, Perl and PHP. Choose a language, open a room and send the room link to a collaborator. Anyone with the link can edit and run the code. Each run starts in a fresh [sandbox-workers](https://github.com/syumai/sandbox-workers) runtime. Output stays in the browser that ran the code.

## Local development

Use Node.js 24 or newer and pnpm 12. The workspace installs the web app and all five runtime Workers together.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open http://localhost:8787. Wrangler builds the React app with Vite, watches the sources, and runs the Hono gateway and five private runtime Workers locally. For a production frontend build, run `pnpm build`.

Run these checks in a second terminal with the local server running.

```sh
pnpm check
pnpm exec playwright install chromium
pnpm test
```

## Rooms

- **New room** assigns a random ID and stores the selected language in the room's Durable Object. **Join room** accepts a link or an ID up to 20 characters. As in jssync, a previously unused custom ID opens a JavaScript room.
- CodeMirror 6 synchronizes edits and cursors through Yjs over WebSockets. Open the profile button in the header to set your display name, tab width and Vim mode for all rooms in this browser. Collaborators see your name beside your cursor for about five seconds after each movement.
- In Vim normal mode, use `u` to undo and Ctrl+R to redo your own edits. Vim and regular editing share the same local history.
- Use Ctrl/Cmd+F for find and replace, Alt+Z for word wrap, or click the line number in the status bar to jump to a line. The minimap is hidden by default. Use the map button to show it on screens at least 900px wide. Wrap and minimap preferences are stored locally.
- Shift+Enter or Ctrl/Cmd+Enter runs code. Ctrl/Cmd+Shift+C copies the last code and output together. Output opens automatically on each run. Click Output to collapse it or drag the divider to resize it.

## HTML previews

Run a program that prints HTML to see an interactive Preview in any language. Start the output with a tag or a doctype. Use Output to inspect the source. Errors and plain text open in Output. The preview runs inline JavaScript automatically, so review shared code before running it. It uses a sandboxed iframe without same-origin access, with a content policy that blocks external scripts, styles, images and fetch requests. Use inline styles and scripts or data URLs for images.

On wide screens, dock the preview to the right or below the editor. Drag the divider to resize it. Maximize the preview to use the entire workspace. Narrow screens default to a stacked layout. Preview state is local to each browser and resets on each run.

PHP rooms run one script per execution using the experimental sandbox-workers PHP runtime. Use `echo` or a heredoc to emit HTML. The runtime does not support mixed HTML/PHP templates, Composer packages or persistent server state.

## TypeScript rooms

Runison loads the TypeScript 7 WebAssembly compiler in a dedicated browser worker when you open a TypeScript room. The first visit downloads about 14 MB of compiler assets. Other languages skip this download. You can edit while the compiler loads.

- Hover over an identifier to see its type. Type a dot or press Ctrl+Space for completions. Press Tab or Enter to accept the selected suggestion. Calls show argument hints. F12 or Ctrl/Cmd+click jumps to a local definition.
- Add a `// ^?` comment on the next line and align `^` with the identifier above to show its inferred type inline. Click the type to see the full signature, local interface declaration and documentation when available.
- Open Problems next to Output to see TypeScript diagnostics. Select a row to jump to the affected code. Type errors allow execution. Syntax errors prevent it.
- Each room contains a single script with strict checking, ES2022 libraries, console methods and process.env. Top-level await is supported. ES module imports and exports, npm dependencies, browser APIs and TSX are unavailable.
- Yjs shares the original TypeScript. Run compiles the current snapshot and submits JavaScript to the existing SpiderMonkey sandbox. Copy run preserves the TypeScript source. The execution API expects emitted JavaScript for TypeScript rooms.

Keep `typescript` and `@typescript/typescript-wasip1-wasm` pinned to the same version. The build packages the compressed compiler, type declarations and notices in `dist/typescript/`. The official Wasm API is experimental.

## Deployment

Use a Cloudflare account with Workers Paid and configure the gateway domains in deploy/cloudflare.config.ts for your account. The [private runtime Workers](sandbox/README.md) must exist before deploying the gateway.

```sh
pnpm sandbox:dry-run
pnpm build && pnpm --dir deploy exec cf deploy --dry-run
pnpm sandbox:deploy
pnpm cf:deploy
```

Deploy the gateway with the cf CLI via `pnpm cf:deploy`. The root wrangler.toml is for local development. Both domains use Worker `jssync` and SQLite class `RunisonRoom` with y-durableobjects v2. Keep the empty `JSSyncDurableObject` namespace bound as `ROOM_IDS`. Its idFromName maps existing links to the same keys used for the SQLite import. Removing or renaming it breaks links. No room data is read from or written to the legacy namespace. Do not roll back to the KV-backed Worker after migration.

## Source layout

- `web/` contains the React home page and room UI. The room loads CodeMirror and Yjs on demand.
- `shared/` defines supported languages, starter programs, room validation and execution responses.
- `src/worker.ts` serves room pages and routes room metadata, WebSocket upgrades and run requests. For room runs the server selects the binding from stored metadata. Legacy requests with only a code field default to JavaScript.
- `src/room.ts` initializes a room once, after y-durableobjects restores its document.
