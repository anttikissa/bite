# Routing & View Transitions

Bite includes code-first History API routing (`Url`, `Params`, `ctx.url()`, `ctx.navigate()`) and native browser View Transitions in `pkg/bite` with zero external packages.

> **Compared to Solid 2 and React:**
> - Routing is code-first (`ctx.url()` is a normal reactive read), similar in spirit to reading `useLocation()` in [Solid Router](https://docs.solidjs.com/routing/solid-router) or [React Router](https://reactrouter.com), with native View Transitions built in.
> - Looking for `createContext` / `useContext`? Bite does not ship a `Context` API because every view already receives your instance-scoped `App` struct -- see [Context considered harmful](/docs/context-considered-harmful).

## Code-first routing with `Url` and `Params`

Calling `ctx.url()` inside a component subscribes that component to browser navigation events (back/forward, `<a href>` clicks, and programmatic navigation):

```blood
let u = ctx.url()
if u.match_path("/channels/:slug/thread/:id") is .Some(p) {
    let slug = p.get("slug") ?? ""
    let tid = p.u64("id") ?? 0u64
    return view_thread(app, slug, tid, mut ctx)
}
if u.is("/settings") {
    return view_settings(app, mut ctx)
}
view_home(app, mut ctx)
```

Read query string parameters with `Url.query_str`, `Url.query_u64`, and `Url.query_bool`.

## Links, programmatic navigation, and View Transitions

Set `url_changed: .Some(url_changed.with())` in `App.parts()` to let the app handle its own links. Bite then handles same-origin `<a href="/...">` clicks (respecting modifier keys, `target`, `download`, and `data-native`) without reloading the page, and then runs your `url_changed` event handler. The handler also runs when the app opens, after Back and Forward, and after `ctx.navigate()` or `ctx.replace_url()` when the URL changes. Components that read `ctx.url()` always update. The handler can be empty. Without `url_changed`, links load the page as usual.

To navigate from an event handler:

- `ctx.navigate("/channels/general")` pushes a new history entry.
- `ctx.replace_url("/login")` replaces the current history entry.
- `ctx.navigate_transition("/channels/general", "slide-in")` runs a CSS View Transition while updating the DOM.
- On `<a href="/..." data-transition="slide-out">`, the host triggers the named View Transition automatically.
