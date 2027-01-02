# Rendering & SSR (No Hydration)

Bite supports native server-side rendering (SSR) and forbids hydration.

Every route in a Bite site uses one of two clean modes:

1. **Pure SSR (zero JS, zero WASM):** The server renders HTML directly to bytes with `.blh` (`bite.HtmlOut`), renders a stateless `bite.View` with `bite.render_html`, or renders a mounted stateful app with `bite.render_app`. Browsers, search engines, and link previews receive the complete document on the first byte.
2. **Interactive WebAssembly (wholesale mount, zero hydration):** The server renders a complete Bite SSR page first (never an empty shell). When activated — either on a click (for example, an "Open interactive app" button) or on a direct interactive route — Bite downloads the `.wasm` module and mounts a fresh interactive DOM tree into `#root`, replacing the static HTML wholesale.

> **Why no hydration?**
> Hybrid SSR + hydration frameworks (such as Next.js, Nuxt, or SolidStart) must serialize state, embed hydration markers, download the entire app bundle just to attach listeners, and reconcile server HTML with client code — creating hydration mismatch bugs and extra bundle size. Bite follows an **either-or** model closer to [Astro](https://docs.astro.build) static HTML plus independent interactive roots, except both sides are written in Blood using the same `.blh` templates.

## Choose how to render

| You have | Use |
|---|---|
| HTML that only the server renders | A `.blh` function that takes `mut out: bite.HtmlOut` |
| One stateless template that the browser app and the server share | `@blh_stream(name)` |
| A stateless `bite.View` value | `bite.render_html` |
| A full app with state | `bite.render_app` |

## Direct-to-bytes `.blh` SSR (`bite.HtmlOut`)

For high-throughput server pages and large tables, write a `.blh` function that takes `mut out: bite.HtmlOut`:

```blood
// Orders.blh
namespace shop

pub fn write_orders(mut out: bite.HtmlOut, rows: [Order], notice_html: str) {
    out.doctype()
    <html lang="en">
    <head><title>Orders</title></head>
    <body>
      <table class="orders">
        <tbody>
          <for o in rows>
            <tr class:is-open={!o.paid}>
              <td>{o.id}</td>
              <td>{o.customer}</td>
              <td>{o.cents}</td>
            </tr>
          </for>
        </tbody>
      </table>
      <div class="notice">{@html notice_html}</div>
    </body>
    </html>
}

pub fn render_orders_page(rows: [Order], notice_html: str) -> str {
    let out = bite.HtmlOut.with_capacity(4096u64)
    write_orders(mut out, rows, notice_html)
    bite.HtmlOut.into_str(move out)
}
```

At build time, Bite compiles every `.blh` function with a `mut <name>: bite.HtmlOut` parameter straight into coalesced byte-buffer writes and native Blood `for`/`if`/`match` loops — with zero `View` or `Hole` allocations, zero hydration markers, and the exact same HTML5 escaping, URL validation, ARIA boolean handling, and form-control rules as `bite.render_html`.

Inside a `mut out: bite.HtmlOut` function, call helper writers directly inside braces:

```html
<div class="Page">
  {write_header(mut out, title)}
  <main>{write_rows(mut out, rows)}</main>
</div>
```

Because the difference is explicit in Blood function types — app components return `bite.View`, while HTML writers take `mut out: bite.HtmlOut` — there are no hidden file directives and no viral client/server import boundaries. Pure WebAssembly apps never pay for `HtmlOut` (`+0 B` WASM).

## Sharing one `.blh` template across client and server (`@blh_stream`)

When you want to render the same stateless `.blh` template both as a `bite.View` (in the browser or in `bite.render_html`) and directly to bytes on the server, add `@blh_stream(stream_name)`:

```blood
@blh_stream(write_order_row)
pub fn order_row(id: u64, customer: str, paid: bool) -> bite.View {
    <tr class:is-open={!paid}>
      <td>{id}</td>
      <td>{customer}</td>
    </tr>
}
```

Bite keeps `order_row(...) -> bite.View` untouched for client builds (zero extra WASM bytes) and generates a line-aligned companion `write_order_row(mut _blh_out: bite.HtmlOut, id: u64, customer: str, paid: bool)` for fast server streaming. Same-file calls to other `@blh_stream` helpers rewrite automatically to direct `HtmlOut` calls.

In paired benchmarks against [`blood-web`](https://github.com/anomalyco/blood-web) rendering identical HTML, direct `.blh` SSR (`bite.HtmlOut` and `@blh_stream`) runs **73.9% faster** on a 1,000-row table (`76.2 us` vs `292.2 us`) and **76.7% faster** on a 100-row table (`7.1 us` vs `30.5 us`), while producing byte-for-byte identical output to `bite.render_html`.

## Rendering views with `bite.render_html`

Use `bite.render_html` when you already have a stateless `bite.View` value (from `.blh` or `bite.html`):

```blood
fn article_view(title: str, is_featured: bool, items: [str]) -> bite.View {
    <main class="Article" class:featured={is_featured}>
      <h1>{title}</h1>
      <for item in items>
        <p>{item}</p>
      </for>
    </main>
}

let html = bite.render_html(article_view(title, featured, items))?
```

`bite.render_html` runs the exact same directive rules as `host/bite.js` (`class:`, `style:`, `prop:checked`, `prop:disabled`, `prop:value` on `<input>`, `<textarea>`, and `<select>`), escapes all text and attributes, omits `on:*` and `DomRef`, and emits zero hydration markers.

## Rendering stateful apps with `bite.render_app`

When you want to server-render a full stateful application (with `Signal<T>`, `Collection<T>`, `Memo<T>`, keyed `<for>` loops, and settled `Loading` and `Errored` fallbacks), call `bite.render_app`:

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
            html: render_home_page(),
            markdown: home_md,
        },
    ],
    missing_html: render_not_found_page(),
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
head.use_head(<meta property="og:site_name" content="My Site">)
head.use_head(<>
  <title>Guide - My Site</title>
  <meta name="description" content="How to build with Bite.">
  <meta property="og:title" content="Guide">
  <link rel="canonical" href="https://example.com/guide">
</>)
```

Write `{out.head(head)}` inside a `mut out: bite.HtmlOut` layout, or `{head.view()}` inside a `bite.View` layout. Later `use_head` calls replace earlier tags with the same identity (such as `<title>`, `<meta name="description">`, or `<link rel="canonical">`).

- **Stateful SSR apps:** Call `bite.render_app_with_head(app, url, mut head)` to collect any `ctx.use_head(...)` calls from mounted components.
- **Running WASM apps:** Call `ctx.use_head(...)` inside a component to update the browser tab title when views change.
- **Serverless apps:** Set `head = "head.html"` in `bite.toml` and list `app.webmanifest` and PNG icons in `files`. Bite injects your `<head>` fragment (expanding `{{app.base}}`) while keeping automatic CSS, WASM boot, and HMR. See the [Head & use_head reference](/docs/reference/head).
