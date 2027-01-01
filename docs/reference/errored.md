# Errored

Replaces a subtree with a fallback when anything inside it fails. The fallback stays until you call `reset`. No wrapper DOM element is added.

> **Compared to Solid 2 and React:**
> - [Solid `<Errored>`](https://docs.solidjs.com/reference/solid-js/components-jsx/errored): same role. Solid passes `reset` to the fallback. In Bite, the fallback sends a message and the handler calls `e.reset(mut ctx)`.
> - React: same role as an error boundary class component.

## Type signature

```blood
pub struct Errored { pub source: u32 }

pub fn Errored.new(source: u32) -> Errored
pub fn Errored.show(e: Errored, mut ctx: Cx, body: View, fallback: (str, mut Cx) -> View) -> View
pub fn Errored.error(e: Errored, mut ctx: Cx) -> Option<str>
pub fn Errored.reset(e: Errored, mut ctx: Cx)
```

## Methods

- `e.show(mut ctx, body, fallback)` — renders `body`. If any descendant emits `bite.errored(message)`, removes `body` and renders `fallback(message, mut ctx)`.
- `e.error(mut ctx)` — returns the current error message, and subscribes this owner to changes.
- `e.reset(mut ctx)` — clears the error and mounts `body` again.

## Example

```blood
// In App.new:
waiting: ids.loading(),
errored: ids.errored(),

// In a component:
let panels = app.waiting.show(mut ctx, body, bite.html"<p class='loading'>Loading panels...</p>")
app.errored.show(
    mut ctx,
    panels,
    { err, mut ctx => bite.html"""
        <div class="error">
          <p>${err}</p>
          <button on:click=${ctx.on(retry.with())}>Retry</button>
        </div>
    """ },
)

// In an event handler:
@derive(bite.EventHandler)
fn retry(mut app: App, mut ctx: bite.Cx) {
    app.errored.reset(mut ctx)
    retry_requests(mut app, mut ctx)
}
```

## Waiting for data

`Errored` does not catch waiting descendants. They pass through to the nearest enclosing `Loading`.

## SSR behavior

In `bite.render_app`, a failed subtree is replaced by its fallback. An `errored()` outside any `Errored` returns a `RenderError`.

## Related

- `Loading`, `Async<T>`, `Query<K, T>`, `Ids`, `bite.render_app`
