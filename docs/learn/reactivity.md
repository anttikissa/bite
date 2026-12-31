# Reactivity & State

Bite uses fine-grained dependency tracking. Every time a component's `view` function reads a reactive value through `Cx`, Bite records which owner read which cell. When an event handler writes to that cell, Bite reruns only the owners and memos that actually read it.

> **Compared to Solid 2, React, and Svelte:**
> - **SolidJS 2.0:** `Signal<T>` is [Solid's `createSignal`](https://docs.solidjs.com/reference/solid-js/reactivity/create-signal), `Memo<T>` is [`createMemo`](https://docs.solidjs.com/reference/solid-js/reactivity/create-memo), and `Projection` is [`createSelector`](https://docs.solidjs.com/reference/solid-js/reactivity/create-selector).
> - **React:** Unlike [React's `useState`](https://react.dev/reference/react/useState), updating a `Signal<T>` never re-renders the entire parent subtree. Only owners that read that cell update.
> - **Svelte 5 / Vue 3:** `Signal<T>` plays the same role as Svelte's `$state` or Vue's `ref`, and `Memo<T>` plays the same role as `$derived` or `computed`.

## Allocating handles with `Ids`

Every reactive handle carries a numeric cell ID. Allocate all handles once in your app constructor with `Ids` so no two fields ever share an ID:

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
// Inside view(): subscribes this owner to `a.count`
let n = a.count.get(mut cx)

// Inside on(): updates `a.count` and notifies subscribers
a.count.set(mut cx, a.count.untrack() + 1i64)
```

## Derived values with `Memo<T>`

A `Memo<T>` caches a derived value and recomputes it only when one of the cells it read changes. If the recomputed result equals the old value, downstream owners do not re-render at all.

```blood
let sum = a.summary.get(mut cx, { mut cx =>
    let ids = a.items.ids(mut cx)
    // Expensive filter or aggregation here
    compute_summary(a, ids, mut cx)
})
```

Memos also support per-key caching with `Memo.get_key` and manual eviction with `Memo.evict_key`.

## O(1) active selection with `Projection`

If 1,000 rows check `selected.get(mut cx) == Some(row_id)`, changing the active row wakes all 1,000 rows. Use `Projection` instead:

```blood
// Inside Row view(): subscribes ONLY to changes affecting `id`
let active = a.selected.is_selected(mut cx, id)
bite.html"<tr class:selected=${active}>...</tr>"
```

When `a.selected.set(mut cx, .Some(new_id))` runs, Bite notifies only the previously selected row and the newly selected row — 2 updates instead of 1,000.

## Per-instance state with `Local<T>`

App-level `Signal<T>` values are global across the app. When every mounted instance of a reusable child component needs its own private UI state (such as whether a card's dropdown menu is open), use `Local<T>`:

```blood
// Inside Card component: each mounted Card owner gets its own bool
let open = a.menu_open.of(mut cx)

// Toggle only this Card's local state
a.menu_open.set(mut cx, !open)
```

When a child component moves between columns via `Store.move_grouped`, its `Local<T>` state travels with its DOM node. When the component unmounts, Bite drops its local state automatically.

## Common problems

- **Reading a cell with `untrack()` inside `view()`:** The view renders once and never updates when the cell changes. Always use `.get(mut cx)` inside `view()`.
- **Passing a borrowed `view` string straight into `bite.html`:** `Store.get` returns `Option<view T>`. Clone owned fields (`it.text.clone()`) before passing them into `bite.html"""..."""`.
- **Creating duplicate cell IDs manually:** Always allocate handles from one `Ids` instance instead of calling `Signal.new(1u32, ...)` by hand.
