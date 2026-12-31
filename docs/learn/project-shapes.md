# Project shapes

Bite uses an explicit `bite.toml` file in your project root. You can place your Blood, CSS, HTML, and JS files in any folders you choose.

## 1. Full-stack app (UI + server + workers)

Best for apps with databases, authentication, HTTP APIs, live SSE streams, or background workers (such as [Snack](/snack), [Auth & Devices](/auth), and [Sigma](/sigma/)).

```toml
server = "myapp.server.main"
workers = "myapp.bots.main"

[settings]
bots = 50
reset_secs = 3600

[app]
entry = "myapp.client.main"
css = "client/styles.css"
js = "client/bridge.js"
```

- `bite dev` builds and supervises `server` and each worker as independent sibling processes. Editing server code restarts only `server`; editing worker code restarts only that worker; editing client code hot-reloads WASM without restarting either.
- Editing `[settings]` in `bite.toml` restarts affected processes immediately with no recompile.
- `server` and `workers` read `[settings]` from `bite.toml` via `bite.server.settings(".")`, and receive `BITE_PORT`, `BITE_WORKER_TOKEN`, and `BITE_CONFIG` in the environment.

For apps with multiple independent browser bundles (such as a public app and an `/admin` panel), use `[apps.<name>]`:

```toml
server = "myapp.server.main"

[apps.main]
entry = "myapp.client.main"
css = "client/styles.css"

[apps.admin]
url = "/admin"
entry = "myapp.admin.main"
```

Gate non-root apps in server code by implementing `AppRoutes.access(app_url, req)`. Non-root apps fail closed with HTTP 403 unless `access` allows the request.

## 2. Browser-only WASM demo

Best for standalone interactive tools, editors, synths, and benchmarks that need no backend. Omit `server` in `bite.toml` and Bite serves your app directly:

```toml
[app]
entry = "bite106.root"
js = "client/bridge.js"
files = ["client/worklet.js"]

[app.wasm.engine]
entry = "bite106_engine.root"
dir = "engine"
optimize = "speed"
```

Run `bite dev` to develop and `bite build` + `bite serve` to host.

## 3. Pure SSR site (zero JS, optional tap-to-launch WASM)

Best for documentation sites, marketing pages, blogs, and showcases like `bite.kissa.dev`. Render native Blood `bite.html` views to HTML strings with `bite.render_html` or `bite.render_app` and register them as `PublicPage` entries on `bite.server.Config`. Read [Rendering & SSR](/docs/concepts/ssr) for details.
