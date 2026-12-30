// Bundled as text and executed only inside the SpiderMonkey code context.
// A request is an interpreter turn, not a socket on the host.
class Headers {
  constructor(init = {}) {
    this.valuesByName = new Map();
    for (const [k, v] of init[Symbol.iterator] ? init : Object.entries(init))
      this.append(k, v);
  }
  get(k) {
    return this.valuesByName.get(k.toLowerCase()) ?? null;
  }
  set(k, v) {
    this.valuesByName.set(k.toLowerCase(), String(v));
  }
  has(k) {
    return this.valuesByName.has(k.toLowerCase());
  }
  delete(k) {
    this.valuesByName.delete(k.toLowerCase());
  }
  append(k, v) {
    this.set(k, this.has(k) ? this.get(k) + ", " + v : v);
  }
  entries() {
    return this.valuesByName.entries();
  }
  [Symbol.iterator]() {
    return this.entries();
  }
  forEach(fn) {
    for (const [k, v] of this) fn(v, k, this);
  }
}
class Body {
  constructor(body, headers) {
    this.body = body ?? "";
    this.headers = new Headers(headers);
  }
  async text() {
    return String(this.body);
  }
  async json() {
    return JSON.parse(await this.text());
  }
}
class Request extends Body {
  constructor(url, options = {}) {
    super(options.body, options.headers);
    this.url = String(url);
    this.method = options.method ?? "GET";
  }
}
class Response extends Body {
  constructor(body, options = {}) {
    super(body, options.headers);
    this.status = options.status ?? 200;
    this.ok = this.status >= 200 && this.status < 300;
  }
  static json(value, options = {}) {
    const res = new Response(JSON.stringify(value), options);
    if (!res.headers.has("content-type"))
      res.headers.set("content-type", "application/json");
    return res;
  }
}
class URLSearchParams {
  constructor(search = "") {
    const decode = (s) => decodeURIComponent(s.replace(/\+/g, " "));
    this.pairs = search
      .replace(/^\?/, "")
      .split("&")
      .filter(Boolean)
      .map((p) => {
        const [name, ...value] = p.split("=");
        return [decode(name), decode(value.join("="))];
      });
  }
  getAll(key) {
    return this.pairs.filter(([k]) => key === k).map(([, v]) => v);
  }
  get(key) {
    return this.getAll(key)[0] ?? null;
  }
  has(key) {
    return this.get(key) !== null;
  }
  [Symbol.iterator]() {
    return this.pairs[Symbol.iterator]();
  }
}
class URL {
  constructor(input) {
    const [, origin, protocol, host, pathname, search] = String(input).match(
      /^((https?:)\/\/([^/]+))([^?]*)(.*)$/,
    );
    Object.assign(this, {
      href: String(input),
      origin,
      protocol,
      host,
      pathname,
      search,
      searchParams: new URLSearchParams(search),
    });
  }
  toString() {
    return this.href;
  }
}
Object.assign(globalThis, { URL, URLSearchParams, Headers, Request, Response });
let listener;
const http = {
  createServer(handler) {
    return {
      listen(port, ...args) {
        if (Number(port) !== Number(process.env.PORT))
          throw new Error("Listen on process.env.PORT");
        listener = handler;
        if (typeof args.at(-1) === "function") args.at(-1)();
        return this;
      },
    };
  },
};
async function nodeRequest(request) {
  const url = new URL(request.url);
  const req = {
    method: request.method,
    url: url.pathname + url.search,
    headers: Object.fromEntries(request.headers),
    async *[Symbol.asyncIterator]() {
      if (request.body) yield request.body;
    },
    on(event, callback) {
      if (event === "data" && request.body) callback(request.body);
      if (event === "end") callback();
      return this;
    },
  };
  let body = "",
    done = false;
  const headers = new Headers();
  const res = {
    statusCode: 200,
    setHeader(k, v) {
      headers.set(k, v);
      return this;
    },
    getHeader(k) {
      return headers.get(k);
    },
    writeHead(status, values) {
      this.statusCode = status;
      for (const [k, v] of Object.entries(values ?? {})) headers.set(k, v);
      return this;
    },
    write(chunk) {
      body += chunk;
      return true;
    },
    end(chunk) {
      body += chunk ?? "";
      done = true;
      return this;
    },
  };
  await listener(req, res);
  if (!done) throw new Error("Missing res.end()");
  return new Response(body, { status: res.statusCode, headers });
}
function register(exports) {
  const app = exports.default ?? exports;
  const handler = listener
    ? nodeRequest
    : typeof app === "function"
      ? app
      : app.fetch?.bind(app);
  if (typeof handler !== "function")
    throw new Error("Export a fetch handler or listen on process.env.PORT.");
  globalThis.__serve = async (input) => {
    const response = await handler(new Request(input.url, input), process.env);
    if (!(response instanceof Response)) throw new Error("Expected a Response");
    return {
      status: response.status,
      headers: Object.fromEntries(response.headers),
      body: await response.text(),
    };
  };
}
