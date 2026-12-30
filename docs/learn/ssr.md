# Rendering & SSR (No Hydration)

Bite supports full native server-side rendering (SSR) — and deliberately **forbids hydration**.

Every route in a Bite site uses one of two clean modes:

1. **Pure SSR (zero JS, zero WASM):** The server renders your Bite components natively to complete HTML with `bite.render_html` or `bite.render_app`. Browsers, Googlebot, and link previews receive the entire document on the first byte.
2. **Interactive WebAssembly (wholesale mount, zero hydration):** The server renders a complete Bite SSR page first (never an empty shell). When activated — either on tap (for example, an "Open interactive app" button) or on a direct interactive deep link — Bite downloads the `.wasm` module and mounts a fresh interactive DOM tree into `#root`, replacing the static HTML wholesale.

> **Why no hydration?**
> Hybrid SSR + hydration frameworks (such as Next.js, Nuxt, or SolidStart) must serialize state, embed hydration markers, download the entire app bundle just to attach listeners, and reconcile server HTML with client code — creating hydration mismatch bugs and extra bundle size. Bite follows an **either-or** model closer to [Astro](https://docs.astro.build) static HTML plus independent interactive roots, except both sides are written in Blood using the same `bite.html` templates.

## Rendering views with `bite.render_html`

Use `bite.render_html` for stateless views, layouts, landing pages, documentation, and lists built with `bite.each_view`:

```blood
let view = bite.html"""
<!doctype html>
<html lang="en">
<head><title>${title}</title></head>
<body>
  <main class="Article" class:featured=${is_featured}>
    <h1>${title}</h1>
    ${bite.each_view(items, { item => bite.html"<p>${item}</p>" })}
  </main>
</body>
</html>
"""
let html = bite.render_html(view)?
```

`bite.render_html` runs the exact same directive semantics as `host/bite.js` (`class:`, `style:`, `prop:checked`, `prop:disabled`, `prop:value` on `<input>`, `<textarea>`, and `<select>`), escapes all text and attributes, omits `on:*` / `DomRef` / `Behavior`, and emits zero hydration markers.

## Rendering stateful apps with `bite.render_app`

When you want to server-render a full `Ui<N>` application (with `Cell<T>`, `Store<T>`, `Memo<T>`, `bite.each`, `Context<T>`, and settled `Boundary` fallbacks), call `bite.render_app`:

```blood
let app = MyApp.with_server_data(rows)
let html = bite.render_app<MyApp, Node>(app, Node.Root, "/board")?
```

`bite.render_app` mounts the app synchronously inside a native `Runtime`, resolves all child owners and boundaries, and serializes the resulting tree to clean HTML. It never runs boot messages or browser commands.

## Rendering Markdown documents with `bite.render_markdown_doc`

For guides, changelogs, and documentation sites (including `bite.kissa.dev` itself), `bite.render_markdown_doc` and `bite.render_markdown_doc_linked` convert Markdown directly into safe semantic HTML plus an extracted table of contents (`MarkdownHeading`), with link rewriting and zero raw HTML pass-through.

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

`bite.server` automatically serves:
- Identical complete HTML to browsers and crawlers with `Vary: Accept`.
- Real HTTP `404` status with `missing_html` for unknown routes.
- `/robots.txt` and `/sitemap.xml` generated from indexable `PublicPage` entries.
- `/llms.txt` and `Accept: text/markdown` responses for agents without duplicating H1 headings.

For request-dependent SSR routes inside `AppRoutes`, return `bite.server.html_page_response`.
