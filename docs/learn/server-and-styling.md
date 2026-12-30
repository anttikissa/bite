# Styling & Full-Stack Server

Bite pairs a strict, zero-config CSS methodology with `pkg/bite.server`, a production-ready HTTP/SSE server built on [Blood's first-party `http` package](https://blood-lang.org).

## Component & CSS methodology

Every UI component lives as a pair of colocated files: `<Name>.blood` and `<Name>.css`.

- Give the component's root element a PascalCase class matching its name (`.TodoRow`, `.Sidebar`, `.Composer`).
- Use lowercase names for internal parts and state modifiers (`.title`, `.actions`, `.active`, `.compact`).
- Scope all component rules with native CSS nesting inside `.Name { ... }`.
- Never use BEM prefixes (`TodoRow-title`) or utility-class frameworks.

```css
@layer components {
  .TodoRow {
    display: flex;
    align-items: center;
    gap: 10px;

    & .label {
      flex: 1;
    }

    &.done .label {
      text-decoration: line-through;
      color: var(--muted);
    }
  }
}
```

At dev and prod runtime, `bite.server` traces every reachable `.blood` module from your client entry point and bundles only the colocated `.css` files actually used — automatic CSS tree-shaking with zero bundler setup.

## Full-stack server with `bite.server`

A full-stack Bite server composes `AppRoutes`, `http.SseHub`, `Config`, and `bite.server.serve`:

```blood
layer MyRoutes: bite.server.AppRoutes needs { sql.Db, http.SseHub } {
    fn routes(mut b: http.RouterBuilder) fails { http.RouteConflict } {
        b.add(.Get, "/api/items", ROUTE_ITEMS)?
        b.add(.Get, "/api/events", ROUTE_EVENTS, http.RoutePolicy { route_kind: .Sse })?
    }

    fn handle(meta: http.RequestMeta, mut req: http.Request, _body: http.CompletedBody) -> http.Outcome {
        // Answer JSON, SSE, or dynamic Bite SSR HTML pages
        ...
    }

    fn pull(_meta: http.RequestMeta, _flight: http.FlightId, mut _out: std.bytes.Bytes) -> http.PullStep {
        http.PullStep.Done
    }
    fn on_tick(_now_ms: u64) {}
    fn on_close(_meta: http.RequestMeta, _reason: http.StreamCloseReason) {}
}
```

`bite.server.serve` provides out of the box:

- **Static & Brotli asset caching** with ETags and `304 Not Modified` in prod.
- **Live HMR** (`/__hmr`) in dev watching `.blood` and `.css` files.
- **SSR `PublicPage` routing**, `robots.txt`, `sitemap.xml`, `/llms.txt`, `Accept: text/markdown`, and real 404 pages.
- **Reverse proxies** (`ProxyRule`) and **child process supervision** (`ProcessSpec`) with exponential backoff.
- **Zero-import WASM verification** (`check_wasm_bytes`) so freestanding builds never accidentally pull in WASI or JS imports.

## Next steps

- Browse every single API in the [Reference](/docs/reference).
- Read end-to-end patterns in [Recipes & Patterns](/recipes).
- Inspect measured performance data in [Benchmarks](/benchmarks).
