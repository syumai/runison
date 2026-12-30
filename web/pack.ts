import { hasImportMap } from "./import-map.ts";
import { supportsEsm } from "../shared/esm-starters.ts";
import type { Language } from "../shared/languages.ts";
import type { Sources } from "./project.ts";

// Construct a fresh module environment inside the existing stateless sandbox.
// No user program or module is evaluated in the editor.
const literal = (s: string) =>
  "'" + s.replaceAll("\\", "\\\\").replaceAll("'", "\\'") + "'";
export async function pack(
  language: Language,
  entry: string,
  files: Sources,
  server = false,
  adapter = "",
) {
  const code = files[entry];
  const rest = Object.entries(files).filter(([path]) => path !== entry);
  if (!rest.length && !["php", "javascript", "typescript"].includes(language))
    return code;
  if (language === "javascript" || language === "typescript") {
    const { transform } = await import("sucrase");
    if (server && !adapter) throw new Error("Missing HTTP adapter");
    const modules = Object.entries(files)
      .filter(([path]) => !path.endsWith(".d.ts"))
      .map(([path, text]) => {
        let body: string;
        try {
          body = !/\.(js|ts|mjs|json)$/.test(path)
            ? "module.exports=" + JSON.stringify(text) + ";"
            : path.endsWith(".json")
              ? "module.exports=JSON.parse(" + JSON.stringify(text) + ");"
              : transform(text, {
                  transforms: path.endsWith(".ts")
                    ? ["typescript", "imports"]
                    : ["imports"],
                  filePath: path,
                  disableESTransforms: true,
                }).code;
        } catch (e) {
          throw new Error(path + ": " + String(e));
        }
        return (
          "[" +
          JSON.stringify(path) +
          "]:" +
          (path === entry ? "async " : "") +
          "function(module,exports,require){\n" +
          body +
          "\n}"
        );
      });
    return `await (async()=>{
${adapter}
const modules={${modules.join(",\n")}},cache=Object.create(null);
function load(name,from=""){
  ${server ? 'if(name==="node:http"||name==="http")return http;' : ""}
  const parts=from.split("/").slice(0,-1);
  for(const p of name.split("/")){
    if(p==="..")parts.pop();else if(p!=="."&&p)parts.push(p);
  }
  const base=parts.join("/");
  const path=["",".js",".ts",".mjs",".json","/index.js","/index.ts"].map(s=>base+s).find(p=>Object.hasOwn(modules,p));
  if(!path && base.endsWith(".js") && Object.hasOwn(modules,base.slice(0,-3)+".ts"))return load("./"+base.slice(0,-3)+".ts");
  if(!path)throw new Error("Cannot find module "+name+" from "+from);
  if(cache[path])return cache[path].exports;
  const m=cache[path]={exports:{}};
  const result=modules[path](m,m.exports,id=>load(id,path));
  return result || m.exports;
}
await load(${JSON.stringify(entry)});
${server ? "register(cache[" + JSON.stringify(entry) + "].exports);" : ""}
})()`;
  }
  if (language === "php") {
    // The PHP interpreter provides a private writable /tmp on every run.
    const writes = Object.entries(files).map(([path, text]) => {
      const body =
        path.endsWith(".php") &&
        !/<\?(php\b|=)/i.test(text) &&
        !text.trimStart().startsWith("<")
          ? "<?php " + text
          : text;
      return `file_put_contents(${literal(path)},${literal(body)});`;
    });
    const dirs = new Set(
      Object.keys(files)
        .filter((p) => p.includes("/"))
        .map((p) => p.slice(0, p.lastIndexOf("/"))),
    );
    return [
      server ? "$state = []; function __writeFiles() {" : "chdir('/tmp');",
      ...[...dirs].map(
        (d) =>
          "if(!is_dir(" +
          literal(d) +
          ")) mkdir(" +
          literal(d) +
          ",0777,true);",
      ),
      ...writes,
      server ? "} null;" : "require 'main.php'; null;",
    ].join("\n");
  }
  if (language === "python") {
    return `import sys, importlib.util
class _RoomModules:
    sources = ${JSON.stringify(Object.fromEntries(rest))}
    def find_spec(self, fullname, path=None, target=None):
        name = fullname.replace(".", "/")
        if name+".py" in self.sources:
            return importlib.util.spec_from_loader(fullname,self,is_package=False)
        if any(p.startswith(name+"/") for p in self.sources):
            return importlib.util.spec_from_loader(fullname,self,is_package=True)
    def create_module(self, spec): return None
    def exec_module(self, module):
        name = module.__name__.replace(".", "/")
        module.__file__ = name+("/__init__.py" if hasattr(module,"__path__") else ".py")
        exec(compile(self.sources.get(module.__file__,""),module.__file__,"exec"),module.__dict__)
sys.meta_path.insert(0,_RoomModules())

# Let open() and pathlib read room assets without mounting a filesystem.
import builtins, io, os
def _room_reader(original):
    def read(file, mode="r", buffering=-1, encoding=None, errors=None, newline=None, closefd=True, opener=None):
        if isinstance(file, (str, os.PathLike)) and mode in ("r", "rt", "rb"):
            key = os.path.abspath(file).lstrip("/")
            if key in _RoomModules.sources:
                data = io.BytesIO(_RoomModules.sources[key].encode("utf-8"))
                data.name = key
                if mode == "rb":
                    return data
                return io.TextIOWrapper(data, encoding or "utf-8", errors, newline)
        return original(file, mode, buffering, encoding, errors, newline, closefd, opener)
    return read
builtins.open = _room_reader(builtins.open)
io.open = _room_reader(io.open)
__file__ = "/main.py"
exec(compile(${JSON.stringify(code)},"main.py","exec"),globals())`;
  }
  if (language === "ruby") {
    return `module Kernel
  ROOM_FILES = {${rest.map(([p, s]) => literal(p) + "=>" + literal(s)).join(",")}}
  alias original_require require
  def require(path)
    key = path.delete_prefix("./")
    key += ".rb" unless key.end_with?(".rb")
    return original_require(path) unless ROOM_FILES.key?(key)
    return false if $LOADED_FEATURES.include?(key)
    $LOADED_FEATURES << key
    eval(ROOM_FILES[key], TOPLEVEL_BINDING, "/"+key)
    true
  end
  def require_relative(path)
    dir = File.dirname(caller_locations(1,1).first.path)
    require File.expand_path(path,dir).delete_prefix("/")
  end
end
require "stringio"
module RoomFileReader
  def room_source(path)
    Kernel::ROOM_FILES[File.expand_path(path).delete_prefix("/")]
  end

  def read(path, *args, **options)
    source = room_source(path)
    return super unless source
    data = StringIO.new(source.dup, "r")
    data.seek(args[1]) if args[1]
    result = data.read(args[0])
    result&.force_encoding(options[:encoding]) if options[:encoding]
    result
  end

  def binread(path, *args)
    return super unless room_source(path)
    read(path, *args)&.b
  end

  def open(path, mode = "r", *args, **options, &block)
    source = room_source(path)
    return super unless source && ["r", "rb", "rt"].include?(mode)
    StringIO.open(source.dup, mode, &block)
  end

  def exist?(path)
    !!room_source(path) || super
  end

  def file?(path)
    !!room_source(path) || super
  end
end
File.singleton_class.prepend(RoomFileReader)
eval(${literal(code)},TOPLEVEL_BINDING,"/main.rb")`;
  }
  return `BEGIN {
  my %files = (${rest.map(([p, s]) => literal(p) + "=>" + literal(s)).join(",")});
  unshift @INC, sub {
    my $name = $_[1];
    return unless exists $files{$name};
    return \\$files{$name};
  };
}
${code}`;
}

// Keep the Wasm bundler off the ordinary script path.
export function esmMode(
  language: Language,
  entry: string,
  files: Sources,
  server: boolean,
) {
  if (!supportsEsm(language)) return;
  if (!server && /^\s*\/\/\s*@preview\b/.test(files[entry])) return "browser";
  if (
    !server &&
    Object.keys(files).length === 1 &&
    /(?:^|[;\n])\s*(?:import|export)\b/.test(files[entry])
  )
    return "script";
  if (hasImportMap(files)) return server ? "server" : "script";
  for (const [path, text] of Object.entries(files)) {
    if (/\.[jt]sx$/.test(path)) return server ? "server" : "script";
    if (!/\.[jt]s$|\.mjs$/.test(path)) continue;
    if (/\b(?:from\s*|import\s*\(?\s*)["'](?!\.|\/|node:|http["'])/.test(text))
      return server ? "server" : "script";
  }
}
