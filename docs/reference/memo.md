# Memo<T>

Cached derived computation that tracks every reactive read made inside its closure, recomputes lazily when any dependency changes, and skips waking downstream owners when the new output equals the cached output.

> **Compared to Solid 2, React, Svelte, and Vue:**
> - [Solid `createMemo`](https://docs.solidjs.com/reference/solid-js/reactivity/create-memo): direct equivalent, including equality short-circuiting.
> - [React `useMemo`](https://react.dev/reference/react/useMemo): unlike React, Bite tracks dependencies automatically — you never maintain a manual dependency array.
> - [Svelte `$derived`](https://svelte.dev/docs/svelte/$derived) / [Vue `computed`](https://vuejs.org/api/reactivity-core.html#computed): same reactive caching model, plus keyed memo caching via `Memo.get_key`.

## Type signature

```blood
pub struct Memo<T>

pub fn Memo.new<T>(source: u32) -> Memo<T>
pub fn Memo.get<T: bind.Pack>(m: Memo<T>, mut ctx: Cx, compute: (mut Cx) -> T) -> T
pub fn Memo.get_key<T: bind.Pack>(m: Memo<T>, mut ctx: Cx, key: u64, compute: (mut Cx) -> T) -> T
pub fn Memo.evict_key<T>(m: Memo<T>, mut ctx: Cx, key: u64)
```

## Methods

- `m.get(mut ctx, compute)` — computes and caches a single value (`key = 0u64`), subscribing the caller to changes in its serialized output.
- `m.get_key(mut ctx, key, compute)` — computes and caches an independent derived value per `u64` key (for example, one layout summary per chat channel or kanban column).
- `m.evict_key(mut ctx, key)` — removes a cached entry for `key` to free memory when a key is no longer needed.

## Example in `.blh`

The memo reads the filter signal and the task IDs. A change to either makes Bite recompute the summary the next time it is needed. Reading the draft outside the memo does not affect the summary.

```blood
@derive(Eq, bind.Pack, bite.Schema)
pub struct TodoSummary {
    pub visible: Vec<u64>
    pub rem: u64
    pub done: u64
}

// In a component:
let sum = app.summary.get(mut ctx, { mut ctx =>
    let flt = app.filter.get()
    let all_ids = app.items.ids(mut ctx)
    compute_summary(app, flt, all_ids, mut ctx)
})
```

## Caveats

- `T` must implement `bind.Pack` (add `@derive(bind.Pack)` on your struct). Bite compares packed bytes to detect unchanged outputs.
- Allocate with `Ids.memo()`.
- Keep `compute` pure: do not queue network or DOM commands inside a memo closure.

## Related

- `Signal<T>`, `Collection<T>`, `Ids`, `bite.Schema`
