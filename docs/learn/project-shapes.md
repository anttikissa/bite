# Project shapes

Bite supports three clean project shapes using the same Blood packages and templates. Pick the smallest shape that fits what you are building.

## 1. Client-only WASM app

Best for interactive tools, calculators, editors, canvases, games, and dashboards that do not need a custom backend.

```text
myapp/
  package.blood          # deps: [bite], ffi: Ffi { symbols: ["bite_*"] }
  client/
    main.blood           # Ui<Node> + Host WASM exports
    styles.css           # Base CSS tokens and layout
    components/
      Row.blood          # Component view function
      Row.css            # Colocated scoped CSS for .Row
```

Run `bite dev` to develop and `bite build` + `bite serve` to host. Bite serves a clean default HTML page, or uses your own `index.html` when present.

## 2. Full-stack app (client + server in one package)

Best for apps with databases, authentication, HTTP APIs, live SSE streaming, or background workers (such as [Snack](/snack) and [Auth & Devices](/auth)).

```text
myapp/
  package.blood          # entry: "myapp.server.main", deps: [bite, bite.server, http, sql.sqlite]
  common/
    wire.blood           # Shared structs packed between server and client
  client/
    main.blood           # Compiled to WASM (myapp.client.main)
    styles.css
    components/
  routes/
    api/                 # HTTP and SSE endpoints using Blood's http package
  server/
    main.blood           # Calls bite.server.serve(...) with AppRoutes + SQLite
```

In a full-stack app, `bite dev` compiles both the WASM client and the native server binary, restarts the server on server edits, and hot-reloads the WASM client on client edits while keeping client state intact.

See [Styling & Full-Stack Server](/docs/concepts/server-and-styling) and `AppRoutes` for details.

## 3. Pure SSR site (zero JS, optional tap-to-launch WASM)

Best for documentation sites, marketing pages, blogs, and showcases like `bite.kissa.dev` itself.

```text
mysite/
  package.blood          # entry: "mysite.main", deps: [bite, bite.server, http]
  site/
    Document.blood       # Shared <!doctype html> Bite view
    Landing.blood        # Pure SSR homepage rendered with bite.render_html
    DocPage.blood        # Markdown docs rendered with bite.render_markdown_doc
  main.blood             # Registers PublicPage entries with .html and calls bite.server.serve
```

Pure SSR pages render native Blood `bite.html` views directly to HTML strings with `bite.render_html` or `bite.render_app`. They ship zero JavaScript and zero WebAssembly to browsers and search engines.

If part of your site includes interactive apps, those routes serve a complete SSR page and load their WASM module only when activated, replacing `#root` wholesale with no hydration. Read [Rendering & SSR](/docs/concepts/ssr) for the full design.
