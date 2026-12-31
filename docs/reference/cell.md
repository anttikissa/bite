# Signal<T>

Holds a single reactive value. Reading via `Signal.get` subscribes the active owner or `Memo<T>`; writing via `Signal.set` wakes only its subscribers.

> **Compared to Solid 2, React, Svelte, and Vue:**
> - [Solid `createSignal`](https://docs.solidjs.com/reference/solid-js/reactivity/create-signal): direct equivalent. `cell.get(mut cx)` is calling the getter; `cell.set(mut cx, v)` is calling the setter.
> - [React `useState`](https://react.dev/reference/react/useState): similar mental model, except `Signal<T>` is fine-grained and lives on your app struct rather than relying on hook call order.
> - [Svelte `$state`](https://svelte.dev/docs/svelte/$state) / [Vue `ref`](https://vuejs.org/api/reactivity-core.html#ref): same concept with explicit Blood tracking via `Cx`.

## Type signature

```blood
pub struct Signal<T>

pub fn Signal.new<T>(cell: u32, move val: T) -> Signal<T>
pub fn Signal.get<T: std.Clone>(c: Signal<T>, mut cx: Cx) -> T
pub fn Signal.peek<T: std.Clone>(c: Signal<T>) -> T
pub fn Signal.set<T>(mut c: Signal<T>, mut cx: Cx, move v: T)
```

## Methods

- `c.get(mut cx)` — returns a clone of the current value and records a dependency on `c` in `cx`. Use inside `Ui.view` and `Memo.get`.
- `c.untrack()` — returns a clone of the current value **without** subscribing. Use inside `Ui.on` event handlers.
- `c.set(mut cx, v)` — replaces the value and marks all subscribers of `c` dirty.

## Example

```blood
@derive(bind.Pack, bite.Schema)
pub struct CounterApp {
    pub count: bite.Signal<i64>
}

// Inside Ui.view:
let n = a.count.get(mut cx)
bite.html"<button on:click=${cx.on(Msg.Inc)}>Count: ${n}</button>"

// Inside Ui.on:
a.count.set(mut cx, a.count.untrack() + 1i64)
```

## Caveats

- Allocate with `Ids.cell` rather than calling `Signal.new` manually.
- `Signal<T>` notifies subscribers on every `Signal.set`. If you want to skip writes when unchanged, compare against `c.untrack()` before calling `c.set`.
- For large collections of records, use `Store<T>` instead of `Signal<Vec<T>>` so editing one record does not rerun every row.

## Related

- `Ids`, `Store<T>`, `Memo<T>`, `Projection`, `Local<T>`, `Cx`
