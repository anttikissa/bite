# AppRoutes, Access, Proxies & Supervisor

Extension points in `pkg/bite.server` for mounting custom Blood HTTP/SSE endpoints, app access checks, reverse proxies, supervised worker processes, and freestanding WASM import checks.

## Type signature

```blood
namespace bite.server

pub const ROUTE_APP_BASE: u32 = 1000u32

pub enum AppAccess {
    Public
    Private
    Deny { response: http.Response }
}

pub service AppRoutes {
    fn routes(mut b: http.RouterBuilder) fails { http.RouteConflict }
    fn handle(meta: http.RequestMeta, mut req: http.Request, body: http.CompletedBody) -> http.Outcome
    fn pull(meta: http.RequestMeta, flight: http.FlightId, mut out: std.bytes.Bytes) -> http.PullStep
    fn on_tick(now_ms: u64)
    fn on_close(meta: http.RequestMeta, reason: http.StreamCloseReason)
    fn access(app_url: str, _req: http.Request) -> AppAccess {
        if app_url == "/" { .Public } else { .Deny { response: http.Response.text(403u16, "Forbidden") } }
    }
}

pub layer AppRoutes.Empty: AppRoutes
pub layer AppRoutes.Static: AppRoutes

pub struct ProxyRule {
    pub prefix: str
    pub upstream: str
}

pub struct ProcessSpec {
    pub name: str
    pub program: str
    pub args: Vec<str>
    pub cwd: str = ""
    pub env: Option<Vec<str>> = .None
    pub dev_entry: str = ""
    pub dev_sources: Vec<str> = []
    pub restart_backoff_ms: u64 = 500u64
    pub max_backoff_ms: u64 = 10000u64
    pub stop_timeout_ms: u64 = 2000u64
}

pub fn check_same_origin(req: http.Request, public_origin: str = "") -> bool
pub fn check_wasm_bytes(b: [u8]) -> Option<str>
pub fn check_wasm_files(paths: Vec<str>) -> u8 needs { std.sys.Fs, std.sys.Stdio }
```

## `AppRoutes` and `access`

Implement `layer MyRoutes: bite.server.AppRoutes` to register your own API, SSE, redirect, or dynamic SSR endpoints. Start route IDs at `bite.server.ROUTE_APP_BASE` (`1000u32`) or higher.

- `routes(mut b)` — adds routes to Blood's `http.RouterBuilder`.
- `handle(meta, mut req, body)` — answers matched requests with `http.Outcome.Reply(...)` or `http.Outcome.Sse { ... }`.
- `access(app_url, req)` — checks access for every app page, WASM, CSS, JS, static file, and proxied path under `app_url`. Runs before caches, `304`, and Markdown negotiation. `.Private` and `.Deny` always send `Cache-Control: private, no-store`. Non-root apps fail closed with `403` unless `access` allows the request. Explicit API routes in `routes()` must check access themselves.
- `on_tick(now_ms)` — periodic timer hook when `Config.enable_tick` is `true` (runs every 50 ms).
- `on_close(meta, reason)` — runs when a client disconnects.

```blood
fn access(app_url: str, req: http.Request) -> bite.server.AppAccess {
    if app_url == "/admin" {
        if is_admin(req) { return .Private }
        return .Deny { response: http.Response.text(403u16, "Forbidden") }
    }
    .Public
}
```

## `ProxyRule` & `ProcessSpec`

- `ProxyRule` forwards requests matching `prefix` and `prefix/*` to `upstream` using Blood's `http.PipeLane`.
- `ProcessSpec` supervises sibling native binaries with crash backoff and reverse-order clean shutdown (`SIGINT`/`SIGTERM`). On macOS and Linux, the processes also stop if the supervising server crashes or is killed by force. Each process then has `stop_timeout_ms` to exit after `SIGTERM`.

## `check_same_origin`

Verifies that a mutating HTTP request originates from the same origin (CSRF protection for cookie-authenticated `AppRoutes` endpoints). Safe methods (`GET`, `HEAD`, `OPTIONS`) always pass. For mutating methods (`POST`, `PUT`, `PATCH`, `DELETE`), it rejects duplicate `Sec-Fetch-Site`, `Origin`, `Host`, or `X-Forwarded-Proto` headers, any `Sec-Fetch-Site` value other than `same-origin` (blocking both `cross-site` and `same-site`), `Origin: null`, and any `Origin` that does not match `public_origin` (or `Host` + `X-Forwarded-Proto` when `public_origin` is empty).

```blood
if !bite.server.check_same_origin(req) {
    return http.Outcome.Reply(http.Response.text(403u16, "Cross-site request rejected"))
}
```

## `check_wasm_bytes`

Parses a compiled `.wasm` binary directly in Blood and verifies that it declares no imports. Used automatically by `bite build` and `bite --check-wasm`.

## Related

- `Config`, `PublicPage`, `bite.render_html`
