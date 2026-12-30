# Context & Routing

Bite includes both scoped dependency injection (`Context<T>`) and code-first History API routing (`Url`, `Params`, `cx.url()`, `cx.navigate()`) in `pkg/bite` with zero external packages.

> **Compared to Solid 2 and React:**
> - `Context<T>` works like [Solid `createContext` / `useContext`](https://docs.solidjs.com/reference/solid-js/context/create-context) and [React `createContext`](https://react.dev/reference/react/createContext), without inserting extra wrapper elements into the DOM.
> - Routing is code-first (`cx.url()` is a normal reactive read!), similar in spirit to reading `useLocation()` in [Solid Router](https://docs.solidjs.com/solid-router) or [React Router](https://reactrouter.com), with native View Transitions built in.

## Sharing values with `Context<T>`

Allocate a `Context<T>` handle from `Cells`, provide a value around any subtree, and read it in any descendant (including inline views, child owners, and `bite.portal` overlays):

```blood
// Provider (adds zero wrapper DOM elements)
a.theme.provide(mut cx, current_theme, { mut _cx =>
    bite.html"<section>${bite.child(Node.Sidebar)}${bite.child(Node.Stage)}</section>"
})

// Any descendant component
let theme = a.theme.get_or(mut cx, "dark")
```

Only descendants that actually call `Context.get` or `Context.get_or` rerun when the provided value changes. Intermediate components stay untouched.

## Code-first routing with `Url` and `Params`

Calling `cx.url()` inside `view()` subscribes that component to browser navigation events (back/forward, `<a href>` clicks, and programmatic navigation):

```blood
let u = cx.url()
if u.match_path("/channels/:slug/thread/:id") is .Some(p) {
    let slug = p.get("slug") ?? ""
    let tid = p.u64("id") ?? 0u64
    return view_thread(a, slug, tid, mut cx)
}
if u.is("/settings") {
    return view_settings(a, mut cx)
}
view_home(a, mut cx)
```

Read query string parameters with `Url.query_str`, `Url.query_u64`, and `Url.query_bool`.

## Links, programmatic navigation, and View Transitions

Inside a mounted Bite WASM app, `host/bite.js` automatically intercepts same-origin `<a href="/...">` clicks (respecting modifier keys, `target`, `download`, and `data-native`) and navigates via the History API without reloading the page.

To navigate from an event handler:

- `cx.navigate("/channels/general")` pushes a new history entry.
- `cx.replace_url("/login")` replaces the current history entry.
- `cx.navigate_transition("/channels/general", "slide-in")` runs a CSS View Transition while updating the DOM.
- On `<a href="/..." data-transition="slide-out">`, the host triggers the named View Transition automatically.
