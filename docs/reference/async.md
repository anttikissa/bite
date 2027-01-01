# Async<T> & loading

`Async<T>` is Bite's standard 5-state enum for asynchronous values, paired with `loading`, `await_view`, `await_result`, `suspend`, and `errored` view helpers.

> **Compared to Solid 2 and React:**
> - `loading` mirrors [Solid 2 `<Loading>`](https://docs.solidjs.com/reference/solid-js/components-jsx/loading): it shows `fallback` only before usable data arrives (`Idle` or `Pending`) and keeps showing stale data during `Refreshing(T)` or `Failed { old: .Some(T), .. }`.
> - `await_view` and `suspend()` make an enclosing `Loading` show its fallback, like reading pending data under [Solid `<Loading>`](https://docs.solidjs.com/reference/solid-js/components-jsx/loading) or [React `<Suspense>`](https://react.dev/reference/react/Suspense).

## Type signature

```blood
@derive(Eq)
pub enum Async<T> {
    Idle
    Pending
    Ready(T)
    Refreshing(T)
    Failed { err: str, old: Option<T> }
}

pub fn Async.is_pending<T>(a: Async<T>) -> bool

pub struct LoadingOpts { pub fallback: View }
pub fn loading<T, R: IntoHole>(src: Async<T>, opts: LoadingOpts, ready: T -> R) -> View

pub fn suspend() -> View
pub fn errored(message: str) -> View
pub fn await_view<T, R: IntoHole>(src: Async<T>, ready: T -> R) -> View
pub fn await_result<T, E, R: IntoHole>(res: Result<T, E>, fmt_err: E -> str, ready: T -> R) -> View
```

## Helpers

- `Async.is_pending(app)` — returns `true` for `.Pending` and `.Refreshing(_)`.
- `loading(src, LoadingOpts { fallback }, ready)` — local loading guard that does not affect an enclosing `Loading`. Keeps old data visible during `Refreshing` and `Failed { old: .Some(v) }`.
- `await_view(src, ready)` — returns `ready(v)` for `Ready(v)` / `Refreshing(v)`, emits `suspend()` for `Pending`, renders nothing for `Idle`, and emits `errored(err)` for `Failed` (unless stale `old` data is available).
- `await_result(res, fmt_err, ready)` — turns a Blood `Result<T, E>` into `ready(v)` or `errored(fmt_err(e))`.
- `suspend()` — tells the nearest enclosing `Loading` to show its fallback.
- `errored(msg)` — tells the nearest enclosing `Errored` to show its fallback.

## Example

```blood
let state = app.profile.state(mut ctx)

// Option 1: local fallback (no enclosing Loading required)
let card = bite.loading(
    state,
    bite.LoadingOpts { fallback: bite.html"<div class='skeleton'>Loading...</div>" },
    { p => bite.html"<h2>${p.name}</h2>" },
)

// Option 2: use the enclosing Loading and Errored
let body = bite.await_view(state, { p => bite.html"<h2>${p.name}</h2>" })
```

## Hot reload behavior

`Async<T>` implements `bind.Pack` so HMR snapshots preserve loaded data cleanly: `.Pending` packs as `.Idle` and `.Refreshing(v)` packs as `.Ready(v)` because in-flight network requests cannot survive a module reload.

## Related

- `Loading`, `Errored`, `Query<K, T>`, `LineFramer`, `Cx`
