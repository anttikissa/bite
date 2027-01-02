# bite.for_each

Renders a keyed list of child components. When items are added, removed, or reordered, Bite computes the Longest Increasing Subsequence (LIS) to move the minimum number of DOM nodes while preserving each owner's DOM state and `Local<T>` state.

> **Compared to Solid 2, React, Svelte, and Vue:**
> - [Solid `<For>`](https://docs.solidjs.com/reference/solid-js/components-jsx/for): direct equivalent with explicit `u64` key extraction (`key: T -> u64`).
> - [React lists with `key`](https://react.dev/learn/rendering-lists) / [Svelte `{#each items as item (item.id)}`](https://svelte.dev/docs/svelte/each) / [Vue `v-for :key`](https://vuejs.org/guide/essentials/list.html): same keyed identity guarantee, PLUS cross-container DOM adoption when a key moves between two `bite.for_each` lists in the same flush!

## Type signature

```blood
pub fn for_each<T, A: bind.Pack>(xs: [T], key: T -> u64, item: T -> ComponentCall<A>) -> Hole
```

## Parameters

- `xs: [T]` — slice or `Vec<T>` of items (commonly IDs from `Collection.ids` or `Collection.group_ids`).
- `key: T -> u64` — extracts a stable unique `u64` identity key for each item.
- `item: T -> ComponentCall<A>` — names the component for each item, such as `{ id => view_row.with(id) }`.

## Return value

Returns a `Hole` (`Hole.Kids`) to interpolate directly inside `bite.html"""..."""`.

## Example

In Blood HTML (`.blh`), write `<for ... key ...>` directly:

```html
let visible_ids = app.summary.get(mut ctx, ...).visible

<ul class="list">
  <for id in visible_ids key id>
    <TodoRow {id} />
  </for>
</ul>
```

In plain `.blood` files, call `bite.for_each`:

```blood
bite.html"""
<ul class="list">
  ${bite.for_each(visible_ids, { id => id }, { id => TodoRow.with(id) })}
</ul>
"""
```

### Cross-column adoption (Kanban)

When a card moves from column 0 to column 2 via `Collection.move_grouped`, column 0's `bite.for_each` releases the key and column 2's `bite.for_each` claims it in the same flush. Bite moves the existing DOM element directly into column 2 with zero remounts and keeps its `Local<T>` state intact.

## Caveats & common problems

- **Keys must be unique within a list:** Duplicate `u64` keys cause extra work and ambiguous adoption.
- **Pass small arguments:** Pass only the `id: u64` (and small layout flags if needed) to `view_row.with(id)`, and read the row inside `view_row` with `Collection.get`.
- **Stateless SSR (`bite.render_html`):** `bite.for_each` shows separate components, so it requires `bite.render_app` (or `bite.for_each_view` for stateless HTML rendering).

## Related

- `bite.for_each_view`, `Collection<T>`, `Local<T>`, `Projection`
