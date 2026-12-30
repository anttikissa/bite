# AppRoutes, Proxies & Supervisor

Extension points in `pkg/bite.server` for mounting custom Blood HTTP/SSE endpoints, reverse proxies, supervised child server processes, and freestanding WASM import checks.

## Type signature

```blood
namespace bite.server

pub const ROUTE_APP_BASE: u32 = 1000u32

pub service AppRoutes {
    fn routes(mut b: http.RouterBuilder) fails { http.RouteConflict }
    fn handle(meta: http.RequestMeta, mut req: http.Request, body: http.CompletedBody) -> http.Outcome
    fn pull(meta: http.RequestMeta, flight: http.FlightId, mut out: std.bytes.Bytes) -> http.PullStep
    fn on_tick(now_ms: u64)
    fn on_close(meta: http.RequestMeta, reason: http.StreamCloseReason)
}

pub layer AppRoutes.Empty: AppRoutes

pub struct ProxyRule {
    pub prefix: str
    pub upstream: str
}

pub struct ProcessSpec {
    pub name: str
    pub program: str
    pub dev_entry: str
    pub dev_dir: str
    pub args: Vec<str>
    pub cwd: str
    pub restart_backoff_ms: u64
    pub max_backoff_ms: u64
    pub stop_timeout_ms: u64
}

pub fn check_wasm_bytes(b: [u8]) -> Option<str>
pub fn check_wasm_files(paths: Vec<str>) -> u8 needs { std.sys.Fs, std.sys.Stdio }
pub fn detect_app_layout(root: str) -> AppLayout needs { std.sys.Fs }
pub fn serve_file_response(
    req: http.Request,
    path: str,
    content_type: str,
    cache_control: str,
    allow_br: bool
) -> http.Response needs { std.sys.Fs }
```

## `AppRoutes`

Implement `layer MyRoutes: bite.server.AppRoutes` to register your own API, SSE, redirect, or dynamic SSR endpoints. Start your route IDs at `bite.server.ROUTE_APP_BASE` (`1000u32`) or higher so they never collide with Bite's built-in asset routes.

- `routes(mut b)` — adds routes to [Blood's `http.RouterBuilder`](https://blood-lang.org). Use `http.RoutePolicy { route_kind: .Sse }` for SSE streams.
- `handle(meta, mut req, body)` — answers matched requests with `http.Outcome.Reply(...)` or `http.Outcome.Sse { ... }`.
- `on_tick(now_ms)` — periodic timer hook when `Config.enable_tick` is `true` (runs every 50 ms).
- `on_close(meta, reason)` — runs when a client disconnects (note: `BiteExchange` already unsubscribes `http.SseHub` automatically).

## `ProxyRule` & `ProcessSpec`

- `ProxyRule` forwards all requests matching `prefix` and `prefix/*` to `upstream` using Blood's zero-copy `http.PipeLane` (supporting streaming and SSE).
- `ProcessSpec` supervises auxiliary native binaries alongside the main server, restarting them with exponential backoff on crashes and stopping them cleanly on `SIGINT`/`SIGTERM`.

## `check_wasm_bytes`

Parses a compiled `.wasm` binary directly in Blood and verifies that it declares **zero imports** (no WASI, no JS glue imports). Returns `.None` when clean, or `.Some(error_message)` listing any offending import. Used automatically by `bite build` and `bite --check-wasm`.

## Related

- `Config`, `PublicPage`, `bite.render_html`
