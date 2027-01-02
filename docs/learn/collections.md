# Collections

When your app manages many records — todo items, chat messages, kanban cards, spreadsheet cells, or 10,000 employee rows — put them in a `Collection<T>`.

A `Collection<T>` maps `u64` record IDs to values of type `T`. Bite tracks the list of IDs separately from the contents of each row. When each row reads its own record, editing it leaves the parent list and the other rows alone.

> **Compared to Solid 2, React, and Redux:**
> - **SolidJS 2.0:** Solid has no direct equivalent. Solid's `createStore` tracks each property of nested objects and arrays. `Collection<T>` tracks whole records by ID and has built-in grouped lists. Use a `Signal<T>` for each field that must update on its own.
> - **React / Redux:** Think of `Collection<T>` as Redux Toolkit's `createEntityAdapter` combined with automatic per-row selectors.

## Creating and reading a collection

Allocate a `Collection<T>` from `Ids`:

```blood
@derive(Eq, bind.Pack, bite.Schema)
pub struct Card {
    pub title: str
    pub col: u32
}

@derive(bind.Pack, bite.Schema)
pub struct BoardApp {
    pub cards: bite.Collection<Card>
}

priv fn BoardApp.new() -> BoardApp {
    let ids = bite.Ids.new()
    BoardApp { cards: ids.collection() }
}
```

Read the IDs in the parent and each record in its own component. Unlike `app.count.get()` on a signal, collection methods such as `ids` and `get` take `mut ctx`:

```html
// Parent owner subscribes ONLY to the ID list (inserts/deletes/reorders)
@derive(bite.Component)
fn view(app: BoardApp, mut ctx: bite.Cx) -> bite.View {
    let ids = app.cards.ids(mut ctx)

    <ul>
      <for id in ids key id>
        <CardRow {id} />
      </for>
    </ul>
}

// Row owner subscribes ONLY to row `id`
@derive(bite.Component)
fn CardRow(app: BoardApp, mut ctx: bite.Cx, id: u64) -> bite.View {
    let .Some(card) = app.cards.get(mut ctx, id) else { return bite.none() }

    <li>{card.title.clone()}</li>
}
```

When you update row 42 with `Collection.modify`, only `CardRow` for ID 42 runs again. The parent list and the other 999 rows do zero work.

## Groups and cross-column DOM adoption

Many apps group records by a parent key — kanban columns, chat channels, or folder trees. `Collection<T>` supports groups natively:

- `Collection.put_grouped` inserts or updates a row and places its ID in a group list.
- `Collection.put_grouped_sorted` keeps a group ordered by ID (ideal for chronological message IDs).
- `Collection.group_ids` subscribes an owner only to one group's ID list.
- `Collection.move_grouped` moves a row from one group to another (or reorders within the same group) in a single atomic operation.

When you drag a card from "Todo" to "Done", the card moves between two keyed `<for>` loops in the same update. Bite keeps the card's DOM node and its `Local<T>` state, so an open editor stays open.

## Updating rows in place

Use `Collection.modify` to mutate fields of an existing row without manually reading and re-inserting:

```blood
app.cards.modify(mut ctx, card_id, { mut c =>
    c.title = next_title.clone()
})
```

Use `Collection.swap_order` to swap two rows in place in O(1), `Collection.remove` to delete a single row, `Collection.clear_group` to clear one group, and `Collection.clear` to empty the whole collection.

## Common problems

- **Reading `Collection.get` in the parent loop:** If the parent reads every row's fields before passing them down, editing one row reruns the parent. Pass only the `id` to `<CardRow {id} />` and call `Collection.get` inside the row.
- **Forgetting `.clone()` on borrowed fields:** `Collection.get` returns `Option<view T>` (a zero-copy [Blood view](https://blood-lang.org)). Clone the specific fields you interpolate into markup.
