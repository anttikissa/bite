# Boundary

Coordinated Suspense and Error boundary with zero extra wrapper DOM elements. Parks pending subtrees off-screen while showing a loading fallback, and latches errors until explicitly reset.

> **Compared to Solid 2 and React:**
> - Combines [Solid `<Suspense>` + `<ErrorBoundary>`](https://docs.solidjs.com/concepts/boundaries) (or [React `<Suspense>`](https://react.dev/reference/react/Suspense) + ErrorBoundary) into one composable handle.
> - Because Bite **parks** pending DOM instead of tearing it down, children keep mounting and resolving in parallel while the user sees one unified loading fallback.

## Type signature

```blood
pub struct Boundary { pub cell: u32 }

pub fn Boundary.new(cell: u32) -> Boundary
pub fn Boundary.show(
    b: Boundary,
    mut cx: Cx,
    body: View,
    loading: View,
    failed: (str, mut Cx) -> View
) -> View
pub fn Boundary.is_pending(b: Boundary, mut cx: Cx) -> bool
pub fn Boundary.error(b: Boundary, mut cx: Cx) -> Option<str>
pub fn Boundary.reset(b: Boundary, mut cx: Cx)
```

## Methods

- `b.show(mut cx, body, loading, failed)` — renders `body` when ready, parks `body` and shows `loading` while any descendant emits `bite.suspend()`, or disposes `body` and renders `failed(err, mut cx)` if any descendant emits `bite.failed(err)`.
- `b.is_pending(mut cx)` — reactively returns whether the boundary is currently waiting on a suspended descendant.
- `b.error(mut cx)` — reactively returns the latched error message if in error state.
- `b.reset(mut cx)` — clears a latched error state and remounts `body` (call from your Retry button handler).

## Example

```blood
// Inside Ui.view:
let body = bite.html"""
<div class="Panels">
  ${bite.child(Node.PaneA)}
  ${bite.child(Node.PaneB)}
</div>
"""
a.boundary.show(
    mut cx,
    body,
    bite.html"<p class='loading'>Loading panels...</p>",
    { err, mut cx => bite.html"""
        <div class="error">
          <p>${err}</p>
          <button on:click=${cx.on(Msg.Retry)}>Retry</button>
        </div>
    """ },
)

// Inside Ui.on:
.Retry => {
    a.boundary.reset(mut cx)
    retry_requests(mut a, mut cx)
}
```

## SSR behavior

In `bite.render_app`, boundaries settle synchronously: if a descendant suspends, the parked body is omitted and `loading` is emitted cleanly; if a descendant fails, `failed(err)` is emitted cleanly. A bare `suspend()` or `failed()` outside any `Boundary` returns a `RenderError`.

## Related

- `Async<T>`, `Query<K, T>`, `Cells`, `bite.render_app`
