# Loading

Shows one fallback while anything inside a subtree waits for data. The subtree stays mounted but hidden, so its requests and `Local<T>` state continue. No wrapper DOM element is added.

> **Compared to Solid 2 and React:**
> - [Solid `<Loading>`](https://docs.solidjs.com/reference/solid-js/components-jsx/loading): same role. `body` is the children and `fallback` is the `fallback` prop.
> - [React `<Suspense>`](https://react.dev/reference/react/Suspense): same role.

## Type signature

```blood
pub struct Loading { pub source: u32 }

pub fn Loading.new(source: u32) -> Loading
pub fn Loading.show(l: Loading, mut ctx: Cx, body: View, fallback: View) -> View
pub fn Loading.is_pending(l: Loading, mut ctx: Cx) -> bool
```

## Methods

- `l.show(mut ctx, body, fallback)` — renders `body`. While any descendant emits `bite.suspend()`, hides `body` and shows `fallback`.
- `l.is_pending(mut ctx)` — returns whether a descendant is waiting, and subscribes this owner to changes.

## Example

```blood
// In App.new:
waiting: ids.loading(),

// In a component:
let body = bite.html"""
<div class="Panels">
  ${bite.child(view_pane_a.with())}
  ${bite.child(view_pane_b.with())}
</div>
"""
app.waiting.show(mut ctx, body, bite.html"<p class='loading'>Loading panels...</p>")
```

Both panes load at the same time. The fallback disappears when both are ready.

## Errors

`Loading` does not catch errors. An error passes through to the nearest enclosing `Errored`. Wrap `Loading` in `Errored` to handle both.

## SSR behavior

In `bite.render_app`, a waiting subtree is left out and `fallback` is rendered. A `suspend()` outside any `Loading` returns a `RenderError`.

## Related

- `Errored`, `Async<T>`, `Query<K, T>`, `Ids`, `bite.render_app`
