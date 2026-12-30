# Cells

Monotonic allocator that assigns unique numeric IDs to every reactive primitive and `DomRef` in an application.

> **Why `Cells` exists:** In Blood, Bite's reactive handles are plain structs packed with `bind.Pack` for hot reload. Each handle identifies itself by a `u32` cell ID. Creating all handles from one `Cells` allocator guarantees that no two fields ever collide on the same ID.

## Type signature

```blood
pub struct Cells

pub fn Cells.new() -> Cells
pub fn Cells.cell<T>(mut c: Cells, move val: T) -> Cell<T>
pub fn Cells.selector(mut c: Cells) -> Selector
pub fn Cells.store<T>(mut c: Cells) -> Store<T>
pub fn Cells.local<T>(mut c: Cells) -> Local<T>
pub fn Cells.dom_ref(mut c: Cells) -> DomRef
pub fn Cells.query<K, T>(mut c: Cells) -> Query<K, T>
pub fn Cells.boundary(mut c: Cells) -> Boundary
pub fn Cells.memo<T>(mut c: Cells) -> Memo<T>
pub fn Cells.context<T>(mut c: Cells) -> Context<T>
```

## Methods

- `Cells.new()` — starts cell and ref counters at `1u32` (ID `0u32` is reserved for `URL_DEP`).
- `cs.cell(val)` — allocates a `Cell<T>` initialized with `val`.
- `cs.selector()` — allocates a `Selector` initialized to `.None`.
- `cs.store()` — allocates an empty `Store<T>`.
- `cs.local()` — allocates a `Local<T>` key for per-owner component state.
- `cs.dom_ref()` — allocates a unique `DomRef`.
- `cs.query()` — allocates an idle `Query<K, T>`.
- `cs.boundary()` — allocates a `Boundary`.
- `cs.memo()` — allocates a `Memo<T>`.
- `cs.context()` — allocates a `Context<T>`.

## Example

```blood
priv fn App.new() -> App {
    let cs = bite.Cells.new()
    App {
        filter: cs.cell(Filter.All),
        items: cs.store(),
        selected: cs.selector(),
        summary: cs.memo(),
        menu_open: cs.local(),
        theme: cs.context(),
        feed: cs.query(),
        boundary: cs.boundary(),
        input_ref: cs.dom_ref(),
    }
}
```

## Caveats

- Create one `Cells` per app struct in `App.new()`. Do not instantiate a second `Cells.new()` inside a helper struct unless you pass `mut cs: bite.Cells` into the helper so IDs stay globally unique.

## Related

- `Cell<T>`, `Store<T>`, `Selector`, `Memo<T>`, `Local<T>`, `Context<T>`, `Query<K, T>`, `Boundary`, `DomRef`
