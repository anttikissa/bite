# Native SSR

Server-side HTML rendering in `pkg/bite`, compiled natively on the server with zero browser dependencies, zero hydration markers, and zero extra bytes in client WASM builds.

> **Strictly no hydration:** Bite never emits hydration comments, instance IDs, or serialized state payloads into HTML. Pages are either pure server-rendered HTML or independent interactive WebAssembly apps that mount fresh into `#root`.

## Type signature

```blood
pub struct RenderError { pub message: str }

// Direct-to-bytes .blh SSR buffer
pub struct HtmlOut
pub trait HtmlText
pub trait HtmlAttr

pub fn HtmlOut.new() -> HtmlOut
pub fn HtmlOut.with_capacity(cap: u64) -> HtmlOut
pub fn HtmlOut.reserve(mut out: HtmlOut, spare: u64)
pub fn HtmlOut.len(out: HtmlOut) -> u64
pub fn HtmlOut.is_empty(out: HtmlOut) -> bool
pub fn HtmlOut.view_bytes(out: HtmlOut) -> [u8]
pub fn HtmlOut.into_str(move out: HtmlOut) -> str
pub fn HtmlOut.into_bytes(move out: HtmlOut) -> Vec<u8>
pub fn HtmlOut.doctype(mut out: HtmlOut)
pub fn HtmlOut.head(mut out: HtmlOut, head: Head)
pub fn HtmlOut.raw(mut out: HtmlOut, html: str)
pub fn HtmlOut.raw_bytes(mut out: HtmlOut, html: [u8])

// View and mounted app SSR
pub fn render_html(view: View) -> str fails { RenderError }
pub fn render_app<S: Ui>(app: S, url: str) -> str fails { RenderError }
pub fn render_app_with_head<S: Ui>(app: S, url: str, mut head: Head) -> str fails { RenderError }
```

## Functions and `.blh` SSR modes

- **Direct `.blh` SSR (`mut out: bite.HtmlOut`):** Any `.blh` function with a `mut <name>: bite.HtmlOut` parameter compiles HTML5 markup directly to coalesced `HtmlOut` byte appends and native Blood loops/conditionals, with zero intermediate `View` or `Hole` allocations.
- **Shared `.blh` templates (`@blh_stream(stream_name)`):** Place `@blh_stream(stream_name)` above a stateless `-> bite.View` function in a `.blh` file to keep the `View` function intact for browser builds (`+0 B` WASM) while generating a companion `stream_name(mut _blh_out: bite.HtmlOut, ...)` function in `dist/blh/<file>__ssr.blood` with 1-to-1 line alignment.
- **`HtmlOut` methods:**
  - `HtmlOut.new()` / `HtmlOut.with_capacity(cap)` — create a byte output buffer.
  - `out.doctype()` — write `<!doctype html>`.
  - `out.head(head)` — write all deduplicated tags from a `bite.Head`.
  - `out.raw(html)` / `out.raw_bytes(bytes)` — write trusted pre-rendered HTML verbatim (also emitted by `{@html expr}` in `.blh`).
  - `HtmlOut.into_str(move out)` / `HtmlOut.into_bytes(move out)` — finish and return the rendered HTML as `str` or `Vec<u8>`.
  - `HtmlText` and `HtmlAttr` — traits implemented for `str`, integers (`u8`, `u16`, `u32`, `u64`, `i8`, `i16`, `i32`, `i64`), `bool`, `Hole`, and `Option<T>` for zero-allocation text and attribute emission.
- **`bite.render_html(view)`** — renders a stateless `View` (including nested `View`s and `bite.for_each_view` lists) straight to escaped HTML. Fails with `RenderError` if `view` contains stateful child owners (`bite.for_each`, `bite.child`), `bite.portal`, `Loading`, or `Errored` (use `bite.render_app` for those).
- **`bite.render_app(app, url)`** — mounts an initialized application synchronously inside a native `Runtime` with `ctx.url()` set to `url`, resolves all child owners, `Memo<T>`, `Loading`, and `Errored` states, and serializes the rendered tree to clean HTML. Never runs the `boot` event handler, timers, or network commands.
- **`bite.render_app_with_head(app, url, mut head)`** — same as `bite.render_app`, and merges any `ctx.use_head(...)` tags registered by mounted components into `head`.

## Security and HTML rules

Both direct `.blh` `HtmlOut` SSR and `bite.render_html` / `bite.render_app` produce byte-for-byte identical HTML:

- Text escapes `&`, `<`, and `>`. Attribute values escape `&`, `<`, `>`, `"`, and `'`.
- Dynamic `on*` handlers and `srcdoc` attributes are blocked (at compile time in `.blh` `HtmlOut` SSR, and with `RenderError` in `render_html` / `render_app`).
- URL attributes (`href`, `src`, `action`, `formaction`, `data`, `poster`, `cite`, `xlink:href`) allow only `https`, `http`, `mailto`, `tel`, `blob`, and relative paths.
- `class:` toggles merge cleanly with static and dynamic `class` attributes, and `style:` declarations merge cleanly with static and dynamic `style` attributes.
- Boolean HTML attributes toggle presence; ARIA and enumerated boolean attributes serialize as `"true"` or `"false"`.
- `prop:checked`, `prop:disabled`, `prop:selected`, `prop:readonly`, `prop:required`, and other standard boolean properties map to HTML attributes.
- `prop:value` (and `.blh` auto-promoted `value={...}`) maps to `<input value="...">`, `<textarea>...</textarea>` (preserving leading newlines), and `<option selected>` inside `<select>` (including text-only options).
- Interactive constructs (`on:*`, `ref`, `attach`, keyed `<for ... key ...>`, stateful `<Component />`) are rejected at compile time inside `mut out: bite.HtmlOut` and `@blh_stream` functions, and omitted cleanly by `render_html` / `render_app`.

## Examples

### Direct-to-bytes `.blh` page

```blood
// Orders.blh
namespace shop

pub fn write_orders(mut out: bite.HtmlOut, rows: [Order], head: bite.Head) {
    out.doctype()
    <html lang="en">
    <head>{out.head(head)}</head>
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
    </body>
    </html>
}

pub fn render_orders(rows: [Order], head: bite.Head) -> Vec<u8> {
    let out = bite.HtmlOut.with_capacity(8192u64)
    write_orders(mut out, rows, head)
    bite.HtmlOut.into_bytes(move out)
}
```

### Shared client/server template with `@blh_stream`

```blood
@blh_stream(write_badge)
pub fn badge(label: str, active: bool) -> bite.View {
    <span class="Badge" class:active={active}>{label}</span>
}
```

### Rendering a stateless `View`

```blood
let html = bite.render_html(view_article(title, dark, items))?
```

## Related

- `.blh` (Blood HTML), `Head`, `PublicPage`, `bite.html`, `Program<S>`, `Loading`, `Errored`, `bite.for_each_view`
