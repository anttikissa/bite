# bite.child

Shows one component, with its own updates and its own `Local<T>` state.

> **Compared to Solid 2 and React:**
> - Equivalent to `<Sidebar />` in Solid or React. Calling a plain function that returns `View` is like inlining its markup: the parent runs again when that data changes.

## Type signature

```blood
pub fn child<A: bind.Pack>(call: ComponentCall<A>) -> Hole
```

## Parameters

- `call` — the component and its arguments, such as `view_panel.with(id)`.

## Example

In Blood HTML (`.blh`), mount PascalCase `@derive(bite.Component)` functions directly as tags (including optional `children: bite.View`):

```html
@derive(bite.Component)
fn view(app: App) -> bite.View {
    <div class="Shell">
      <Sidebar />
      <Feed />
      <Composer />
    </div>
}
```

In plain `.blood` files, call `bite.child(...)` directly:

```blood
@derive(bite.Component)
fn view(app: App) -> bite.View {
    bite.html"""
    <div class="Shell">
      ${bite.child(Sidebar.with())}
      ${bite.child(Feed.with())}
      ${bite.child(Composer.with())}
    </div>
    """
}
```

Typing in `Composer` updates only the composer. The shell, the sidebar, and the feed do not run again.

## Caveats

- If the arguments change (for example `view_panel.with(1)` to `view_panel.with(2)`), the same component updates in place with the new arguments.
- Use plain functions that return `View` when you do not need separate updates or `Local<T>` state, and inside `bite.render_html`.

## Related

- `Program<S>`, `bite.for_each`, `bite.portal`, `Local<T>`
