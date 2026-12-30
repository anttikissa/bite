# Context<T>

Scoped dependency injection inherited by inline subviews, child component owners, and `bite.portal` overlays without adding wrapper DOM elements.

> **Compared to Solid 2 and React:**
> - [Solid `createContext` / `useContext`](https://docs.solidjs.com/reference/solid-js/context/create-context) and [React `createContext` / `useContext`](https://react.dev/reference/react/createContext): direct equivalent.
> - Changing a provided value wakes **only** the descendants that actually read that `Context<T>`, skipping every intermediate component.

## Type signature

```blood
pub struct Context<T> { pub cell: u32 }

pub fn Context.new<T>(cell: u32) -> Context<T>
pub fn Context.provide<T: bind.Pack>(c: Context<T>, mut cx: Cx, val: T, body: (mut Cx) -> View) -> View
pub fn Context.get<T: bind.Pack>(c: Context<T>, mut cx: Cx) -> Option<T>
pub fn Context.get_or<T: bind.Pack>(c: Context<T>, mut cx: Cx, move fallback: T) -> T
pub fn Context.peek<T: bind.Pack>(c: Context<T>, cx: Cx) -> Option<T>
```

## Methods

- `c.provide(mut cx, val, body)` — makes `val` visible to all views and child owners rendered inside `body(mut cx)`. Nested providers override outer providers for their subtree.
- `c.get(mut cx)` — returns `Option<T>` from the nearest enclosing provider and subscribes the reader to changes from that provider.
- `c.get_or(mut cx, fallback)` — convenience helper returning `fallback` when no provider is above the caller.
- `c.peek(cx)` — reads the nearest provided value without subscribing.

## Example

```blood
// Provide theme around the workspace:
.Root => {
    let theme = a.theme_cell.get(mut cx)
    a.theme_ctx.provide(mut cx, theme, { mut _cx =>
        bite.html"<main>${bite.child(Node.Header)}${bite.child(Node.Body)}</main>"
    })
}

// Read deeply inside any child or portal:
.Badge => {
    let theme = a.theme_ctx.get_or(mut cx, "dark")
    bite.html"<span class='Badge' data-theme=${theme}>Live</span>"
}
```

## Caveats

- `T` must implement `bind.Pack`.
- Allocate with `Cells.context()`.
- `Context<T>` also works identically during native SSR via `bite.render_app`.

## Related

- `Cells`, `bite.child`, `bite.portal`, `bite.render_app`
