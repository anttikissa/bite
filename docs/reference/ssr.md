# Native SSR

Server-side HTML and Markdown document rendering in `pkg/bite`, compiled natively on the server with zero browser dependencies, zero hydration markers, and zero extra bytes in client WASM builds.

> **Strictly no hydration:** Bite never emits hydration comments, instance IDs, or serialized state payloads into HTML. Pages are either pure server-rendered HTML or independent interactive WebAssembly apps that mount fresh into `#root`.

## Type signature

```blood
pub struct RenderError { pub message: str }

pub fn render_html(view: View) -> str fails { RenderError }
pub fn render_app<S: Ui<N>, N: bind.Pack>(app: S, root: N, url: str) -> str fails { RenderError }

pub struct MarkdownHeading { pub level: u8, pub id: str, pub text: str }
pub struct MarkdownDoc { pub html: str, pub headings: Vec<MarkdownHeading> }

pub fn render_markdown_doc(md: str, rewrite_url: str -> str) -> MarkdownDoc
pub fn render_markdown_doc_linked(
    md: str,
    rewrite_url: str -> str,
    code_link: str -> str
) -> MarkdownDoc
```

## Functions

- `bite.render_html(view)` — renders a stateless `View` (including nested `View`s and `bite.each_view` lists) straight to escaped HTML. Fails with `RenderError` if `view` contains stateful child owners (`bite.each`, `bite.child`), `bite.portal`, or `Boundary` (use `bite.render_app` for those).
- `bite.render_app(app, root, url)` — mounts an initialized `Ui<N>` application synchronously inside a native `Runtime` with `cx.url()` set to `url`, resolves all child owners, `Context<T>`, `Memo<T>`, and `Boundary` states, and serializes the rendered tree to clean HTML. Never executes boot messages, timers, or network commands.
- `bite.render_markdown_doc(md, rewrite_url)` — converts a Markdown document (headings with stable slug IDs, paragraphs, blockquotes, nested lists, fenced code blocks, horizontal rules, and aligned GFM tables) into safe semantic HTML plus an extracted `headings` list for a table of contents. Raw HTML inside Markdown is escaped, never passed through.
- `bite.render_markdown_doc_linked(md, rewrite_url, code_link)` — same as `render_markdown_doc`, and wraps matching inline code spans in `<a class="ref-pill" href="..."><code>...</code></a>` whenever `code_link(token)` returns a safe URL.

## Directive parity with `host/bite.js`

- `class:` toggles merge cleanly with static and dynamic `class` attributes.
- `style:` declarations merge cleanly with static and dynamic `style` attributes.
- `prop:checked`, `prop:disabled`, `prop:selected`, `prop:readonly`, `prop:required`, and other standard boolean properties map to HTML attributes.
- `prop:value` maps to `<input value="...">`, `<textarea>...</textarea>` (preserving leading newlines), and `<option selected>` inside `<select>` (including options rendered by child components).
- `on:*`, `DomRef`, `DomRef.attach`, and `Behavior` are omitted cleanly.
- Partial attribute interpolations, dynamic `<script>`/`<style>` holes, unsupported `prop:*` names, unsettled `suspend()`/`failed()` outside a `Boundary`, and visible `bite.portal` targets return explicit `RenderError`s.

## Example

```blood
let html = bite.render_html(bite.html"""
<!doctype html>
<html lang="en">
<head><title>${title}</title></head>
<body>
  <main class="Page" class:dark=${dark}>
    <h1>${title}</h1>
    ${bite.each_view(items, { item => bite.html"<p>${item}</p>" })}
  </main>
</body>
</html>
""")?
```

## Related

- `PublicPage`, `bite.html`, `Ui<N>`, `Boundary`, `bite.each_view`
