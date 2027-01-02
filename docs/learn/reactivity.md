# Reactivity & State

Bite tracks dependencies at **component-owner granularity**. Every time a `@derive(bite.Component)` function reads a reactive handle through `mut ctx: bite.Cx`, Bite records that dependency for that owner. When an event handler writes to that handle, Bite reruns **only the component owners and memos that read it**, then diffs only their flat template holes against the previous render.

For the full architectural deep dive — including diagrams and comparisons with Solid 2, Vue 3, Preact Signals, MobX, Lit, React, and `blood-web` — read [How Bite Works Under the Hood](/docs/concepts/how-bite-works).

> **How this compares at a glance:**
> - **[Vue 3](https://vuejs.org/guide/extras/reactivity-in-depth.html) / [MobX](https://mobx.js.org/understanding-reactivity.html) / [Preact Signals](https://preactjs.com/guide/v10/signals/):** Same execution rule — any reactive value read while a component runs subscribes that component automatically, and writes rerun only affected components. Unlike Vue and Preact, Bite skips virtual DOM diffing and patches static template holes directly.
> - **[Solid 2](https://docs.solidjs.com/concepts/reactivity):** Bite shares Solid 2's clear primitive names (`Signal<T>`, `Memo<T>`, `Projection`, `Loading`, `Errored`, `for_each`). Unlike Solid's run-once expression closures, Bite reruns the dirty component owner function so normal Blood control flow (`if`, `match`, `for`) and ownership rules work naturally.
> - **[React](https://react.dev/learn/render-and-commit):** Updating a `Signal<T>` never re-renders the parent subtree and never diffs a virtual DOM. There are no dependency arrays and no Rules of Hooks.

## Allocating handles with `Ids`

Every reactive handle carries a numeric ID. Allocate all handles once in your app constructor with `Ids` so no two fields ever share an ID:

```blood
priv fn App.new() -> App {
    let ids = bite.Ids.new()
    App {
        count: ids.signal(0i64),
        selected: ids.projection(),
        total: ids.memo(),
        open_menu: ids.local(),
    }
}
```

## Reading and writing `Signal<T>`

Use `Signal.get(mut ctx)` inside a component or `Memo.get` to subscribe the current owner. Use `Signal.untrack()` inside event handlers when you want the current value without adding a subscription.

```blood
// Inside a component: subscribes this owner to `app.count`
let n = app.count.get(mut ctx)

// Inside an event handler: updates `app.count` and notifies subscribers
app.count.set(mut ctx, app.count.untrack() + 1i64)
```

Because a component function reruns when its tracked reads change, `let n = app.count.get(mut ctx)` is a plain Blood value — use it directly in `if`, `match`, `<if>`, `<match>`, and helper calls without wrapper closures.

## Derived values with `Memo<T>`

A `Memo<T>` caches a derived value and recomputes it only when a value it read changes. If the recomputed result equals the old value, downstream owners do not re-render at all.

```blood
let sum = app.summary.get(mut ctx, { mut ctx =>
    let ids = app.items.ids(mut ctx)
    // Expensive filter or aggregation here
    compute_summary(app, ids, mut ctx)
})
```

Memos also support per-key caching with `Memo.get_key` and manual eviction with `Memo.evict_key`.

## O(1) active selection with `Projection`

If 1,000 rows check `selected.get(mut ctx) == .Some(row_id)`, changing the active row wakes all 1,000 rows. Use `Projection` instead:

```html
// Inside Row component: subscribes ONLY to changes affecting `id`
let active = app.selected.is_selected(mut ctx, id)

<tr class="Row" class:selected={active}>
  ...
</tr>
```

When `app.selected.set(mut ctx, .Some(new_id))` runs, Bite notifies only the previously selected row and the newly selected row — 2 component updates instead of 1,000.

## Per-instance state with `Local<T>`

App-level `Signal<T>` values are global across the app. When every mounted instance of a reusable child component needs its own private UI state (such as whether a card's dropdown menu is open), use `Local<T>`:

```blood
// Inside Card component: each mounted Card owner gets its own bool
let open = app.menu_open.of(mut ctx)

// Toggle only this Card's local state
app.menu_open.set(mut ctx, !open)
```

When a child component moves between columns via `Collection.move_grouped`, its `Local<T>` state travels with its DOM node. When the component unmounts, Bite drops its local state automatically.

## Common problems

- **Reading a fast-changing signal in a plain helper:** A helper shares its caller's subscriptions; a component owns its own. Make the helper a component, such as `<TodoForm />` in the Todo example.
- **Reading a signal with `untrack()` inside a component:** The view renders once and does not update when the signal changes. Always use `.get(mut ctx)` inside a component.
- **Reading a fast-changing signal in a list container:** If a root component reads both `app.rows.ids(mut ctx)` and `app.selected.get(mut ctx)`, every selection change reruns the container and scans all row IDs. Move the status readout into a small child component.
- **Passing a borrowed `view` string straight into a template:** `Collection.get` returns `Option<view T>`. Clone owned fields (`it.text.clone()`) when embedding them in markup.
- **Creating duplicate IDs manually:** Always allocate handles from one `Ids` instance instead of calling `Signal.new(1u32, ...)` by hand.
