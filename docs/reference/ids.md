# Ids

Monotonic allocator that assigns unique numeric IDs to every reactive primitive and `DomRef` in an application.

> **Why `Ids` exists:** In Blood, Bite's reactive handles are plain structs packed with `bind.Pack` for hot reload. Each handle identifies itself by a numeric ID. Creating all handles from one `Ids` allocator guarantees that no two fields ever collide on the same ID.

## Type signature

```blood
pub struct Ids

pub fn Ids.new() -> Ids
pub fn Ids.signal<T>(mut ids: Ids, move val: T) -> Signal<T>
pub fn Ids.projection(mut ids: Ids) -> Projection
pub fn Ids.collection<T>(mut ids: Ids) -> Collection<T>
pub fn Ids.local<T>(mut ids: Ids) -> Local<T>
pub fn Ids.dom_ref(mut ids: Ids) -> DomRef
pub fn Ids.query<K, T>(mut ids: Ids) -> Query<K, T>
pub fn Ids.loading(mut ids: Ids) -> Loading
pub fn Ids.errored(mut ids: Ids) -> Errored
pub fn Ids.memo<T>(mut ids: Ids) -> Memo<T>
```

## Methods

- `Ids.new()` — starts both ID counters at `1u32` (ID `0u32` is reserved for `URL_DEP`).
- `ids.signal(val)` — allocates a `Signal<T>` initialized with `val`.
- `ids.projection()` — allocates a `Projection` initialized to `.None`.
- `ids.collection()` — allocates an empty `Collection<T>`.
- `ids.local()` — allocates a `Local<T>` key for per-owner component state.
- `ids.dom_ref()` — allocates a unique `DomRef`.
- `ids.query()` — allocates an idle `Query<K, T>`.
- `ids.loading()` — allocates a `Loading` boundary.
- `ids.errored()` — allocates an `Errored` boundary.
- `ids.memo()` — allocates a `Memo<T>`.

## Example

```blood
priv fn App.new() -> App {
    let ids = bite.Ids.new()
    App {
        filter: ids.signal(Filter.All),
        items: ids.collection(),
        selected: ids.projection(),
        summary: ids.memo(),
        menu_open: ids.local(),
        feed: ids.query(),
        waiting: ids.loading(),
        errored: ids.errored(),
        input_ref: ids.dom_ref(),
    }
}
```

## Caveats

- Create one `Ids` per app struct in `App.new()`. Do not instantiate a second `Ids.new()` inside a helper struct unless you pass `mut ids: bite.Ids` into the helper so IDs stay globally unique.

## Related

- `Signal<T>`, `Collection<T>`, `Projection`, `Memo<T>`, `Local<T>`, `Query<K, T>`, `Loading`, `Errored`, `DomRef`
