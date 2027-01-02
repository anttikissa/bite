# Rendering & SSR (No Hydration)

Bite supports full native server-side rendering (SSR) — and deliberately **forbids hydration**.

Every route in a Bite site uses one of two clean modes:

1. **Pure SSR (zero JS, zero WASM):** The server renders your Bite components natively to complete HTML with `bite.render_html` or `bite.render_app`. Browsers, Googlebot, and link previews receive the entire document on the first byte.
2. **Interactive WebAssembly (wholesale mount, zero hydration):** The server renders a complete Bite SSR page first (never an empty shell). When activated — either on tap (for example, an "Open interactive app" button) or on a direct interactive deep link — Bite downloads the `.wasm` module and mounts a fresh interactive DOM tree into `#root`, replacing the static HTML wholesale.

> **Why no hydration?**
> Hybrid SSR + hydration frameworks (such as Next.js, Nuxt, or SolidStart) must serialize state, embed hydration markers, download the entire app bundle just to attach listeners, and reconcile server HTML with client code — creating hydration mismatch bugs and extra bundle size. Bite follows an **either-or** model closer to [Astro](https://docs.astro.build) static HTML plus independent interactive roots, except both sides are written in Blood using the same `bite.html` templates.

## Streaming HTML directly to bytes

For high-throughput server routes and large tables, stream HTML directly into a single byte buffer with `bite.render_page_bytes` or `bite.render_stream`. You can emit elements through `HtmlWriter` or write HTML template strings with `bite.ssr"..."`:

```blood
let body = bite.render_page_bytes("Orders") { w =>
    w.el("table", "orders") { w =>
        w.el("tbody") { w =>
            for o in rows {
                w.el("tr", if o.paid { "" } else { "is-open" }) { w =>
                    w.text_el("td", o.id)
                    w.text_el("td", o.customer)
                    w.text_el("td", o.cents)
                }
            }
        }
    }
}
```

Both `HtmlWriter` and `bite.ssr"..."` escape text and attributes, block unsafe `on*` and `srcdoc` attributes, sanitize URLs, and emit zero hydration markers.

## Rendering views with `bite.render_html`

Use `bite.render_html` for stateless views, layouts, landing pages, documentation, and lists built with `bite.for_each_view`:

```blood
let view = bite.html"""
<!doctype html>
<html lang="en">
<head><title>${title}</title></head>
<body>
  <main class="Article" class:featured=${is_featured}>
    <h1>${title}</h1>
    ${bite.for_each_view(items, { item => bite.html"<p>${item}</p>" })}
  </main>
</body>
</html>
"""
let html = bite.render_html(view)?
```

`bite.render_html` runs the exact same directive semantics as `host/bite.js` (`class:`, `style:`, `prop:checked`, `prop:disabled`, `prop:value` on `<input>`, `<textarea>`, and `<select>`), escapes all text and attributes, omits `on:*` / `DomRef`, and emits zero hydration markers.

## Rendering stateful apps with `bite.render_app`

When you want to server-render a full application (with `Signal<T>`, `Collection<T>`, `Memo<T>`, `bite.for_each`, and settled `Loading` and `Errored` fallbacks), call `bite.render_app`:

```blood
let app = MyApp.with_server_data(rows)
let html = bite.render_app<MyApp>(app, "/board")?
```

`bite.render_app` mounts the app synchronously inside a native `Runtime`, resolves all child owners and boundaries, and serializes the resulting tree to clean HTML. It never runs the `boot` event handler or browser commands.

## Serving SSR pages with `bite.server`

Attach complete rendered HTML documents to `PublicPage.html` and `Config.missing_html`:

```blood
let cfg = bite.server.Config {
    public_origin: "https://example.com",
    pages: [
        bite.server.PublicPage {
            path: "/",
            title: "My Site",
            description: "Fast native Blood SSR.",
            html: bite.render_html(view_home())?,
            markdown: home_md,
        },
    ],
    missing_html: bite.render_html(view_not_found())?,
}
```

To publish edits without restarting the server, set `html_file` or `markdown_file` on a [public page](/docs/reference/public-pages). Replace the file when the new document is ready. The next request reads the new content.

`bite.server` automatically serves:
- Identical complete HTML to browsers and crawlers with `Vary: Accept`.
- Real HTTP `404` status with `missing_html` for unknown routes.
- `/robots.txt` and `/sitemap.xml` generated from indexable `PublicPage` entries.
- `/llms.txt` and `Accept: text/markdown` responses for agents without duplicating H1 headings.

For request-dependent SSR routes inside `AppRoutes`, return `bite.server.html_page_response`.

## Managing `<head>` tags, link previews, and Home Screen icons

Use `bite.Head` when your outer layout renders `<html>` and individual routes decide their own `<title>`, description, Open Graph cards, canonical URL, or manifest:

```blood
let head = bite.Head.new()
head.use_head(bite.html"<meta property=\"og:site_name\" content=\"My Site\">")
head.use_head(bite.html"""
  <title>Guide — My Site</title>
  <meta name="description" content="How to build with Bite.">
  <meta property="og:title" content="Guide">
  <link rel="canonical" href="https://example.com/guide">
""")
```

Render `${head.view()}` inside `<head>`. Later `use_head` calls replace earlier tags with the same identity (such as `<title>`, `<meta name="description">`, or `<link rel="canonical">`).

- **Stateful SSR apps:** Call `bite.render_app_with_head(app, url, mut head)` to collect any `ctx.use_head(...)` calls from mounted components.
- **Running WASM apps:** Call `ctx.use_head(...)` inside a component to update the browser tab title when views change.
- **Serverless apps:** Set `head = "head.html"` in `bite.toml` and list `app.webmanifest` and PNG icons in `files`. Bite injects your `<head>` fragment (expanding `{{app.base}}`) while keeping automatic CSS, WASM boot, and HMR. See the [Head & use_head reference](/docs/reference/head).
