# Reactivity & State

Bite uses fine-grained dependency tracking. Every time a component's `view` function reads a reactive value through `Cx`, Bite records which owner read which value. When an event handler changes that value, Bite reruns only the owners and memos that actually read it.

> **Compared to Solid 2, React, and Svelte:**
> - **SolidJS 2.0:** `Signal<T>` is [Solid's `createSignal`](https://docs.solidjs.com/reference/solid-js/reactivity/create-signal), `Memo<T>` is [`createMemo`](https://docs.solidjs.com/reference/solid-js/reactivity/create-memo), and `Projection` covers the active-row use of `createProjection`.
> - **React:** Unlike [React's `useState`](https://react.dev/reference/react/useState), updating a `Signal<T>` never re-renders the entire parent subtree. Only owners that read that signal update.
> - **Svelte 5 / Vue 3:** `Signal<T>` plays the same role as Svelte's `$state` or Vue's `ref`, and `Memo<T>` plays the same role as `$derived` or `computed`.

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

Use `Signal.get` inside `view` or `Memo.get` to subscribe the current owner. Use `Signal.untrack` inside `on` event handlers when you want the current value without adding a subscription.

```blood
// Inside view(): subscribes this owner to `app.count`
let n = app.count.get(mut ctx)

// Inside on(): updates `app.count` and notifies subscribers
app.count.set(mut ctx, app.count.untrack() + 1i64)
```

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

If 1,000 rows check `selected.get(mut ctx) == Some(row_id)`, changing the active row wakes all 1,000 rows. Use `Projection` instead:

```blood
// Inside Row view(): subscribes ONLY to changes affecting `id`
let active = app.selected.is_selected(mut ctx, id)
bite.html"<tr class:selected=${active}>...</tr>"
```

When `app.selected.set(mut ctx, .Some(new_id))` runs, Bite notifies only the previously selected row and the newly selected row — 2 updates instead of 1,000.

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

- **Reading a signal with `untrack()` inside a component:** The view renders once and does not update when the signal changes. Always use `.get(mut ctx)` inside a component.
- **Passing a borrowed `view` string straight into `bite.html`:** `Collection.get` returns `Option<view T>`. Clone owned fields (`it.text.clone()`) before passing them into `bite.html"""..."""`.
- **Creating duplicate IDs manually:** Always allocate handles from one `Ids` instance instead of calling `Signal.new(1u32, ...)` by hand.
