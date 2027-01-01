# Url, Params & Routing

Code-first History API routing built directly into `pkg/bite`. Reading `cx.url()` makes any component reactive to URL changes, and `host/bite.js` intercepts normal `<a href="/...">` clicks automatically.

> **Compared to Solid Router and React Router:**
> - Like [Solid Router's `useLocation` / `useParams`](https://docs.solidjs.com/routing/solid-router) and [React Router](https://reactrouter.com), routes live directly in your view logic with typed parameter extraction and zero macro/file-system routing magic.
> - Built-in CSS View Transitions via `cx.navigate_transition` and `data-transition="..."` attributes on `<a>` links.

## Type signature

```blood
pub struct Url {
    pub raw: str
    pub path: str
    pub query: str
    pub hash: str
}

pub struct Params

pub fn Url.parse(raw: str) -> Url
pub fn Url.is(u: Url, pattern: str) -> bool
pub fn Url.match_path(u: Url, pattern: str) -> Option<Params>
pub fn Url.query_str(u: Url, key: str) -> Option<str>
pub fn Url.query_u64(u: Url, key: str) -> Option<u64>
pub fn Url.query_bool(u: Url, key: str) -> Option<bool>

pub fn Params.get(p: Params, key: str) -> Option<str>
pub fn Params.u64(p: Params, key: str) -> Option<u64>
pub fn Params.bool(p: Params, key: str) -> Option<bool>

pub fn decode_uri_component(s: str) -> str

// On Cx:
pub fn Cx.url(mut cx: Cx) -> Url
pub fn Cx.untrack_url(cx: Cx) -> Url
pub fn Cx.navigate(mut cx: Cx, url: str)
pub fn Cx.replace_url(mut cx: Cx, url: str)
pub fn Cx.view_transition(mut cx: Cx, name: str)
pub fn Cx.navigate_transition(mut cx: Cx, url: str, transition: str)
pub fn Cx.replace_url_transition(mut cx: Cx, url: str, transition: str)
```

## Path pattern syntax (`Url.match_path`)

- Exact segments: `"/settings/profile"`
- Named parameters: `"/channels/:slug/thread/:id"` -> `p.get("slug")`, `p.u64("id")`
- Trailing wildcard: `"/files/*rest"` -> `p.get("rest")`

## Example

```blood
// Inside Ui.view:
let u = cx.url()
if u.match_path("/channel/:slug/thread/:id") is .Some(p) {
    let slug = p.get("slug") ?? "general"
    let tid = p.u64("id") ?? 0u64
    return view_thread(a, slug, tid, mut cx)
}
let q = u.query_str("q") ?? ""
view_search(a, q, mut cx)

// Inside Ui.on:
cx.navigate_transition("/channel/design", "slide-in")
```

## Links and `data-native`

Inside a mounted WASM app, clicking `<a href="/channel/design">` updates the URL and triggers reactive `cx.url()` readers without a page reload. Add `data-native` (or `target="_blank"`) when you want a full browser navigation instead.

## Related

- `Cx`, `Ui<N>`, `PublicPage`, `bite.render_app`
