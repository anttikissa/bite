# Reactivity & State

Bite tracks the values each component reads. When a value changes, Bite reruns only the components and memos that depend on it. It then updates the parts of the page that changed.

## Reading and writing `Signal<T>`

As in the [starter counter](/docs/quick-start), `Counter` displays a number. The `add` handler changes it. Both read the same signal with `get()`.

```html
@derive(bite.Component)
fn Counter(app: App) -> bite.View {
    <button type="button" on:click={add}>Count: {app.count.get()}</button>
}

@derive(bite.EventHandler)
fn add(mut app: App) {
    app.count.set(app.count.get() + 1i64)
}
```

Each click runs `add` once. When `set()` changes the count, Bite runs `Counter` again. Setting the same value twice causes no extra update.

You can also write `let n = app.count.get()` and use `n` in a condition, a loop, or a helper. Bite tracks the read even when it happens outside the markup.

## Allocating handles with `Ids`

Every reactive handle carries a numeric ID. Allocate all handles once in your app constructor with `Ids` so no two fields ever share an ID:

```blood
priv fn App.new() -> App {
    let ids = bite.Ids.new()
    App {
        count: ids.signal(0i64),
        selected: ids.projection(),
        summary: ids.memo(),
        menu_open: ids.local(),
    }
}
```

## Derived values with `Memo<T>`

A `Memo<T>` caches a result. In [Todo](/examples/todo), the list depends on the filter and the tasks. Typing in the draft does not change either one, so Bite reuses the result.

The memo and collection methods take `mut ctx`. Declare `mut ctx: bite.Cx` in the component or helper that calls them. The filter is a signal, so read it with `get()` as usual.

```blood
let sum = app.summary.get(mut ctx, { mut ctx =>
    let filter = app.filter.get()
    let ids = app.items.ids(mut ctx)
    compute_summary(app, filter, ids, mut ctx)
})
```

Memos also support per-key caching with `Memo.get_key` and manual eviction with `Memo.evict_key`.

## O(1) active selection with `Projection`

If 1,000 rows check a signal with `app.selected_id.get() == .Some(row_id)`, changing the active row wakes all 1,000 rows. Use `Projection` instead:

```html
// Inside Row component: subscribes ONLY to changes affecting `id`
let active = app.selected.is_selected(mut ctx, id)

<tr class="Row" class:selected={active}>
  ...
</tr>
```

When `app.selected.set(mut ctx, .Some(new_id))` runs, Bite notifies only the previously selected row and the newly selected row — 2 component updates instead of 1,000.

## Per-instance state with `Local<T>`

Components in one app share the signals on `app`. When every mounted instance of a reusable child component needs its own private UI state (such as whether a card's dropdown menu is open), use `Local<T>`:

```blood
@derive(bite.EventHandler)
fn toggle_menu(mut app: App, mut ctx: bite.Cx) {
    let open = app.menu_open.of(mut ctx)
    app.menu_open.set(mut ctx, !open)
}
```

When a child component moves between columns via `Collection.move_grouped`, its `Local<T>` state travels with its DOM node. When the component unmounts, Bite drops its local state automatically.

## Common problems

- **Reading a fast-changing signal in a plain helper:** A helper shares its caller's subscriptions; a component owns its own. Make the helper a component, such as `<TodoForm />` in the Todo example.
- **Reading a fast-changing signal in a list container:** If the list reads `app.draft.get()`, typing runs the entire list again. Read the draft in the form instead.
- **Passing a borrowed `view` string straight into a template:** `Collection.get` returns `Option<view T>`. Clone owned fields (`it.text.clone()`) when embedding them in markup.
- **Creating duplicate IDs manually:** Always allocate handles from one `Ids` instance instead of calling `Signal.new(1u32, ...)` by hand.

For the full architectural deep dive — including diagrams and comparisons with Solid 2, Vue 3, Preact Signals, MobX, Lit, React, and blood-web — read [How Bite Works Under the Hood](/docs/concepts/how-bite-works).

> **How this compares at a glance:**
> - **[Vue 3](https://vuejs.org/guide/extras/reactivity-in-depth.html) / [MobX](https://mobx.js.org/understanding-reactivity.html) / [Preact Signals](https://preactjs.com/guide/v10/signals/):** Same execution rule — any reactive value read while a component runs subscribes that component automatically, and writes rerun only affected components. Unlike Vue and Preact, Bite skips virtual DOM diffing and patches static template holes directly.
> - **[Solid 2](https://docs.solidjs.com/concepts/reactivity):** Bite shares Solid 2's clear primitive names (`Signal<T>`, `Memo<T>`, `Projection`, `Loading`, `Errored`, `for_each`). Unlike Solid's run-once expression closures, Bite reruns the dirty component owner function so normal Blood control flow (`if`, `match`, `for`) and ownership rules work naturally.
> - **[React](https://react.dev/learn/render-and-commit):** Updating a `Signal<T>` never re-renders the parent subtree and never diffs a virtual DOM. There are no dependency arrays and no Rules of Hooks.
