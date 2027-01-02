# Local<T>

Per-component-instance reactive state scoped to one mounted owner generation. Each mounted instance of a component gets its own independent value.

> **Compared to React, Solid, and Vue:**
> - [React `useState`](https://react.dev/reference/react/useState) inside a child component: every mounted instance gets private state that resets when unmounted.
> - Unlike React or Solid closures, Bite keeps the `Local<T>` key handle on your app struct (allocated once via `Ids.local()`), while the runtime stores each instance's value inside `LocalStore` keyed by `(owner, gen, source)`.

## Type signature

```blood
pub struct Local<T> { pub source: u32 }

pub fn Local.new<T>(source: u32) -> Local<T>
pub fn Local.of<T: bind.Pack + std.Default>(l: Local<T>, mut ctx: Cx) -> T
pub fn Local.set<T: bind.Pack>(l: Local<T>, mut ctx: Cx, v: T)
```

## Methods

- `l.of(mut ctx)` — returns the current owner's value (or `Default.default()` on first read) and subscribes this owner.
- `l.set(mut ctx, v)` — updates only the current owner's value and wakes only this owner.

## Example in `.blh`

```html
@derive(bind.Pack, bite.Schema)
pub struct BoardApp {
    pub menu_open: bite.Local<bool>
}

@derive(bite.Component)
fn Card(app: BoardApp, mut ctx: bite.Cx) -> bite.View {
    let open = app.menu_open.of(mut ctx)
    <article class="Card">
      <button type="button" on:click={toggle_menu}>Menu</button>
      <if open><div class="dropdown">Actions</div></if>
    </article>
}

@derive(bite.EventHandler)
fn toggle_menu(mut app: BoardApp, mut ctx: bite.Cx) {
    let cur = app.menu_open.of(mut ctx)
    app.menu_open.set(mut ctx, !cur)
}
```

## Lifecycle & adoption

- **Reordering or moving between columns:** A card in a keyed `<for>` loop keeps its DOM node and `Local<T>` state when you move it with `Collection.move_grouped`.
- **Disposal:** When an owner unmounts, Bite drops its local entries cleanly.
- **Hot reload (HMR):** Ephemeral local UI state resets on a fresh runtime reload, while app-level `Signal<T>` and `Collection<T>` state is restored via `bind.Pack`.

## Related

- `Signal<T>`, `Collection<T>`, `Ids`, `bite.for_each`, `bite.child`
