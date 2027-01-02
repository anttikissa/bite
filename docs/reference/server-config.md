# Config & serve

Project configuration (`bite.toml`) and server entry points in `pkg/bite.server`, built on [Blood's first-party `http` package](https://blood-lang.org).

> **Zero JS runtime:** `pkg/bite.server` compiles to a standalone native Blood binary that idles around 2.8 MB RAM and handles tens of thousands of concurrent HTTP/SSE connections on a single core (see [Benchmarks](/benchmarks)).

## `bite.toml` reference

```toml
server = "myapp.server.main"          # optional native HTTP server entry
workers = "myapp.bots.main"           # optional string or list of worker entries
out_dir = "dist"                      # optional build output directory (default "dist")

[settings]                            # optional app-owned config table
bots = 50
reset_secs = 3600

[cron]                                # optional programs that bite serve runs at set times
"0 3 * * *" = "myapp.cleanup.main"    # every night at 03:00

[app]                                 # single app (or use [apps.<name>] for multiple); optional with server
entry = "myapp.client.root"           # required browser WASM entry
url = "/"                             # optional URL prefix (default "/")
css = "client/styles.css"             # optional base stylesheet
js = "client/bridge.js"               # optional JS module (served at <url>/app.js)
html = "index.html"                   # optional full custom HTML shell (replaces default page)
head = "head.html"                    # optional <head> fragment inserted into Bite's generated page
files = ["client/worklet.js"]         # optional static files (served at <url>/<filename>)

[app.wasm.engine]                     # optional extra WASM (served at <url>/engine.wasm)
entry = "myengine.root"
dir = "engine"                        # optional relative package directory
optimize = "speed"                    # "size" (default) or "speed"
```

### `[cron]`

Each line in `[cron]` starts one program at the given times:

```toml
[cron]
"0 3 * * *" = "myapp.cleanup.main"      # every night at 03:00
"*/10 * * * *" = "myapp.refresh.main"   # every 10 minutes
```

- The five fields are minute, hour, day of the month, month, and weekday. Times use the time zone of the machine.
- Each program has its own `main` function and runs as its own process. It gets the same environment and working directory as a worker. Return 0 on success. Bite logs any other result as a failure.
- Only `bite serve` runs the jobs. `bite dev` does not. To test a job, run `bite build`, then start the program from `dist/cron/`.
- A job never runs twice at the same time. If the previous run has not finished, Bite skips the new run and logs it.
- When Bite stops, it stops the job's own process. Programs that the job started can continue until they finish.
- Bite does not repeat runs that it missed while it was stopped.
- When daylight saving time skips a job's time, the job runs right after the change. When a time occurs twice, the job runs once.
- `[cron]` needs a `server`. Each time and each program can appear only once.

## CLI commands

- `bite new [DIR]` creates a new Bite project (`--template basic|bare|fullstack`, `--name NAME`, `-y`). Without `DIR`, it inspects the current directory: if empty or fresh, it offers to scaffold there without overwriting existing files; otherwise it offers to create a new subfolder.
- `bite dev` builds unoptimized dev targets into `dist/dev/`, serves the app, and watches the `.blh`, `.blood`, and `.css` files the app uses.
- `bite check` compiles `.blh` templates, updates generated dispatch files, and typechecks all apps, extra WebAssembly modules, `server`, `workers`, and `[cron]` entries without building binaries.
- `bite build` compiles production targets with fast defaults: thin LTO (`--opt z` or `--opt 3`) for WebAssembly modules and `--opt 1 --lto off` for `server`, `workers`, and `[cron]` jobs. Pass `bite build --full` for full LTO (`--lto full`, plus `--opt 3` on native binaries).
- `bite serve` starts the production server, supervises any configured `workers`, and runs `[cron]` jobs at their times. The server, workers, and running jobs stop when `bite serve` ends. On macOS and Linux, they also stop after a crash or a forced kill of `bite serve`.
- `bite update` checks GitHub for the latest Bite release, installs the required Blood toolchain if newer, and atomically replaces `~/.blood/bin/bite` and `~/.blood/share/bite/`. Pass `--check` to check without installing (exit 0 up to date, 1 update available, 2 error) or `--force` to reinstall the current release. Run `bite --version` to print the installed version.

## Loading config and `[settings]` in Blood

```blood
namespace bite.server

pub struct Settings { pub entries: Vec<toml.Entry> = [] }
pub struct Project { pub config: bite.Config, pub settings: Settings }

pub fn load_project(root: str) -> Result<Project, str> needs { std.sys.Fs }
pub fn load_active_project(root: str) -> Result<Project, str> needs { std.sys.Fs, std.sys.Env }
pub fn settings(root: str) -> Result<Settings, str> needs { std.sys.Fs, std.sys.Env }
```

`Settings` provides typed accessors: `str_or`, `int_or`, `u64_or`, `bool_or`, `float_or`, and `sub`.

## `bite.server.Config` and `serve`

```blood
namespace bite.server

pub struct Config {
    pub prod: bool = false
    pub port: u16 = 8173u16
    pub max_conns: u64 = DEFAULT_MAX_CONNS
    pub root: str = "."
    pub project: bite.Config = bite.Config {}
    pub host_dir: str = ""
    pub wasm_targets: Vec<WasmTarget> = []
    pub css_watches: Vec<CssWatch> = []
    pub shared_watch_dirs: Vec<str> = []
    pub proxies: Vec<ProxyRule> = []
    pub processes: Vec<ProcessSpec> = []
    pub enable_tick: bool = false
    pub watch_wasm: bool = true
    pub pages: Vec<PublicPage> = []
    pub missing_html: str = ""
    pub public_origin: str = ""
    pub build_id: str = ""
}

pub fn serve(move config: Config) needs {
    std.sys.Host,
    http.SseHub,
    AppRoutes,
} fails { std.sys.IoError, http.RouteConflict, BadConfig }

pub fn serve_static(move cfg: Config) needs {
    std.sys.Host,
} fails { std.sys.IoError, http.RouteConflict, BadConfig }
```

## Built-in routes

For each configured app at `<url>`, `BiteExchange` serves its HTML page, `<url>/app.wasm`, `<url>/styles.css` (base CSS plus tree-shaken colocated component CSS), `<url>/app.js`, extra `[app.wasm.*]` modules, and `files` (`.webmanifest` files get `application/manifest+json; charset=utf-8`), plus `/bite.js`, `/bite-web.js`, `/__hmr` (dev SSE), your `AppRoutes`, and any `ProxyRule` prefixes.

Set `head = "head.html"` to add titles, link previews, manifests, and touch icons without losing Bite's generated CSS, WASM preload, JS bridge, or HMR wiring (`{{app.base}}` expands to `""` at `/` or the app's URL prefix). An app cannot set both `html` and `head`. Custom Blood servers can also call `bite.server.render_app_shell(cfg, app, has_styles, head, shell_html)` directly.

## Related

- `Head`, `PublicPage`, `AppRoutes`, `bite.render_html`, `ProxyRule`, `ProcessSpec`
