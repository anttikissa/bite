# Async, Streams & Boundaries

Bite treats asynchronous loading, HTTP/SSE streaming, and error recovery as first-class reactive primitives. Browser requests run through `Cx`, state lives in `Async<T>` or `Query<K, T>`, and loading/error fallbacks come from `Loading`, `Errored`, and `loading`.

> **Compared to Solid 2, React, and TanStack Query:**
> - `Query<K, T>` is Bite's equivalent of [TanStack Query](https://tanstack.com/query) or Solid 2 async [`createMemo`](https://docs.solidjs.com/reference/solid-js/reactivity/create-memo): it keeps previous data visible while refreshing (`Refreshing`), cancels superseded requests automatically, and rejects stale out-of-order responses.
> - `loading` mirrors [Solid 2 `<Loading>`](https://docs.solidjs.com/reference/solid-js/components-jsx/loading): it shows a fallback only on initial load and keeps stale data visible during refresh.
> - `Loading` and `Errored` are [Solid `<Loading>`](https://docs.solidjs.com/reference/solid-js/components-jsx/loading) and [Solid `<Errored>`](https://docs.solidjs.com/reference/solid-js/components-jsx/errored) (or [React `<Suspense>`](https://react.dev/reference/react/Suspense) and an error boundary). A waiting subtree stays mounted but hidden.

## Stale-while-revalidate with `Query<K, T>`

Create `feed` with `ids.query()` in `App.new()`. In the event handler that opens a channel, start the request:

```blood
// Start a keyed GET request (cancels any earlier in-flight request automatically)
let req_id = app.feed.fetch_get(mut ctx, channel_id, "/api/messages?ch=${channel_id}", ctx.on(feed_loaded.with()))
```

In `feed_loaded`, handle `Event.Net` chunks and call `Query.resolve` or `Query.fail`. Both return `false` and ignore the reply if a newer request has already superseded `req_id`:

```blood
@derive(bite.EventHandler)
fn feed_loaded(mut app: App, mut ctx: bite.Cx, ev: bite.Event) {
    if ev is .Net { req_id, kind, status, data } {
        if kind == .Data && status == 200u16 {
            let parsed = decode_messages(data)
            let _ = app.feed.resolve(mut ctx, req_id, move parsed)
        } else if kind == .Error {
            let _ = app.feed.fail(mut ctx, req_id, bite.bytes_to_str(data))
        }
    }
}
```

## Streaming NDJSON and SSE with `LineFramer` & `SseSyncState`

HTTP responses from `ctx.stream_get` and Server-Sent Events from `ctx.sse` arrive as arbitrary byte chunks. Use `LineFramer` to split incoming chunks into complete newline-delimited lines across chunk boundaries without dropping partial UTF-8 bytes:

```blood
let lines = app.framer.feed(req_id, data, kind == .Done)
for line in lines {
    apply_ndjson_event(mut app, line, mut ctx)
}
```

For resilient SSE connections, store a `SseSyncState` on your app. It tracks `last_event_id`, deduplicates replayed sequence numbers with `SseSyncState.on_event`, computes exponential reconnect delays (1 s to 15 s) with `SseSyncState.on_disconnect`, and appends `?since=<id>` with `SseSyncState.resume_url`.

## Loading and error states with `Loading` and `Errored`

Wrap an async subtree in `Loading.show`, then in `Errored.show`:

```html
let body = <section>
  {bite.await_view(app.profile.state(mut ctx), { p => view_profile(p) })}
  {bite.await_view(app.feed.state(mut ctx), { f => view_feed(f) })}
</section>
let workspace = app.waiting.show(mut ctx, body, <div class="spinner">Loading workspace...</div>)
app.errored.show(mut ctx, workspace, { err, mut rctx =>
    <div class="err">{err} <button type="button" on:click={rctx.on(retry.with())}>Retry</button></div>
})
```

While any descendant emits `bite.suspend()` (via `bite.await_view` on `Async.Pending`), `Loading` hides the body and shows its fallback until every descendant is ready. If any descendant emits `bite.errored(msg)`, `Errored` removes the body and shows its fallback until you call `Errored.reset`.

When you want local fallback behavior that does not affect an enclosing `Loading`, use `bite.loading` instead.
