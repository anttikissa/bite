# Signal<T>

Holds a single reactive value. Reading via `Signal.get` subscribes the active owner or `Memo<T>`; writing via `Signal.set` wakes only its subscribers.

> **Compared to Solid 2, React, Svelte, and Vue:**
> - [Solid `createSignal`](https://docs.solidjs.com/reference/solid-js/reactivity/create-signal): direct equivalent. `count.get(mut cx)` calls the getter and `count.set(mut cx, v)` calls the setter. `count.untrack()` reads like `untrack(count)`.
> - [React `useState`](https://react.dev/reference/react/useState): similar mental model, except `Signal<T>` is fine-grained and lives on your app struct rather than relying on hook call order.
> - [Svelte `$state`](https://svelte.dev/docs/svelte/$state) / [Vue `ref`](https://vuejs.org/api/reactivity-core.html#ref): same concept with explicit Blood tracking via `Cx`.

## Type signature

```blood
pub struct Signal<T>

pub fn Signal.new<T>(source: u32, move val: T) -> Signal<T>
pub fn Signal.get<T: std.Clone>(c: Signal<T>, mut cx: Cx) -> T
pub fn Signal.untrack<T: std.Clone>(c: Signal<T>) -> T
pub fn Signal.set<T: Eq>(mut c: Signal<T>, mut cx: Cx, move v: T)
```

## Methods

- `c.get(mut cx)` — returns a clone of the current value and records a dependency on `c` in `cx`. Use inside `Ui.view` and `Memo.get`.
- `c.untrack()` — returns a clone of the current value **without** subscribing. Use inside `Ui.on` event handlers.
- `c.set(mut cx, v)` — replaces the value and wakes its subscribers. If `v` equals the current value, does nothing.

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
- `T` must implement `Eq`. Add `@derive(Eq)` to your own types.
- For large collections of records, use `Collection<T>` instead of `Signal<Vec<T>>` so editing one record does not rerun every row.

## Related

- `Ids`, `Collection<T>`, `Memo<T>`, `Projection`, `Local<T>`, `Cx`
