# Projection

Tracks one active ID for lists and tables. When the selected ID changes, Bite wakes only the previously selected row and the newly selected row instead of every row in the list.

> **Compared to Solid 2 and React:**
> - Solid `createProjection`: Bite supports only row selection today, and you set the selected ID yourself. Solid derives any object or list from other reactive values. Solid 2 replaced `createSelector` with `createProjection`.
> - React: avoids passing `selectedId` down through every row or writing custom `React.memo` comparators.

## Type signature

```blood
pub struct Projection

pub fn Projection.new(source: u32, val: Option<u64>) -> Projection
pub fn Projection.is_selected(s: Projection, mut ctx: Cx, id: u64) -> bool
pub fn Projection.get(s: Projection, mut ctx: Cx) -> Option<u64>
pub fn Projection.untrack(s: Projection) -> Option<u64>
pub fn Projection.set(mut s: Projection, mut ctx: Cx, next: Option<u64>)
```

## Methods

- `s.is_selected(mut ctx, id)` — returns whether `id` is currently selected and subscribes this owner **only** to selection transitions involving `id`.
- `s.get(mut ctx)` — returns the current `Option<u64>` and subscribes to every selection change (use for a detail panel that needs to know which item is active).
- `s.untrack()` — reads the current selection without subscribing.
- `s.set(mut ctx, next)` — updates the selection. If unchanged, does nothing. Otherwise wakes only the old ID's subscriber, the new ID's subscriber, and any `s.get` reader.

## Example

```blood
// Inside each of 1,000 table rows (only 2 rows rerun on click!):
@derive(bite.Component)
fn view_row(app: App, mut ctx: bite.Cx, id: u64) -> bite.View {
    let active = app.selected.is_selected(mut ctx, id)
    bite.html"""
    <tr class:selected=${active} on:click=${ctx.on(select.with(id))}>
      <td>${id}</td>
    </tr>
    """
}

@derive(bite.EventHandler)
fn select(mut app: App, mut ctx: bite.Cx, id: u64) { app.selected.set(mut ctx, .Some(id)) }
```

## Caveats

- Allocate with `Ids.projection()`.
- Calling `s.get(mut ctx) == .Some(id)` inside a row defeats the O(1) optimization — always call `s.is_selected(mut ctx, id)` inside repeated items.

## Related

- `Signal<T>`, `Collection<T>`, `bite.for_each`, `Ids`
