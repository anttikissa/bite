# PublicPage & Markdown

Registers public routes on `bite.server.Config` with native Bite SSR HTML, real HTTP 404s, `/robots.txt`, `/sitemap.xml`, `/llms.txt`, and automatic `Accept: text/markdown` content negotiation for AI agents.

> **One source of truth:** People, search crawlers, and link previews all receive the exact same complete HTML document. Agents sending `Accept: text/markdown` receive the page's clean Markdown with `Vary: Accept`. When a `"/"` page is registered, every HTML, Markdown, and 404 response also sends `Link: </llms.txt>; rel="service-doc"`.

## Type signature

```blood
namespace bite.server

pub struct PublicPage {
    pub path: str
    pub title: str
    pub description: str
    pub kind: str = "app"
    pub image: str = "/logo.png"
    pub aliases: Vec<str> = []
    pub subpaths: bool = false
    pub index: bool = true
    pub vars: Vec<(str, str)> = []
    pub markdown: str = ""
    pub html: str = ""
    pub html_file: str = ""
    pub markdown_file: str = ""
}

pub fn html_page_response(
    status: u16,
    page: PublicPage,
    cfg: Config,
    req: http.Request
) -> http.Response
```

## Fields

- `path` — canonical URL path (for example `"/"`, `"/docs"`, `"/todo"`).
- `title` / `description` / `image` — page metadata used in Markdown headers, link previews, and legacy `index.html` templates.
- `html` — complete server-rendered HTML document produced by `bite.render_html` or `bite.render_app`. When set, served directly with `Content-Type: text/html; charset=utf-8` and `Vary: Accept` (no `index.html` file needed).
- `markdown` — Markdown text served when a client requests `Accept: text/markdown` (and on `/llms.txt` for the `"/"` page). If `markdown` already begins with `# `, Bite emits it verbatim without adding a duplicate H1.
- `html_file` / `markdown_file` — paths to a complete HTML document and Markdown text. For pages in `Config.pages`, Bite reads the requested file on each request, including the home page Markdown for `/llms.txt`. Use absolute paths or paths relative to the server's working directory. If Bite cannot read a file, it uses the usual `html` or `markdown` behavior. `html_page_response` uses only the supplied text.
- `aliases` — alternative paths that serve this page while keeping `path` canonical.
- `subpaths` — when `true`, matches everything under `<path>/*` (useful for client-routed WASM apps like `/auth/*`).
- `index` — when `false`, excludes the page from `/sitemap.xml` and `/llms.txt` listings.

## Dynamic SSR pages (`html_page_response`)

For request-dependent SSR routes inside `AppRoutes` (such as `/posts/{slug}` fetched from SQLite), construct a `PublicPage` with its rendered `.html` and `.markdown` and return `bite.server.html_page_response(200u16, page, cfg, req)`. It applies the exact same `Accept: text/markdown` negotiation and `Vary: Accept` header automatically.

## Example

```blood
let docs_page = bite.server.PublicPage {
    path: "/docs",
    title: "Documentation — Bite",
    description: "Complete Bite documentation.",
    markdown: docs_md.clone(),
    html: render_docs_html(docs_md),
}
```

## Related

- `Config`, `bite.render_html`, `bite.render_app`, `AppRoutes`
