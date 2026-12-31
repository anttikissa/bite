# Errored

Replaces a subtree with a fallback when anything inside it fails. The fallback stays until you call `reset`. No wrapper DOM element is added.

> **Compared to Solid 2 and React:**
> - [Solid `<Errored>`](https://docs.solidjs.com/reference/solid-js/components-jsx/errored): same role. Solid passes `reset` to the fallback. In Bite, the fallback sends a message and the handler calls `e.reset(mut cx)`.
> - React: same role as an error boundary class component.

## Type signature

```blood
pub struct Errored { pub source: u32 }

pub fn Errored.new(source: u32) -> Errored
pub fn Errored.show(e: Errored, mut cx: Cx, body: View, fallback: (str, mut Cx) -> View) -> View
pub fn Errored.error(e: Errored, mut cx: Cx) -> Option<str>
pub fn Errored.reset(e: Errored, mut cx: Cx)
```

## Methods

- `e.show(mut cx, body, fallback)` — renders `body`. If any descendant emits `bite.errored(message)`, removes `body` and renders `fallback(message, mut cx)`.
- `e.error(mut cx)` — returns the current error message, and subscribes this owner to changes.
- `e.reset(mut cx)` — clears the error and mounts `body` again.

## Example

```blood
// In App.new:
waiting: ids.loading(),
errored: ids.errored(),

// Inside Ui.view:
let panels = a.waiting.show(mut cx, body, bite.html"<p class='loading'>Loading panels...</p>")
a.errored.show(
    mut cx,
    panels,
    { err, mut cx => bite.html"""
        <div class="error">
          <p>${err}</p>
          <button on:click=${cx.on(Msg.Retry)}>Retry</button>
        </div>
    """ },
)

// Inside Ui.on:
.Retry => {
    a.errored.reset(mut cx)
    retry_requests(mut a, mut cx)
}
```

## Waiting for data

`Errored` does not catch waiting descendants. They pass through to the nearest enclosing `Loading`.

## SSR behavior

In `bite.render_app`, a failed subtree is replaced by its fallback. An `errored()` outside any `Errored` returns a `RenderError`.

## Related

- `Loading`, `Async<T>`, `Query<K, T>`, `Ids`, `bite.render_app`
