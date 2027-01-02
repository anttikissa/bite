# Native SSR

Server-side HTML rendering in `pkg/bite`, compiled natively on the server with zero browser dependencies, zero hydration markers, and zero extra bytes in client WASM builds.

> **Strictly no hydration:** Bite never emits hydration comments, instance IDs, or serialized state payloads into HTML. Pages are either pure server-rendered HTML or independent interactive WebAssembly apps that mount fresh into `#root`.

## Type signature

```blood
pub struct RenderError { pub message: str }

// Direct-to-bytes streaming SSR
pub struct HtmlWriter
pub struct SsrHtml

pub fn render_stream(body: (mut HtmlWriter) -> ()) -> str
pub fn render_stream_bytes(body: (mut HtmlWriter) -> ()) -> Vec<u8>
pub fn render_page(title: str, head: Head = Head.new(), body: (mut HtmlWriter) -> ()) -> str
pub fn render_page_bytes(title: str, head: Head = Head.new(), body: (mut HtmlWriter) -> ()) -> Vec<u8>
pub fn each_ssr<T>(items: [T], render: T -> SsrHtml) -> SsrHtml

// View and mounted app SSR
pub fn render_html(view: View) -> str fails { RenderError }
pub fn render_app<S: Ui>(app: S, url: str) -> str fails { RenderError }
pub fn render_app_with_head<S: Ui>(app: S, url: str, mut head: Head) -> str fails { RenderError }
```

## Functions

- `bite.render_stream(body)` and `bite.render_stream_bytes(body)` — stream escaped HTML straight into one byte buffer through `HtmlWriter` with no intermediate `View` allocations.
- `bite.render_page(title, head, body)` and `bite.render_page_bytes(title, head, body)` — stream a complete HTML5 document (`<!doctype html>`, charset, viewport, `<title>`, resolved `head` tags, and `<body>`) directly into a `str` or `Vec<u8>`.
- `HtmlWriter` — writes elements (`el`, `leaf`, `text_el`), text (`text`), attributes and directives (`attr`, `bool_attr`, `class`, `class_if`, `style`, `prop_value`, `prop_bool`), `bite.ssr"..."` chunks (`write`), trusted HTML (`raw`, `raw_bytes`), and stateless `View` values (`view`). `text` and `text_el` accept `str`, `u64`, `u32`, `i64`, `i32`, and `bool` directly.
- `bite.ssr"..."` and `bite.each_ssr(items, render)` — write escaped HTML templates directly to `SsrHtml` bytes (`into_str`, `into_bytes`, `as_bytes`) without creating `View` or `Hole` values.
- `bite.render_html(view)` — renders a stateless `View` (including nested `View`s and `bite.for_each_view` lists) straight to escaped HTML. Fails with `RenderError` if `view` contains stateful child owners (`bite.for_each`, `bite.child`), `bite.portal`, `Loading`, or `Errored` (use `bite.render_app` for those).
- `bite.render_app(app, url)` — mounts an initialized application synchronously inside a native `Runtime` with `ctx.url()` set to `url`, resolves all child owners, `Memo<T>`, `Loading`, and `Errored` states, and serializes the rendered tree to clean HTML. Never runs the `boot` event handler, timers, or network commands.
- `bite.render_app_with_head(app, url, mut head)` — same as `bite.render_app`, and merges any `ctx.use_head(...)` tags registered by mounted components into `head`.

## Security and HTML rules

- Text escapes `&`, `<`, and `>`. Attribute values escape `&`, `<`, `>`, `"`, and `'`.
- Dynamic `on*` handlers and `srcdoc` attributes are blocked. URL attributes (`href`, `src`, `action`, `formaction`, `data`, `poster`, `cite`, `xlink:href`) allow only `https`, `http`, `mailto`, `tel`, `blob`, and relative paths.
- `class:` toggles merge cleanly with static and dynamic `class` attributes, and `style:` declarations merge cleanly with static and dynamic `style` attributes.
- `prop:checked`, `prop:disabled`, `prop:selected`, `prop:readonly`, `prop:required`, and other standard boolean properties map to HTML attributes.
- `prop:value` maps to `<input value="...">`, `<textarea>...</textarea>` (preserving leading newlines), and `<option selected>` inside `<select>` (including text-only options and options rendered by child components).
- `on:*`, `DomRef`, and `DomRef.attach` are omitted cleanly.
- In `render_html` and `render_app`, partial attribute interpolations, dynamic `<script>` or `<style>` holes, unsupported `prop:*` names, `suspend()` outside `Loading`, `errored()` outside `Errored`, and visible `bite.portal` targets return explicit `RenderError` values.

## Examples

### Streaming pages directly to bytes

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

You can also write HTML template strings straight into the same stream with `bite.ssr"..."`:

```blood
let body = bite.render_page_bytes("Orders") { w =>
    w.el("table", "orders") { w =>
        w.el("tbody") { w =>
            for o in rows {
                let cls = if o.paid { "" } else { "is-open" }
                w.write(bite.ssr"<tr class=${cls}><td>${o.id}</td><td>${o.customer}</td><td>${o.cents}</td></tr>")
            }
        }
    }
}
```

### Rendering `bite.html` views

```blood
let html = bite.render_html(bite.html"""
<!doctype html>
<html lang="en">
<head><title>${title}</title></head>
<body>
  <main class="Page" class:dark=${dark}>
    <h1>${title}</h1>
    ${bite.for_each_view(items, { item => bite.html"<p>${item}</p>" })}
  </main>
</body>
</html>
""")?
```

## Related

- `Head`, `PublicPage`, `bite.html`, `Program<S>`, `Loading`, `Errored`, `bite.for_each_view`
