# Signal<T>

A `Signal<T>` holds one value. In `.blh`, read it with `app.count.get()` and change it with `app.count.set(value)`.

## Example in `.blh`

```html
@derive(bind.Pack, bite.Schema)
pub struct CounterApp {
    pub count: bite.Signal<i64>
}

pub fn CounterApp.new() -> CounterApp {
    let ids = bite.Ids.new()
    CounterApp { count: ids.signal(0i64) }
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

Clicking the button runs `add` once. When the count changes, Bite runs `view` again because it read the count.

## Methods

- `app.count.get()` returns a clone of the value. Components and memos subscribe to changes. Event handlers do not.
- `app.count.set(v)` replaces the value and wakes subscribers only if the value changed.

## When to pass `mut ctx`

In `.blh`, use `get()` and `set(value)` on a field declared as `bite.Signal<T>` in your package. Access the field directly through a typed function parameter such as `app: App`.

Bite supplies the context in marked components and handlers. In a helper, declare `mut ctx: bite.Cx`.

For nested fields, pass the context explicitly: `app.cart.count.get(mut ctx)` and `app.cart.count.set(mut ctx, v)`. Do the same for signals stored in local variables and for all signal calls in plain `.blood` files.

In a component or helper, read the signal into a local variable before passing its value to another call that takes `mut ctx`.

## Reading without a dependency

Use `app.count.untrack()` only if the component or memo should ignore changes to the count. This read adds no dependency and leaves existing dependencies intact. Event handlers already read the current value with `get()`.

## Blood signatures

```blood
pub struct Signal<T>

pub fn Signal.new<T>(source: u32, move val: T) -> Signal<T>
pub fn Signal.get<T: std.Clone>(c: Signal<T>, mut ctx: Cx) -> T
pub fn Signal.untrack<T: std.Clone>(c: Signal<T>) -> T
pub fn Signal.set<T: Eq>(mut c: Signal<T>, mut ctx: Cx, move v: T)
```

## Type requirements

- `get()` and `untrack()` require `std.Clone`.
- `set()` requires `Eq`. Add `@derive(Eq)` to your own types.
- For large collections of records, use `Collection<T>` instead of `Signal<Vec<T>>` so editing one record does not rerun every row.

> **Compared to Solid 2, React, Svelte, and Vue:**
> - [Solid `createSignal`](https://docs.solidjs.com/reference/solid-js/reactivity/create-signal): `app.count.get()` reads the value and `app.count.set(v)` changes it.
> - [React `useState`](https://react.dev/reference/react/useState): similar mental model, except `Signal<T>` is fine-grained and lives on your app struct rather than relying on hook call order.
> - [Svelte `$state`](https://svelte.dev/docs/svelte/$state) / [Vue `ref`](https://vuejs.org/api/reactivity-core.html#ref): same concept with automatic tracking in components.

## Related

- `Ids`, `Collection<T>`, `Memo<T>`, `Projection`, `Local<T>`, `Cx`
