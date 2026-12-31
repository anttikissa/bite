# Query<K, T>

Keyed asynchronous query state machine with automatic request cancellation, stale-while-revalidate transitions, and race-condition guards.

> **Compared to TanStack Query, Solid 2, and SWR:**
> - [TanStack Query `useQuery`](https://tanstack.com/query/latest/docs/framework/react/reference/useQuery) / Solid 2 async [`createMemo`](https://docs.solidjs.com/reference/solid-js/reactivity/create-memo) / [SWR](https://swr.vercel.app): `Query<K, T>` tracks the active key (`K`), keeps the previous value visible while refreshing (`Async.Refreshing(T)`), automatically calls `cx.abort` on superseded requests, and ignores late responses whose `req_id` no longer matches.

## Type signature

```blood
pub struct Query<K, T>

pub fn Query.new<K, T>(source: u32) -> Query<K, T>
pub fn Query.state<K, T: std.Clone>(q: Query<K, T>, mut cx: Cx) -> Async<T>
pub fn Query.shown_key<K: std.Clone, T>(q: Query<K, T>, mut cx: Cx) -> Option<K>
pub fn Query.pending_key<K: std.Clone, T>(q: Query<K, T>, mut cx: Cx) -> Option<K>
pub fn Query.is_loading<K, T>(q: Query<K, T>, mut cx: Cx) -> bool
pub fn Query.active_req<K, T>(q: Query<K, T>) -> u32
pub fn Query.accepts<K, T>(q: Query<K, T>, req_id: u32) -> bool

pub fn Query.start<K: std.Clone, T: std.Clone>(mut q: Query<K, T>, mut cx: Cx, key: K, req_id: u32)
pub fn Query.fetch_get<K: std.Clone, T: std.Clone>(mut q: Query<K, T>, mut cx: Cx, key: K, url: str, on_res: Handler) -> u32
pub fn Query.stream_get<K: std.Clone, T: std.Clone>(mut q: Query<K, T>, mut cx: Cx, key: K, url: str, on_res: Handler) -> u32
pub fn Query.resolve<K: std.Clone, T>(mut q: Query<K, T>, mut cx: Cx, req_id: u32, move val: T) -> bool
pub fn Query.fail<K: std.Clone, T: std.Clone>(mut q: Query<K, T>, mut cx: Cx, req_id: u32, err: str) -> bool
pub fn Query.cancel<K: std.Clone, T: std.Clone>(mut q: Query<K, T>, mut cx: Cx)
```

## Key methods

- `q.fetch_get(mut cx, key, url, handler)` — aborts any earlier in-flight request, transitions `q` to `Pending` (or `Refreshing(old)` if data already exists), starts a GET fetch, and returns `req_id`.
- `q.stream_get(mut cx, key, url, handler)` — same as `fetch_get` for streaming responses.
- `q.start(mut cx, key, req_id)` — attaches a custom request (such as `cx.fetch_post`) to the query's lifecycle.
- `q.resolve(mut cx, req_id, val)` — commits `Async.Ready(val)` if `req_id` is still active; returns `false` and ignores stale replies if a newer request superseded it.
- `q.fail(mut cx, req_id, err)` — transitions to `Async.Failed { err, old }` if `req_id` is still active; returns `false` for stale replies.
- `q.cancel(mut cx)` — aborts the active request and settles `Refreshing(old)` back to `Ready(old)`.
- `q.state(mut cx)` / `q.shown_key(mut cx)` / `q.pending_key(mut cx)` / `q.is_loading(mut cx)` — reactive readers for `Ui.view`.

## Example

```blood
// Start load when switching channels:
let _ = a.channel_q.fetch_get(mut cx, ch_id, "/api/channels/${ch_id}", cx.on(Msg.ChannelLoaded))

// Handle reply safely (late replies from earlier channels are ignored automatically):
.ChannelLoaded => {
    if ev is .Net { req_id, kind, status, data } {
        if kind == .Data && status == 200u16 {
            let _ = a.channel_q.resolve(mut cx, req_id, decode_channel(data))
        } else if kind == .Error {
            let _ = a.channel_q.fail(mut cx, req_id, bite.bytes_to_str(data))
        }
    }
}
```

## Related

- `Async<T>`, `Loading`, `Errored`, `LineFramer`, `Cx`, `Ids`
