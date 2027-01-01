# Collection<T>

Reactive keyed record collection (`u64 -> T`) with optional grouped ID lists. Tracks reads per row ID, per group ID, and on the global ID list so editing one row wakes only the component showing that row.

> **Compared to Solid 2, React, and Redux:**
> - Solid `createStore`: a different tool. It tracks each property of nested objects and arrays. `Collection<T>` tracks whole records by `u64` ID, and has groups for kanban boards, channels, and folders.
> - Redux Toolkit `createEntityAdapter`: similar normalized ID + lookup model, with reactive tracking built in.

## Type signature

```blood
pub struct Collection<T>

pub fn Collection.new<T>(source: u32) -> Collection<T>
pub fn Collection.get<T>(s: Collection<T>, mut ctx: Cx, id: u64) -> Option<view T>
pub fn Collection.untrack<T>(s: Collection<T>, id: u64) -> Option<view T>
pub fn Collection.ids<T>(s: Collection<T>, mut ctx: Cx) -> Vec<u64>
pub fn Collection.untrack_ids<T>(s: Collection<T>) -> Vec<u64>
pub fn Collection.len<T>(s: Collection<T>, mut ctx: Cx) -> u64
pub fn Collection.seed<T>(mut s: Collection<T>, id: u64, move row: T)
pub fn Collection.seed_grouped<T>(mut s: Collection<T>, id: u64, group: u64, move row: T)
pub fn Collection.put<T>(mut s: Collection<T>, mut ctx: Cx, id: u64, move row: T)
pub fn Collection.put_grouped<T>(mut s: Collection<T>, mut ctx: Cx, id: u64, group: u64, move row: T)
pub fn Collection.put_grouped_sorted<T>(mut s: Collection<T>, mut ctx: Cx, id: u64, group: u64, move row: T)
pub fn Collection.group_ids<T>(s: Collection<T>, mut ctx: Cx, group: u64) -> Vec<u64>
pub fn Collection.untrack_group_ids<T>(s: Collection<T>, group: u64) -> Vec<u64>
pub fn Collection.move_grouped<T>(mut s: Collection<T>, mut ctx: Cx, id: u64, dest_group: u64, before_id: u64)
pub fn Collection.modify<T>(mut s: Collection<T>, mut ctx: Cx, id: u64, f: (mut T) -> ())
pub fn Collection.swap_order<T>(mut s: Collection<T>, mut ctx: Cx, a: u64, b: u64)
pub fn Collection.remove<T>(mut s: Collection<T>, mut ctx: Cx, id: u64)
pub fn Collection.clear_group<T>(mut s: Collection<T>, mut ctx: Cx, group: u64)
pub fn Collection.clear<T>(mut s: Collection<T>, mut ctx: Cx)
```

## Reading methods

- `s.get(mut ctx, id)` — subscribes only to row `id` and returns `Option<view T>` (a zero-copy [Blood view](https://blood-lang.org)).
- `s.untrack(id)` — reads row `id` without subscribing.
- `s.ids(mut ctx)` / `s.len(mut ctx)` — subscribes to structural changes (inserts, removals, swaps) of the global ID list.
- `s.group_ids(mut ctx, group)` — subscribes only to the ID list of `group`.

## Writing methods

- `s.seed(id, move row)` / `s.seed_grouped(id, group, move row)` — inserts or replaces rows without `Cx`, for initial setup in `App.new()`.
- `s.put(mut ctx, id, move row)` — inserts or replaces row `id`.
- `s.put_grouped(mut ctx, id, group, move row)` — inserts/updates row `id` and appends it to `group` if new.
- `s.put_grouped_sorted(mut ctx, id, group, move row)` — same, maintaining ascending `id` order inside `group`.
- `s.move_grouped(mut ctx, id, dest_group, before_id)` — moves row `id` to `dest_group` right before `before_id` (or at the end if `before_id == 0u64`). Paired with `bite.for_each`, Bite adopts the live DOM node across containers without remounting.
- `s.modify(mut ctx, id, { mut row => ... })` — mutates row `id` in place and wakes only subscribers of `id`.
- `s.swap_order(mut ctx, a, b)` — swaps two IDs in the global order list.
- `s.remove(mut ctx, id)` / `s.clear_group(mut ctx, group)` / `s.clear(mut ctx)` — deletes rows and wakes affected lists.

## Example

```blood
// Parent column subscribes only to its column's ID list:
let ids = app.cards.group_ids(mut ctx, col_id)
bite.html"<section>${bite.for_each(ids, { id => id }, { id => view_card.with(id) })}</section>"

// Card owner subscribes only to its own row:
let .Some(card) = app.cards.get(mut ctx, id) else { return bite.none() }
let title = card.title.clone()
bite.html"<article class='Card'>${title}</article>"

// Moving a card to another column adopts its DOM + Local<T> state:
app.cards.move_grouped(mut ctx, card_id, next_col, 0u64)
```

## Common problems

- **Returning a borrowed field directly to `bite.html`:** Because `Collection.get` returns `Option<view T>`, copy strings or values you interpolate (`let title = card.title.clone()`).
- **Calling `Collection.get` for every item inside the parent view:** That subscribes the parent to every row. Delegate row rendering to a component with `bite.for_each`.

## Related

- `Ids`, `bite.for_each`, `Projection`, `Local<T>`, `Memo<T>`
