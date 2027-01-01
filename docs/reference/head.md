# Head & use_head

Manage `<title>`, `<meta>`, `<link>`, `<style>`, `<script>`, and `<base>` tags across server-rendered layouts, nested routes, running WebAssembly apps, and serverless `bite.toml` apps.

> **Same deduping rules everywhere:** Bite uses Solid 2's `useHead` identity rules on both server and client. Later groups override earlier groups for the same tag identity, repeated tags inside one `use_head` call stay together (such as multiple `og:image` tags), and removing a component restores the previous tags.

## Type signature

```blood
namespace bite

pub struct HeadTag {
    pub tag: str
    pub attrs: Vec<(str, str)>
    pub text: str = ""
    pub key: str = ""
}

pub struct Head { ... }

pub fn Head.new() -> Head
pub fn Head.use_head(mut h: Head, view: View)
pub fn Head.use_head_html(mut h: Head, html: str)
pub fn Head.use_head_tags(mut h: Head, tags: Vec<HeadTag>)
pub fn Head.merge(mut h: Head, other: Head)
pub fn Head.resolved(h: Head) -> Vec<HeadTag>
pub fn Head.render_html(h: Head) -> str
pub fn Head.view(h: Head) -> View

pub fn Cx.use_head(mut ctx: Cx, view: View)
pub fn Cx.use_head_tags(mut ctx: Cx, tags: Vec<HeadTag>)
```

## Deduplication rules

- `<title>`, `<base>`, and `<meta charset>` are singletons. The last active tag wins.
- `<meta>` tags match by `name`, `property`, or `http-equiv` (plus `media` when present).
- `<link rel="canonical">` and `<link rel="manifest">` replace earlier links with the same `rel`.
- Icon links (`icon`, `shortcut icon`, `apple-touch-icon`) match by `rel`, `sizes`, and `type`.
- Other `<link>` tags match by `rel` and `href`.
- Set `data-key="name"` on any tag (except `<title>`) to define an explicit replacement identity. Bite strips `data-key` from the rendered HTML.
- Unsafe URLs (such as `javascript:`) and event attributes (`on*`) are dropped automatically. JSON `<script>` bodies escape `<` as `\u003C`.

## Server-rendered layouts and nested routes

Create `bite.Head` high up in your document helper, register site defaults, pass `mut head` down into routes or components, and render `${head.view()}` inside `<head>`:

```blood
pub fn render_document(mut head: bite.Head, body: bite.View) -> str fails { bite.RenderError } {
    bite.render_html(bite.html"""
    <!doctype html>
    <html lang="en">
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
      ${head.view()}
    </head>
    <body>${body}</body>
    </html>
    """)?
}

pub fn render_article(title: str, desc: str, url: str) -> str fails { bite.RenderError } {
    let head = bite.Head.new()
    head.use_head(bite.html"""
      <meta property="og:site_name" content="My Blog">
      <link rel="icon" type="image/png" href="/icon.png">
    """)
    head.use_head(bite.html"""
      <title>${title} — My Blog</title>
      <meta name="description" content=${desc}>
      <link rel="canonical" href=${url}>
      <meta property="og:type" content="article">
      <meta property="og:title" content=${title}>
      <meta property="og:description" content=${desc}>
      <meta property="og:url" content=${url}>
    """)
    render_document(mut head, bite.html"<article><h1>${title}</h1></article>")?
}
```

For stateful SSR apps, call `bite.render_app_with_head(app, url, mut head)` to collect every `ctx.use_head(...)` registered during the render.

## Live updates in WebAssembly apps (`ctx.use_head`)

Inside a component, call `ctx.use_head` to keep the browser tab title or head tags synchronized with the active view:

```blood
let title = if is_dm { "${ch_name} — Snack" } else { "#${ch_name} — Snack" }
ctx.use_head(bite.html"<title>${title}</title>")
```

Bite preserves the initial server-rendered title as the fallback and restores it when the component unmounts or during hot reload. Because link-preview crawlers do not execute WebAssembly, always emit preview tags on the server or in `head.html`.

## Serverless apps and Home Screen (PWA) support

Apps without a custom Blood server can set `head = "head.html"` in `bite.toml`. Bite inserts that fragment into its generated page while keeping automatic CSS bundling, WASM preloading, JS bridge wiring, and dev HMR:

```toml
[app]
entry = "myapp.root"
head = "head.html"
files = ["app.webmanifest", "icon-180.png", "icon-192.png", "icon-512.png"]
```

```html
<title>My App</title>
<meta name="description" content="Short description for previews and search.">
<meta name="theme-color" content="#18191e">
<link rel="manifest" href="{{app.base}}/app.webmanifest">
<link rel="apple-touch-icon" sizes="180x180" href="{{app.base}}/icon-180.png">
```

`{{app.base}}` expands to `""` when `url = "/"` and `"/subpath"` when mounted at a subpath. Files ending in `.webmanifest` are served with `Content-Type: application/manifest+json; charset=utf-8`. Use relative URLs (`"id": "./"`, `"start_url": "./"`, `"scope": "./"`) inside `app.webmanifest` so the same manifest works at any mount path.

Do not set `apple-mobile-web-app-status-bar-style`: on iOS 26 and iPadOS 26, `black-translucent` causes a blurred top edge in Home Screen apps. Bite's default shell includes `<div class="status-strip" aria-hidden="true"></div>` first in `<body>`; in standalone WebKit, style it as a fixed 11 px strip at the top in your page background color with `background-clip: text` and keep page content below `env(safe-area-inset-top)`.

## Related

- `bite.render_html`, `bite.render_app_with_head`, `Cx`, `PublicPage`, `bite.toml`
