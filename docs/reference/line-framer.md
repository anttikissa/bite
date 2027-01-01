# LineFramer & SseSyncState

Streaming helpers for incremental newline-delimited data (`LineFramer`) and resilient Server-Sent Events reconnection (`SseSyncState`).

> **Why these exist:** Browser `fetch` streams (`ctx.stream_get`) deliver arbitrary byte chunks that split lines and multi-byte UTF-8 characters mid-stream. `LineFramer` buffers partial bytes per request ID and yields only complete UTF-8 lines. `SseSyncState` tracks your server's monotonic event cursor so reconnecting clients resume cleanly with `?since=<id>` and ignore duplicate replayed events.

## Type signature

```blood
pub struct LineFramer

pub fn LineFramer.new() -> LineFramer
pub fn LineFramer.reset(mut f: LineFramer, req_id: u32)
pub fn LineFramer.feed(mut f: LineFramer, req_id: u32, chunk: [u8], done: bool) -> Vec<str>

@derive(Copy, Eq, bind.Pack, bite.Schema)
pub struct SseSyncState {
    pub last_event_id: u64
    pub connected: bool
    pub retry_attempt: u32
}

pub fn SseSyncState.new() -> SseSyncState
pub fn SseSyncState.on_open(mut s: SseSyncState)
pub fn SseSyncState.on_event(mut s: SseSyncState, seq: u64) -> bool
pub fn SseSyncState.on_disconnect(mut s: SseSyncState) -> u32
pub fn SseSyncState.resume_url(s: SseSyncState, base: str) -> str
```

## `LineFramer` methods

- `LineFramer.new()` — creates an empty line framer (stores raw bytes across chunks; clears cleanly on HMR).
- `f.reset(req_id)` — discards buffered bytes and binds the framer to a new `req_id`.
- `f.feed(req_id, chunk, done)` — appends `chunk`, strips `\r\n` or `\n`, and returns every complete line ready to parse. When `done` is `true`, flushes any trailing partial line. Ignores chunks from stale `req_id`s.

## `SseSyncState` methods

- `s.on_open()` — marks `connected = true` and resets `retry_attempt` to `0`.
- `s.on_event(seq)` — accepts unnumbered (`seq == 0`) or strictly newer (`seq > last_event_id`) events and advances `last_event_id`. Returns `false` for duplicate or out-of-order replayed events.
- `s.on_disconnect()` — marks `connected = false` and returns an exponential backoff delay in milliseconds (`1000`, `2000`, `4000`, `8000`, capped at `15000`).
- `s.resume_url(base)` — appends `?since=<last_event_id>` (or `&since=...` if `base` already has a query string) when `last_event_id > 0`.

## Example

```blood
// Streaming NDJSON logs with LineFramer:
if ev is .Net { req_id, kind, data, .. } {
    if kind == .Data || kind == .Done {
        let lines = app.framer.feed(req_id, data, kind == .Done)
        for line in lines { push_log_line(mut app, line, mut ctx) }
    }
}

// Reconnecting an SSE stream with SseSyncState:
if kind == .Error {
    let delay_ms = app.sync.on_disconnect()
    let _ = ctx.timer(delay_ms, ctx.on(reconnect.with()))
}
// On timer fire:
let url = app.sync.resume_url("/api/events")
let _ = ctx.sse(url, ctx.on(stream_event.with()))
```

## Related

- `Cx`, `Query<K, T>`, `Event`, `Async<T>`
