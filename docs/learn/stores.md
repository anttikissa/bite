# Stores

When your app manages a collection of records — todo items, chat messages, kanban cards, spreadsheet cells, or 10,000 employee rows — put them in a `Store<T>`.

A `Store<T>` maps `u64` record IDs to values of type `T`. Every read and write is tracked at the granularity of an individual row ID or group ID, so editing one row never wakes up other rows or the parent list.

> **Compared to Solid 2, React, and Redux:**
> - **SolidJS 2.0:** `Store<T>` serves the same role as [Solid's `createStore`](https://docs.solidjs.com/concepts/stores) for normalized entity collections, with built-in grouped lists so you do not need separate projection arrays.
> - **React / Redux:** Think of `Store<T>` as Redux Toolkit's `createEntityAdapter` combined with automatic per-row selectors.

## Creating and reading a store

Allocate a `Store<T>` from `Ids`:

```blood
@derive(Eq, bind.Pack, bite.Schema)
pub struct Card {
    pub title: str
    pub col: u32
}

@derive(bind.Pack, bite.Schema)
pub struct BoardApp {
    pub cards: bite.Store<Card>
}

priv fn BoardApp.new() -> BoardApp {
    let ids = bite.Ids.new()
    BoardApp { cards: ids.store() }
}
```

Read the list of IDs in the parent owner and read each row inside its child owner:

```blood
// Parent owner subscribes ONLY to the ID list (inserts/deletes/reorders)
.Root => {
    let ids = a.cards.ids(mut cx)
    bite.html"<ul>${bite.for_each(ids, { id => id }, { id => Node.Row { id } })}</ul>"
}

// Row owner subscribes ONLY to row `id`
.Row { id } => {
    let .Some(card) = a.cards.get(mut cx, id) else { return bite.none() }
    let title = card.title.clone()
    bite.html"<li>${title}</li>"
}
```

When you update row 42 with `Store.modify`, only `Node.Row { id: 42 }` reruns. The parent list and the other 999 rows do zero work.

## Grouped collections and cross-column DOM adoption

Many apps group records by a parent key — kanban columns, chat channels, or folder trees. `Store<T>` supports groups natively:

- `Store.put_grouped` inserts or updates a row and places its ID in a group list.
- `Store.put_grouped_sorted` keeps a group ordered by ID (ideal for chronological message IDs).
- `Store.group_ids` subscribes an owner only to one group's ID list.
- `Store.move_grouped` moves a row from one group to another (or reorders within the same group) in a single atomic operation.

When a keyed child moves from one `bite.for_each` list to another during the same flush (for example, dragging a card from "Todo" to "Done"), Bite **adopts** the existing DOM node and its `Local<T>` state instead of destroying and recreating it.

## Updating rows in place

Use `Store.modify` to mutate fields of an existing row without manually reading and re-inserting:

```blood
a.cards.modify(mut cx, card_id, { mut c =>
    c.title = next_title.clone()
})
```

Use `Store.swap_order` to swap two rows in place in O(1), `Store.remove` to delete a single row, `Store.clear_group` to clear one group, and `Store.clear` to empty the whole store.

## Common problems

- **Reading `Store.get` in the parent loop:** If the parent reads every row's fields before passing them down, editing one row reruns the parent. Pass only the `id` into `Node.Row { id }` and call `Store.get` inside the row.
- **Forgetting `.clone()` on borrowed fields:** `Store.get` returns `Option<view T>` (a zero-copy [Blood view](https://blood-lang.org)). Clone the specific fields you interpolate into `bite.html`.
