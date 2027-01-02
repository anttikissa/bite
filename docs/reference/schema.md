# bite.Schema & bind.Pack

Compile-time state fingerprinting (`@derive(bite.Schema)`) and binary serialization (`@derive(bind.Pack)`) power Bite's state-preserving hot reload (HMR) and type-safe message passing.

> **How HMR keeps your state:** When you save a `.blh` or `.blood` file during `bite dev`, the browser asks the running WASM module to pack its app state (`bind.Pack`) tagged with `App.schema_hash()`. The new WASM module compares hashes; if the schema matches, it unpacks your live state and mounts cleanly with your open modals, filter settings, and collection rows intact. If you changed struct fields, the hash differs and Bite performs a clean cold restart instead of corrupting memory.

## Type signature

```blood
pub trait Schema {
    fn schema_hash() -> u64
}

pub fn derive_schema(s: std.meta.Schema) -> std.meta.DerivePlan
pub fn combine_schema(a: u64, b: u64) -> u64
```

## Example

```blood
@derive(Copy, Eq, bind.Pack, bite.Schema)
pub enum Filter { All, Active, Done }

@derive(Eq, bind.Pack, bite.Schema)
pub struct TodoItem {
    pub text: str
    pub done: bool
}

@derive(bind.Pack, bite.Schema)
pub struct TodoApp {
    pub items: bite.Collection<TodoItem>
    pub filter: bite.Signal<Filter>
    pub next_id: u64
}
```

Derive `bite.Schema` on the app struct and on every type inside it. Bite compares the hashes for you during a hot reload.

## Built-in implementations

`bite.Schema` and `bind.Pack` are implemented for all Bite state primitives (`Signal<T>`, `Collection<T>`, `Projection`, `Memo<T>`, `Local<T>`, `Query<K, T>`, `Async<T>`, `Loading`, `Errored`, `DomRef`, `SseSyncState`, `PopoverPos`) as well as Blood primitives, `str`, `Vec<T>`, `Option<T>`, and tuples.

Create each `Handler` in the component. It cannot be packed with the app state.

## Related

- `Program<S>`, `Ids`, `Signal<T>`, `Collection<T>`, `Async<T>`
