# Url, Params & Routing

Code-first History API routing built directly into `pkg/bite`. Reading `ctx.url()` makes any component reactive to URL changes. Apps that set `url_changed` in `Program` also handle clicks on normal `<a href="/...">` links.

> **Compared to Solid Router and React Router:**
> - Like [Solid Router's `useLocation` / `useParams`](https://docs.solidjs.com/routing/solid-router) and [React Router](https://reactrouter.com), routes live directly in your view logic with typed parameter extraction and zero macro/file-system routing magic.
> - Built-in CSS View Transitions via `ctx.navigate_transition` and `data-transition="..."` attributes on `<a>` links.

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
pub fn Cx.url(mut ctx: Cx) -> Url
pub fn Cx.untrack_url(ctx: Cx) -> Url
pub fn Cx.navigate(mut ctx: Cx, url: str)
pub fn Cx.replace_url(mut ctx: Cx, url: str)
pub fn Cx.view_transition(mut ctx: Cx, name: str)
pub fn Cx.navigate_transition(mut ctx: Cx, url: str, transition: str)
pub fn Cx.replace_url_transition(mut ctx: Cx, url: str, transition: str)
```

## Path pattern syntax (`Url.match_path`)

- Exact segments: `"/settings/profile"`
- Named parameters: `"/channels/:slug/thread/:id"` -> `p.get("slug")`, `p.u64("id")`
- Trailing wildcard: `"/files/*rest"` -> `p.get("rest")`

## Example

```blood
// In a component:
let u = ctx.url()
if u.match_path("/channel/:slug/thread/:id") is .Some(p) {
    let slug = p.get("slug") ?? "general"
    let tid = p.u64("id") ?? 0u64
    return view_thread(app, slug, tid, mut ctx)
}
let q = u.query_str("q") ?? ""
view_search(app, q, mut ctx)

// In an event handler:
ctx.navigate_transition("/channel/design", "slide-in")
```

## Links and `data-native`

Set `url_changed` in [`Program`](/docs/reference/ui) when your app shows different content for different URLs. Bite then handles clicks on links such as `<a href="/channel/design">`: it changes the URL without a page load, updates every component that read `ctx.url()`, and runs the `url_changed` event handler. The handler also runs when the app opens, after Back and Forward, and after `ctx.navigate()` or `ctx.replace_url()` when the URL changes. The handler can be empty.

Without `url_changed`, links load the page as usual. `ctx.url()` still gives the current URL, also after Back and Forward.

Add `data-native` (or `target="_blank"`) to a link that must always load the page.

## Related

- `Cx`, `Program<S>`, `PublicPage`, `bite.render_app`
