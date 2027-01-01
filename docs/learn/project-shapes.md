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
entry = "myapp.client.root"
css = "client/styles.css"
js = "client/bridge.js"
```

- `bite dev` builds and supervises `server` and each worker as independent sibling processes. Editing server code restarts only `server`; editing worker code restarts only that worker; editing client code hot-reloads WASM without restarting either. When `bite dev` or `bite serve` ends, the server and all workers stop. On macOS and Linux, they also stop after a crash or a forced kill of Bite.
- Editing `[settings]` in `bite.toml` restarts affected processes immediately with no recompile.
- To run a program at set times, such as a nightly cleanup, add it to [`[cron]`](/docs/reference/server-config). `bite serve` starts it.
- `server` and `workers` read `[settings]` from `bite.toml` via `bite.server.settings(".")`, and receive `BITE_PORT`, `BITE_WORKER_TOKEN`, and `BITE_CONFIG` in the environment.

For apps with multiple independent browser bundles (such as a public app and an `/admin` panel), use `[apps.<name>]`:

```toml
server = "myapp.server.main"

[apps.main]
entry = "myapp.client.root"
css = "client/styles.css"

[apps.admin]
url = "/admin"
entry = "myapp.admin.main"
```

Gate non-root apps in server code by implementing `AppRoutes.access(app_url, req)`. Non-root apps fail closed with HTTP 403 unless `access` allows the request. The check covers the app's page, WASM, CSS and JS, so a visitor who is not logged in as an admin cannot download the `/admin` app. Your API routes must still check permissions themselves.

### Several apps as code splitting

Several apps are also the way to split a large site today. [Conduit](/conduit) loads separate WASM for its article list, article page and editor ([source and notes](https://github.com/anttikissa/bite/tree/main/examples/conduit)).

- **They are separate apps.** Each one has its own memory and contains everything it needs, including its own copy of Bite. Conduit's home page is 59 KB instead of 71 KB, but the home page and an article together are 121 KB. Split when a part is large and most visitors never open it.
- **A link to another app loads a new page.** The first app is closed before the second one starts, so signals and collections do not move between them. Pass data through the address, `localStorage`, IndexedDB or your server.
- **Messages need two open apps.** `BroadcastChannel` can connect apps in two tabs through your own JS file. It cannot carry data to the next page.

We want to split one app into parts that share memory. That is not simple with WebAssembly, and it can take a while.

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
