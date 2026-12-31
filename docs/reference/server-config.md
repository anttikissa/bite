# Config & serve

Core server configuration and entry points in `pkg/bite.server`, built on [Blood's first-party `http` package](https://blood-lang.org).

> **Zero JS runtime:** `pkg/bite.server` compiles to a standalone native Blood binary that idles around 2.8 MB RAM and handles tens of thousands of concurrent HTTP/SSE connections on a single core (see [Benchmarks](/benchmarks)).

## Type signature

```blood
namespace bite.server

pub struct WasmTarget {
    pub route: str
    pub file: str
    pub entry: str
    pub dir: str
    pub build_out: str
}

pub struct CssWatch {
    pub dir: str
    pub href: str
}

pub struct Config {
    pub prod: bool = false
    pub port: u16 = 4177u16
    pub max_conns: u64 = DEFAULT_MAX_CONNS
    pub root: str = "."
    pub app_name: str = ""
    pub client_entry: str = ""
    pub bite_js_fallback: str = "host/bite.js"
    pub index_html: str = ""
    pub styles_css: str = ""
    pub wasm_targets: Vec<WasmTarget> = []
    pub css_watches: Vec<CssWatch> = []
    pub shared_watch_dirs: Vec<str> = []
    pub proxies: Vec<ProxyRule> = []
    pub processes: Vec<ProcessSpec> = []
    pub enable_tick: bool = false
    pub watch_wasm: bool = true
    pub pages: Vec<PublicPage> = []
    pub missing_html: str = ""
    pub public_origin: str = ""
    pub build_id: str = ""
}

pub fn serve(move config: Config) needs {
    std.sys.Host,
    http.SseHub,
    AppRoutes,
} fails { std.sys.IoError, http.RouteConflict }

pub fn serve_static(move cfg: Config) needs {
    std.sys.Host,
} fails { std.sys.IoError, http.RouteConflict }
```

## Key fields

- `prod` — enables in-memory Brotli/ETag asset caching, `304 Not Modified`, and pre-minified `bite.min.js`; disables `/__hmr` file watching.
- `port` / `max_conns` — HTTP listener port and connection cap (defaults to `4177` and `32768`).
- `pages` / `missing_html` / `public_origin` — registers `PublicPage` SSR documents, 404 page, `/robots.txt`, `/sitemap.xml`, `/llms.txt`, and `Accept: text/markdown`.
- `proxies` / `processes` — reverse proxy rules (`ProxyRule`) and supervised background binaries (`ProcessSpec`).
- `build_id` — cache-busting version tag embedded in WASM URLs (auto-populated if left empty; set it before rendering SSR documents when referencing `?v=<build_id>`).

## Built-in routes

`BiteExchange` serves `/`, `/bite.js`, `/bite-web.js`, `/bite-audio-worklet.js`, `/logo.png`, `/__hmr` (dev SSE), `/app.wasm`, `/styles.css` (tree-shaken colocated CSS bundle), `/bridge.js`, `/client/{file}`, your `AppRoutes`, any `ProxyRule` prefixes, and the `PublicPage` / SPA fallback.

## Example

```blood
let cfg = bite.server.Config {
    prod: is_prod,
    port: 4177u16,
    root: ".",
    app_name: "MyApp",
    client_entry: "myapp.client.main",
    public_origin: "https://example.com",
    pages: my_ssr_pages,
    missing_html: my_404_html,
}
provide { http.SseHub.Memory(sse_cfg), MyRoutes } {
    bite.server.serve(move cfg)?
}
```

## Related

- `PublicPage`, `AppRoutes`, `bite.render_html`, `ProxyRule`, `ProcessSpec`
