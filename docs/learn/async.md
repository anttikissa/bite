# Async, Streams & Boundaries

Bite treats asynchronous loading, HTTP/SSE streaming, and error recovery as first-class reactive primitives. Browser requests run through `Cx`, state lives in `Async<T>` or `Query<K, T>`, and loading/error fallbacks come from `Loading`, `Errored`, and `loading`.

> **Compared to Solid 2, React, and TanStack Query:**
> - `Query<K, T>` is Bite's equivalent of [TanStack Query](https://tanstack.com/query) or Solid 2 async [`createMemo`](https://docs.solidjs.com/reference/solid-js/reactivity/create-memo): it keeps previous data visible while refreshing (`Refreshing`), cancels superseded requests automatically, and rejects stale out-of-order responses.
> - `loading` mirrors [Solid 2 `<Loading>`](https://docs.solidjs.com/reference/solid-js/components-jsx/loading): it shows a fallback only on initial load and keeps stale data visible during refresh.
> - `Loading` and `Errored` are [Solid `<Loading>`](https://docs.solidjs.com/reference/solid-js/components-jsx/loading) and [Solid `<Errored>`](https://docs.solidjs.com/reference/solid-js/components-jsx/errored) (or [React `<Suspense>`](https://react.dev/reference/react/Suspense) and an error boundary). A waiting subtree stays mounted but hidden.

## Stale-while-revalidate with `Query<K, T>`

Allocate a `Query<K, T>` from `Ids`:

```blood
// Start a keyed GET request (cancels any earlier in-flight request automatically)
let req_id = a.feed.fetch_get(mut cx, channel_id, "/api/messages?ch=${channel_id}", cx.on(Msg.FeedNet))
```

In `on()`, handle `Event.Net` chunks and call `Query.resolve` or `Query.fail`. Both return `false` and ignore the reply if a newer request has already superseded `req_id`:

```blood
.FeedNet => {
    if ev is .Net { req_id, kind, status, data } {
        if kind == .Data && status == 200u16 {
            let parsed = decode_messages(data)
            let _ = a.feed.resolve(mut cx, req_id, move parsed)
        } else if kind == .Error {
            let _ = a.feed.fail(mut cx, req_id, bite.bytes_to_str(data))
        }
    }
}
```

## Streaming NDJSON and SSE with `LineFramer` & `SseSyncState`

HTTP responses from `cx.stream_get` and Server-Sent Events from `cx.sse` arrive as arbitrary byte chunks. Use `LineFramer` to split incoming chunks into complete newline-delimited lines across chunk boundaries without dropping partial UTF-8 bytes:

```blood
let lines = a.framer.feed(req_id, data, kind == .Done)
for line in lines {
    apply_ndjson_event(mut a, line, mut cx)
}
```

For resilient SSE connections, store a `SseSyncState` on your app. It tracks `last_event_id`, deduplicates replayed sequence numbers with `SseSyncState.on_event`, computes exponential reconnect delays (1 s to 15 s) with `SseSyncState.on_disconnect`, and appends `?since=<id>` with `SseSyncState.resume_url`.

## Loading and error states with `Loading` and `Errored`

Wrap an async subtree in `Loading.show`, then in `Errored.show`:

```blood
let body = bite.html"""
<section>
  ${bite.await_view(a.profile.state(mut cx), { p => view_profile(p) })}
  ${bite.await_view(a.feed.state(mut cx), { f => view_feed(f) })}
</section>
"""
let workspace = a.waiting.show(mut cx, body, bite.html"<div class='spinner'>Loading workspace...</div>")
a.errored.show(
    mut cx,
    workspace,
    { err, mut cx => bite.html"<div class='err'>${err} <button on:click=${cx.on(Msg.Retry)}>Retry</button></div>" },
)
```

While any descendant emits `bite.suspend()` (via `bite.await_view` on `Async.Pending`), `Loading` hides the body and shows its fallback until every descendant is ready. If any descendant emits `bite.errored(msg)`, `Errored` removes the body and shows its fallback until you call `Errored.reset`.

When you want local fallback behavior that does not affect an enclosing `Loading`, use `bite.loading` instead.
