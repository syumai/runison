import {
  API,
  CompletionItemKind,
  SignatureKind,
  SymbolFlags,
  TypeFormatFlags,
  type Snapshot,
} from "typescript/sync";
import { instantiateWasm, WasmTransport } from "typescript/wasm";
import { version } from "typescript/package.json";

let previousProject: Record<string, string> = {};
const config = "/src/tsconfig.json";
const globals = `
declare const console: Record<"log" | "debug" | "info" | "warn" | "error", (...values: unknown[]) => void>;
declare const process: { env: Record<string, string | undefined> };
`;

async function asset(name: string) {
  const response = await fetch(`/typescript/${version}/${name}`, {
    cache: "force-cache",
  });
  if (!response.ok) throw new Error("Compiler download failed");
  return response;
}

async function initialize() {
  const [binary, libs] = await Promise.all([
    asset("compiler.bin"),
    asset("libs.json").then(
      (res) => res.json() as Promise<Record<string, string>>,
    ),
  ]);
  const bytes = binary.body!.pipeThrough(new DecompressionStream("gzip"));
  const module = await WebAssembly.compileStreaming(
    new Response(bytes, { headers: { "Content-Type": "application/wasm" } }),
  );
  const instance = await instantiateWasm(module);
  const transport = new WasmTransport({ instance, cwd: "/src" });
  for (const [name, source] of Object.entries(libs))
    transport.setFile("/src/" + name, source);
  transport.setFile("/src/sandbox.d.ts", globals);
  transport.setFile(
    config,
    JSON.stringify({
      compilerOptions: {
        strict: true,
        target: "es2022",
        jsx: "react-jsx",
        module: "esnext",
        moduleResolution: "bundler",
        allowImportingTsExtensions: true,
        types: [],
        noLib: true,
        skipLibCheck: true,
      },
      include: ["*.ts", "*.tsx", "project/**/*.ts", "project/**/*.tsx"],
    }),
  );
  return { api: new API({ transport }), transport };
}

const compiler = initialize();
let snapshot: Snapshot | undefined;

type Action =
  | "diagnostics"
  | "detail"
  | "hover"
  | "signature"
  | "complete"
  | "definition"
  | "emit";
export type Request = {
  id: number;
  action: Action;
  code: string;
  pos: number;
  queries?: number[];
  project?: { path: string; server: boolean; files: Record<string, string> };
};

async function perform({ action, code, pos, queries, project }: Request) {
  const { api, transport } = await compiler;
  const file = project ? "/src/project/" + project.path : "/src/main.ts";
  const sources: Record<string, string> = { [file]: code };
  if (project)
    for (const [path, text] of Object.entries(project.files)) {
      if (/\.tsx?$/.test(path)) sources["/src/project/" + path] = text;
    }
  if (Object.keys(sources).some((path) => path.endsWith(".tsx")))
    sources["/src/jsx.d.ts"] = `
declare namespace JSX {
  interface Element {}
  interface IntrinsicElements {
    [tag: string]: Record<string, unknown>;
  }
}
declare module "react/jsx-runtime" {}
declare module "https://esm.sh/hono@4.7.11/jsx/jsx-runtime" {}
`;
  // Describe the pinned starter APIs locally. Type checking never downloads
  // executable packages or declarations from a shared room.
  if (
    Object.values(sources).some((text) =>
      /https:\/\/esm\.sh\/react(?:-dom)?@19\.1\.0/.test(text),
    )
  )
    sources["/src/react-starter.d.ts"] = `
declare const document: { getElementById(id: string): object | null };
declare module "https://esm.sh/react@19.1.0" {
  export function createElement(type: string | (() => object), props?: object | null, ...children: unknown[]): object;
  export function useState<T>(value: T): [T, (next: T | ((previous: T) => T)) => void];
}
declare module "https://esm.sh/react-dom@19.1.0/client" {
  export function createRoot(container: object): { render(element: object): void };
}
`;
  if (
    project?.server &&
    Object.values(sources).some((text) =>
      text.includes("https://esm.sh/hono@4.7.11"),
    )
  )
    sources["/src/hono-starter.d.ts"] = `
declare module "https://esm.sh/hono@4.7.11" {
  interface Context {
    html(body: string | JSX.Element): Response;
    json(value: unknown): Response;
    text(body: string): Response;
    req: { param(key: string): string };
  }
  export class Hono {
    get(path: string, handler: (c: Context) => Response | Promise<Response>): this;
    post(path: string, handler: (c: Context) => Response | Promise<Response>): this;
    fetch(request: Request): Response | Promise<Response>;
  }
}
`;
  if (project?.server)
    sources["/src/server.d.ts"] = `
declare class Headers {get(name:string):string|null;set(name:string,value:string):void}
declare class Request {method:string;url:string;headers:Headers;text():Promise<string>;json():Promise<any>}
declare class Response {constructor(body?:string|null,init?:{status?:number;headers?:Record<string,string>});static json(value:unknown,init?:object):Response}
declare class URL {constructor(input:string);pathname:string;searchParams:{get(key:string):string|null}}
declare module "node:http" {
 export function createServer(handler:(req:{url:string;method:string;headers:Record<string,string>},res:{statusCode:number;end(text?:string):void;write(text:string):boolean;setHeader(name:string,value:string):void;writeHead(status:number,headers?:Record<string,string>):void})=>void):{listen(port:string|number|undefined,callback?:()=>void):void};
 const http:{createServer:typeof createServer};export default http;
}
declare module "http" {export * from "node:http";export {default} from "node:http"}
`;
  const paths = Object.keys(sources);
  const removed = Object.keys(previousProject).filter((p) => !(p in sources));
  const changed = paths.filter((p) => previousProject[p] !== sources[p]);
  if (!snapshot || changed.length || removed.length) {
    const old = snapshot;
    for (const p of removed) transport.removeFile(p);
    for (const p of changed) transport.setFile(p, sources[p]);
    snapshot =
      old && !removed.length && changed.every((p) => p in previousProject)
        ? old.update({
            openFiles: paths,
            fileSystem: { kind: "layer", files: sources },
            fileNotifications: { changed },
          })
        : api.createSnapshot({ openProjects: [config], openFiles: paths });
    previousProject = sources;
    old?.dispose();
  }
  const { checker, languageService, program } =
    snapshot.getConfiguredProject(config)!;
  if (action === "signature") {
    const type = checker.getTypeAtPosition(file, pos);
    if (!type) return null;
    const signatures = checker.getSignaturesOfType(type, SignatureKind.Call);
    if (!signatures.length) return null;
    const more =
      signatures.length > 1
        ? " (+" + (signatures.length - 1) + " overloads)"
        : "";
    return checker.signatureToString(signatures[0]) + more;
  }
  if (action === "detail") {
    const type = checker.getTypeAtPosition(file, pos);
    if (!type) return null;
    const symbol = checker.getSymbolAtPosition(file, pos);
    const name = symbol?.name;
    const text = checker.typeToString(
      type,
      undefined,
      TypeFormatFlags.NoTruncation |
        TypeFormatFlags.MultilineObjectLiterals |
        TypeFormatFlags.InTypeAlias,
    );
    const parts = [name ? name + ": " + text : text];
    const definition = type.getSymbol();
    if (definition && definition.flags & SymbolFlags.Interface) {
      for (const decl of definition.declarations) {
        if (decl.path !== file) continue;
        const node = decl.resolve();
        if (node) parts.push(code.slice(node.pos, node.end).trim());
      }
    }
    const docs = symbol?.getDocumentationComment(checker);
    if (docs) parts.push(docs);
    return parts.join("\n\n");
  }
  if (action === "hover") {
    const type = checker.getTypeAtPosition(file, pos);
    return type ? checker.typeToString(type) : null;
  }
  if (action === "definition") {
    const symbol = checker.getSymbolAtPosition(file, pos);
    const decl = symbol?.declarations.find((d) => d.path === file);
    const node = decl?.resolve();
    if (!node) return null;
    const name =
      "name" in node &&
      node.name &&
      typeof node.name === "object" &&
      "pos" in node.name
        ? node.name
        : node;
    const start = Number(name.pos);
    return start + code.slice(start).search(/\S/);
  }
  if (action === "complete") {
    return (
      languageService.getCompletionsAtPosition(file, pos)?.entries ?? []
    ).map((entry) => ({
      label: entry.name,
      type: entry.kind
        ? CompletionItemKind[entry.kind]?.toLowerCase()
        : undefined,
      detail: entry.detail,
    }));
  }
  const syntax = program.getSyntacticDiagnostics(file);
  if (action === "emit") {
    if (syntax.length)
      throw new Error(
        syntax.map((d) => "TS" + d.code + ": " + d.text).join("\n"),
      );
    const output = program.getJavaScriptEmit([file]);
    const js = [...output.outputFiles.values()][0]?.text;
    if (js === undefined) throw new Error("Could not compile TypeScript");
    return js;
  }
  // The sandbox wraps scripts for top-level await without requiring an ES module.
  const issues = [...syntax, ...program.getSemanticDiagnostics(file)]
    .filter((d) => d.code !== 1375 && d.code !== 1431)
    .map((d) => ({
      from: Math.max(0, d.pos),
      to: Math.max(0, d.end),
      code: d.code as number | null,
      message: d.text,
      severity: d.category === 1 ? ("error" as const) : ("warning" as const),
    }));
  // Resolve all // ^? positions in the same snapshot as the diagnostics.
  const types = queries?.length
    ? checker
        .getTypeAtPosition(file, queries)
        .map((t) => (t ? checker.typeToString(t) : null))
    : [];
  return {
    issues: issues.sort((a, b) => a.from - b.from || a.to - b.to),
    types,
  };
}

compiler.then(
  () => postMessage({ ready: true }),
  () => postMessage({ ready: false }),
);
self.onmessage = async ({ data }: MessageEvent<Request>) => {
  try {
    postMessage({ id: data.id, value: await perform(data) });
  } catch (error) {
    postMessage({
      id: data.id,
      error: error instanceof Error ? error.message : "TypeScript failed",
    });
  }
};
