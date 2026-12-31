# Native SSR

Server-side HTML rendering in `pkg/bite`, compiled natively on the server with zero browser dependencies, zero hydration markers, and zero extra bytes in client WASM builds.

> **Strictly no hydration:** Bite never emits hydration comments, instance IDs, or serialized state payloads into HTML. Pages are either pure server-rendered HTML or independent interactive WebAssembly apps that mount fresh into `#root`.

## Type signature

```blood
pub struct RenderError { pub message: str }

pub fn render_html(view: View) -> str fails { RenderError }
pub fn render_app<S: Ui<N>, N: bind.Pack>(app: S, root: N, url: str) -> str fails { RenderError }
pub fn render_app_with_head<S: Ui<N>, N: bind.Pack>(app: S, root: N, url: str, mut head: Head) -> str fails { RenderError }
```

## Functions

- `bite.render_html(view)` — renders a stateless `View` (including nested `View`s and `bite.for_each_view` lists) straight to escaped HTML. Fails with `RenderError` if `view` contains stateful child owners (`bite.for_each`, `bite.child`), `bite.portal`, `Loading`, or `Errored` (use `bite.render_app` for those).
- `bite.render_app(app, root, url)` — mounts an initialized `Ui<N>` application synchronously inside a native `Runtime` with `cx.url()` set to `url`, resolves all child owners, `Memo<T>`, `Loading`, and `Errored` states, and serializes the rendered tree to clean HTML. Never executes boot messages, timers, or network commands.
- `bite.render_app_with_head(app, root, url, mut head)` — same as `bite.render_app`, and merges any `cx.use_head(...)` tags registered by mounted components into `head`.

## Directive parity with `host/bite.js`

- `class:` toggles merge cleanly with static and dynamic `class` attributes.
- `style:` declarations merge cleanly with static and dynamic `style` attributes.
- `prop:checked`, `prop:disabled`, `prop:selected`, `prop:readonly`, `prop:required`, and other standard boolean properties map to HTML attributes.
- `prop:value` maps to `<input value="...">`, `<textarea>...</textarea>` (preserving leading newlines), and `<option selected>` inside `<select>` (including options rendered by child components).
- `on:*`, `DomRef`, and `DomRef.attach` are omitted cleanly.
- Partial attribute interpolations, dynamic `<script>`/`<style>` holes, unsupported `prop:*` names, `suspend()` outside a `Loading`, `errored()` outside an `Errored`, and visible `bite.portal` targets return explicit `RenderError`s.

## Example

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

- `Head`, `PublicPage`, `bite.html`, `Ui<N>`, `Loading`, `Errored`, `bite.for_each_view`
