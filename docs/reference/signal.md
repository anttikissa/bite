# Signal<T>

Holds a single reactive value. Reading via `Signal.get` subscribes the active owner or `Memo<T>`; writing via `Signal.set` wakes only its subscribers.

> **Compared to Solid 2, React, Svelte, and Vue:**
> - [Solid `createSignal`](https://docs.solidjs.com/reference/solid-js/reactivity/create-signal): `app.count.get()` reads the value and `app.count.set(v)` changes it. `app.count.untrack()` reads like `untrack(count)`.
> - [React `useState`](https://react.dev/reference/react/useState): similar mental model, except `Signal<T>` is fine-grained and lives on your app struct rather than relying on hook call order.
> - [Svelte `$state`](https://svelte.dev/docs/svelte/$state) / [Vue `ref`](https://vuejs.org/api/reactivity-core.html#ref): same concept with automatic tracking in components.

## Blood signatures

```blood
pub struct Signal<T>

pub fn Signal.new<T>(source: u32, move val: T) -> Signal<T>
pub fn Signal.get<T: std.Clone>(c: Signal<T>, mut ctx: Cx) -> T
pub fn Signal.untrack<T: std.Clone>(c: Signal<T>) -> T
pub fn Signal.set<T: Eq>(mut c: Signal<T>, mut ctx: Cx, move v: T)
```

## Methods

In `.blh`, use these calls on a field declared as `bite.Signal<T>` in your package. Access the field directly through a typed function parameter such as `app: App`.

- `app.count.get()` returns a copy. Components and memos subscribe to changes. Event handlers do not.
- `app.count.set(v)` replaces the value and wakes subscribers only if the value changed.
- `app.count.untrack()` skips the subscription for this read only. It keeps existing subscriptions intact.

Bite supplies the context in marked components and handlers. In a helper, declare `mut ctx: bite.Cx`. In a `.blood` file, pass it explicitly: `app.count.get(mut ctx)` and `app.count.set(mut ctx, v)`.

## Example

```blood
@derive(bind.Pack, bite.Schema)
pub struct CounterApp {
    pub count: bite.Signal<i64>
}

@derive(bite.EventHandler)
fn add(mut app: CounterApp) {
    app.count.set(app.count.get() + 1i64)
}

@derive(bite.Component)
fn view(app: CounterApp) -> bite.View {
    <button on:click={add}>Count: {app.count.get()}</button>
}
```

## Caveats

- Allocate signals with `ids.signal(initial)` in your app constructor.
- In a component or helper, read the signal into a local variable before passing its value to another call that takes `mut ctx`.
- `T` must implement `Eq`. Add `@derive(Eq)` to your own types.
- For large collections of records, use `Collection<T>` instead of `Signal<Vec<T>>` so editing one record does not rerun every row.

## Related

- `Ids`, `Collection<T>`, `Memo<T>`, `Projection`, `Local<T>`, `Cx`
