# Styling & Full-Stack Server

Bite pairs explicit `bite.toml` project configuration and colocated component CSS with `pkg/bite.server`, a native HTTP/SSE server and worker supervisor built on [Blood's first-party `http` package](https://blood-lang.org).

## Colocated component CSS

Put the stylesheet beside the component, for example `TodoRow.blh` and `TodoRow.css`. This also works for plain `.blood` files.

When serving `<url>/styles.css`, `bite.server` starts with your optional base `css` stylesheet from `bite.toml`. It then traces every reachable `.blh` and `.blood` module from the app's `entry` and appends only the matching `.css` files. Unused components add zero bytes, with no bundler or manual list. In `bite dev`, saving a `.css` file updates the page immediately without resetting app state.

Bite bundles plain CSS without imposing a naming scheme or preprocessor. For example, you can scope a component's rules under its root class with native CSS nesting and `>` so rules do not leak into child components:

```css
.TodoRow {
  display: flex;
  align-items: center;
  gap: 10px;

  > .label {
    flex: 1;
  }

  &.done > .label {
    text-decoration: line-through;
    color: var(--muted);
  }
}
```

## Project wiring with `bite.toml`

Declare your server, optional background workers, app `[settings]`, and browser apps in `bite.toml`:

```toml
server = "myapp.server.main"
workers = "myapp.bots.main"

[settings]
bots = 50
reset_secs = 3600

[app]
entry = "myapp.client.root"
css = "client/styles.css"
js = "client/bridge.js"
```

- `bite dev`, `bite build`, and `bite serve` compile and supervise `server` and each worker as separate sibling binaries.
- Every supervised process receives `BITE_PORT`, a stable `BITE_WORKER_TOKEN`, and the absolute `BITE_CONFIG` path merged with your OS environment variables.
- Both `server` and `workers` read typed values from `[settings]` with `bite.server.settings(".")`. Editing `[settings]` in `bite dev` restarts affected processes immediately with no recompile.
- To run a program at set times, such as a nightly cleanup, add it to [`[cron]`](/docs/reference/server-config). `bite serve` starts it.

## Full-stack server with `bite.server`

A full-stack Bite server loads its `bite.toml` project with `bite.server.load_active_project(".")`, implements `AppRoutes` (including optional `access` checks for multi-app setups), and calls `bite.server.serve`:

```blood
layer MyRoutes: bite.server.AppRoutes needs { sql.Db, http.SseHub } {
    fn routes(mut b: http.RouterBuilder) fails { http.RouteConflict } {
        b.add(.Get, "/api/items", ROUTE_ITEMS)?
        b.add(.Get, "/api/events", ROUTE_EVENTS, http.RoutePolicy { route_kind: .Sse })?
    }

    fn access(app_url: str, req: http.Request) -> bite.server.AppAccess {
        if app_url == "/admin" {
            if is_admin(req) { return .Private }
            return .Deny { response: http.Response.text(403u16, "Forbidden") }
        }
        .Public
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

- **Static & Brotli asset caching** with ETags and 304 Not Modified in prod.
- **Access control (`AppRoutes.access`)** running before caches, 304, Markdown negotiation, and proxies, failing closed on non-root apps and sending `Cache-Control: private, no-store` on private responses.
- **Live HMR (`/__hmr`)** in dev driven by entry-based tracing over `.blh`, `.blood`, and `.css` files.
- **SSR `PublicPage` routing**, `robots.txt`, `sitemap.xml`, `/llms.txt`, `Accept: text/markdown`, and real 404 pages.
- **Reverse proxies (`ProxyRule`)** and **sibling process supervision (`ProcessSpec`)** with crash backoff and reverse-order clean shutdown. On macOS and Linux, the processes also stop if the supervising server crashes or is killed by force.

## Next steps

- Read the full [`bite.toml` & `Config` reference](/docs/reference/server-config) and [`AppRoutes` & `AppAccess` reference](/docs/reference/server-routes).
- Read end-to-end patterns in [Recipes & Patterns](/recipes).
- Inspect measured performance data in [Benchmarks](/benchmarks).
