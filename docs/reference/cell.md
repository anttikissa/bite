# Cell<T>

Holds a single reactive value. Reading via `Cell.get` subscribes the active owner or `Memo<T>`; writing via `Cell.set` wakes only its subscribers.

> **Compared to Solid 2, React, Svelte, and Vue:**
> - [Solid `createSignal`](https://docs.solidjs.com/reference/solid-js/reactivity/create-signal): direct equivalent. `cell.get(mut cx)` is calling the getter; `cell.set(mut cx, v)` is calling the setter.
> - [React `useState`](https://react.dev/reference/react/useState): similar mental model, except `Cell<T>` is fine-grained and lives on your app struct rather than relying on hook call order.
> - [Svelte `$state`](https://svelte.dev/docs/svelte/$state) / [Vue `ref`](https://vuejs.org/api/reactivity-core.html#ref): same concept with explicit Blood tracking via `Cx`.

## Type signature

```blood
pub struct Cell<T>

pub fn Cell.new<T>(cell: u32, move val: T) -> Cell<T>
pub fn Cell.get<T: std.Clone>(c: Cell<T>, mut cx: Cx) -> T
pub fn Cell.peek<T: std.Clone>(c: Cell<T>) -> T
pub fn Cell.set<T>(mut c: Cell<T>, mut cx: Cx, move v: T)
```

## Methods

- `c.get(mut cx)` — returns a clone of the current value and records a dependency on `c` in `cx`. Use inside `Ui.view` and `Memo.get`.
- `c.peek()` — returns a clone of the current value **without** subscribing. Use inside `Ui.on` event handlers.
- `c.set(mut cx, v)` — replaces the value and marks all subscribers of `c` dirty.

## Example

```blood
@derive(bind.Pack, bite.Schema)
pub struct CounterApp {
    pub count: bite.Cell<i64>
}

// Inside Ui.view:
let n = a.count.get(mut cx)
bite.html"<button on:click=${cx.on(Msg.Inc)}>Count: ${n}</button>"

// Inside Ui.on:
a.count.set(mut cx, a.count.peek() + 1i64)
```

## Caveats

- Allocate with `Cells.cell` rather than calling `Cell.new` manually.
- `Cell<T>` notifies subscribers on every `Cell.set`. If you want to skip writes when unchanged, compare against `c.peek()` before calling `c.set`.
- For large collections of records, use `Store<T>` instead of `Cell<Vec<T>>` so editing one record does not rerun every row.

## Related

- `Cells`, `Store<T>`, `Memo<T>`, `Selector`, `Local<T>`, `Cx`
