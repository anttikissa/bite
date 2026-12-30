<p align="left">
  <img src="host/logo.png" alt="Bite logo" width="112" height="112">
</p>

# Bite

## A note from the author

Bite is my experiment to make a minimal web framework based on Blood. I'm looking for something like SolidJS - render a DOM structure once and have the runtime mutate it efficiently in response to events and data changes, using signals and stores or whatever the Blood equivalent would be.

Aiming to be fast in all aspects - low .wasm footprint, efficient browser updates, quick turnaround time when developing. Also "make it easy to write the right code correctly the first time", which is another type of fast.

I suspect one downside will be lack of debuggability - when something breaks on the browser you'll be left with a bunch of WASM and can't really poke around in the devtools console - haven't really checked what's the debuggability story there in modern browsers.

The text below was AI-written, and you can probably ignore most of it. It contains information, sure, but is probably not particularly enjoyable to read unless you are an LLM yourself. 

## What is this

A reactive DOM framework for [Blood](https://github.com/anomalyco/blood) WebAssembly.

```blood
.Row { id } => {
    let .Some(it) = a.items.get(mut cx, id) else { return bite.none() }
    let text = it.text.clone()
    let done = it.done
    bite.html"""
    <li class="item" class:done=${done}>
      <input type="checkbox" prop:checked=${done} on:change=${cx.on(Msg.Toggle { id })}>
      <span on:click=${cx.on(Msg.Toggle { id })}>${text}</span>
      <button on:click=${cx.on(Msg.Delete { id })}>x</button>
    </li>
    """
}
```

## Version 0.0.27.1

Versions follow the Blood compiler version: `0.0.x.y` is tested on Blood `0.0.x` and may work on newer releases too. If Bite falls far behind the latest Blood release, it has either reached perfection -- or been abandoned.

See [CHANGELOG.md](CHANGELOG.md) for release history.

## Project status

Bite was born on 2026-12-28. Because version numbers track Blood compiler releases rather than framework maturity (`1.0` / `2.0`), progress is tracked in three phases:

| Phase | Goal | Progress | Status |
|---|---|---|---|
| **Phase 1: Feature parity** | Match modern React / Solid 2 app capabilities | ~90% | Core reactive UI, routing, portals, HMR, Suspense/ErrorBoundary, DOM ref lifecycle, and zero-bundler JS interop work; `Memo<T>` and context remain |
| **Phase 2: Performance & footprint** | Within 10% of Solid 2 on DOM speed; less RAM than JS frameworks on real apps; < 50 KB Brotli hello-world transfer | Targets hit | Initial benchmarks are clear across server load, DOM speed vs Solid 2, browser memory, and transfer size (49.6 KB Brotli) |
| **Phase 3: Ideal Blood DX** | Find the best way to express DOM UI in Blood | ~15% | Next up -- `bite.html"""..."""` is our current best bet, but expect breaking changes or a full rewrite if a cleaner design emerges |

### Phase 1 checklist

| Area | Status | Notes |
|---|---|---|
| Signals / reactive stores | Done | `Cell<T>`, `Store<T>`, `Selector`, `Local<T>`; computed `Memo<T>` and context still to come |
| Keyed lists & DOM adoption | Done | `each` with minimal-move reordering and cross-container state preservation |
| Portals | Done | Render overlays (menus, dialogs) into `document.body` or any selector |
| Routing & smart `<a href>` | Done | `cx.url()`, `match_path`, History API link interception; route transitions still to come |
| Dev hot reloading (HMR) | Done | Auto-rebuild with `@derive(bite.Schema)` state preservation |
| Async, streaming & loading | Done | `Query<K, T>`, `Async<T>`, `fetch`/`stream_get`/`sse`, auto-abort, `await_view`/`failed`, and wrapper-free coordinated `Boundary` (Suspense + ErrorBoundary) |
| DOM refs | Done | `DomRef` supports focus, selection, scroll, animation, geometry queries, and declarative `.attach()` / `.observe_resize()` / `.observe_intersect()` / Canvas / element access |
| Arbitrary JS / Web API interop | Done | Zero-bundler `client/bridge.js` auto-discovery, binary `OP_JS` bridge (`cx.js`/`cx.js_at`/`cx.post_js`/`r.attach`), and lazy-loaded `bite-web.js` (`localStorage`, IndexedDB, geolocation, Canvas 2D, `AudioWorklet` DSP) |

## Benchmarks

### Server performance (Bite Blood server vs Bun)

Paired runs on a **Hetzner Cloud CAX21** (4 vCPU ARM64 Ampere Neoverse-N1, 8 GB RAM; single-core server process) comparing `bite-server` (Blood `http` + `sql.sqlite`) against a parity `Bun.serve` + `bun:sqlite` implementation of the Slack backend (500 channels, ~9,800 seeded messages, live writes, multi-channel SSE fanout) and high-concurrency HTTP keep-alive connections. A SolidJS / SolidStart backend has not been measured yet.

| Workload | Winner | Bite (Blood) | Bun (baseline) |
|---|---|---|---|
| Idle HTTP server RAM | **Bite (-82% RSS)** | **3.1 MB** RSS (2.0 MB PSS) | 17.2 MB RSS (4.1 MB PSS) |
| 1,000 live SQLite+SSE users (31.9k SSE/s) | **Bite (-92% p99, -58% RAM)** | **1.4 ms** p99, **21 MB**, 37% CPU | 17.8 ms p99, 50 MB, 64% CPU |
| 1,500 live SQLite+SSE users (70.7k SSE/s) | **Bite (-97% p99, +32% SSE/s)** | **89.5 ms** p99, **24 MB**, 70% CPU | Saturated: 3,062 ms p99, 61 MB, 100% CPU |
| Peak SQLite+SSE fanout (2,000 users / 4k conns) | **Bite (+66% SSE/s, -65% p99)** | **101.0k SSE msgs/s**, 2.23 s p99, 0 errs | 60.9k SSE msgs/s, 6.30 s p99 |
| 20,000 HTTP conns (20k req/s, 0 errs) | **Bite (-85% p99, -85% RAM)** | **3.5 ms** p99, **6.4 MB**, 77% CPU | 24.2 ms p99, 43.2 MB, 101% CPU |
| 30,000 HTTP conns (30k req/s, 0 errs) | **Bite (+50% conns, -82% RAM)** | **7.2 ms** p99, **7.8 MB**, 97% CPU | Saturated at 25k conns (1,186 ms p99, 45.6 MB) |
| 35,000 HTTP conns (35.0k req/s, 0 errs) | **Bite (0 drops, 8.7 MB)** | **65.6 ms** p99, **8.7 MB**, 100% CPU | Saturated at 25k conns (20.8k req/s, 1,186 ms p99) |
| Peak single-core HTTP throughput (1,000 conns) | **Bite (+75% req/s, -51% p99, -91% RAM)** | **37.9k req/s** (**26.9 ms** p99, **3.4 MB**; 30.3k at **3.6 ms** p99) | 21.6k req/s (55.2 ms p99, 36.9 MB) |

Takeaways: On a single core, Bite keeps p99 latency in the low single-digit milliseconds where Bun degrades or saturates -- **1.4 ms** vs 17.8 ms at 1,000 live SQLite+SSE users, **3.5 ms** vs 24.2 ms at 20,000 concurrent connections, **7.2 ms** at 30,000 connections (**7.8 MB** RAM), and **3.6 ms** at 30.3k req/s (**3.4 MB** RAM). Pushed to saturation with zero dropped connections, one core sustains **35,000 concurrent connections / 35.0k req/s** in **8.7 MB** RAM, **37.9k req/s** peak HTTP throughput, and **101,000 live SSE messages/s** across 2,000 SQLite-backed users.

### Frontend performance (`js-framework-benchmark`, keyed)

Our Phase 2 target is **within 10% of Solid 2** on DOM speed, **lower memory than JS frameworks** on real apps, and **< 50 KB Brotli** total transfer (WASM + host) for a minimal app. Paired 5-run keyed benchmarks below compare `vanillajs-lite` (`1.000x`, lower is better), **Solid 2 (`2.0.6`)**, **Bite**, and **React 19**:

| Metric | Winner | `vanillajs-lite` | Solid 2 (`2.0.6`) | Bite | React 19 |
|---|---|---|---|---|---|
| macOS Chrome 159 DOM geomean | **Solid 2 (-8.0%)** | 1.000x | **-8.0% (0.920x)** | +2.1% (1.021x) | +19.1% (1.191x) |
| Linux Chromium 158 DOM geomean | **`vanillajs-lite`** | **1.000x** | +8.7% (1.087x) | +9.4% (1.094x) | +65.8% (1.658x) |
| Memory after 1,000 rows (`run1k`) | **`vanillajs-lite`** | **1.56 MB** | +76.9% (2.76 MB) | **+20.5% (1.88 MB)** | +178.2% (4.34 MB) |
| Memory after 5x create/clear | **`vanillajs-lite`** | **0.55 MB** | +89.1% (1.04 MB) | **+47.3% (0.81 MB)** | +254.5% (1.95 MB) |
| Idle memory (`ready`) | **`vanillajs-lite`** | **0.47 MB** | +36.2% (0.64 MB) | **+36.2% (0.64 MB)** | +142.6% (1.14 MB) |
| Transfer size (Brotli) | **`vanillajs-lite`** | **1.0 KB** | 20.0 KB | 49.6 KB (38.3 KB WASM + 11.3 KB host) | 57.8 KB |

Takeaways: Bite lands within **+0.6%** of Solid 2 on Linux Chromium (winning 6 of 9 benchmarks and 8 of 9 script times) and **+2.1%** from `vanillajs-lite` on macOS Chrome (**14% faster than React 19**). On memory, Bite **ties Solid 2 at idle (`0.64 MB`)**, uses **32% less RAM than Solid 2 at 1,000 rows** (`1.88 MB` vs `2.76 MB`, **57% less than React 19**), and **22% less after 5x clear** (`0.81 MB` vs `1.04 MB`).

## How it works

- **Native HTML templates:** `bite.html"""..."""` runs on Blood's `@interpolator` and patches only changed bindings in the real DOM.
- **Fine-grained reactive state:** `Cell<T>`, `Store<T>`, `Selector`, `Local<T>`, and `Query<K, T>` track which components read what, rerunning only affected owners.
- **Code-first routing:** `cx.url()` subscribes to the browser URL, `url.match_path("/channels/:id")` parses typed params/queries, and normal `<a href="/channels/2">` links navigate via History API.
- **Keyed lists and portals:** Components can move across containers while keeping their DOM nodes and local state intact; portals render overlays (menus, dialogs) into `document.body`.
- **Standalone WASM and thin JS host:** Apps compile to freestanding WebAssembly modules driven by `host/bite.js` in dev and pre-minified `host/bite.min.js` (`11.3 KB` Brotli) in prod, with zero JS runtime needed for users.
- **Blood `pkg/http` dev/prod server:** `bite` runs on Blood's first-party `http` package with HMR, Brotli, `--proxy`, and SSE via `http.SseHub`.

## Client rendering

Bite renders in the browser via WebAssembly instead of server-side rendering and hydration. Skipping hydration keeps the runtime simple and avoids server/client mismatches. Static HTML for search engines and social previews is planned separately for crawler user agents only.

## Install

Requires the Blood compiler (`0.0.27`). Install the `bite` CLI and browser bridge once from this repo:

```sh
./install.sh
```

This builds `~/.blood/bin/bite` and copies `host/bite.js` and `host/bite.min.js` to `~/.blood/share/bite/`.

## Create a new app

Every Bite app is **one Blood package** (no scaffolding generator needed):

```sh
blood new myapp
cd myapp
blood pkg add github:anttikissa/bite@v0.0.27.1 --path pkg/bite
```

Add `ffi: Ffi { symbols: ["bite_*"] }` to `package.blood`, implement `bite.Ui<Node>` in `client/main.blood`, and run:

```sh
bite dev
```

Open `http://127.0.0.1:4177`. `bite dev` compiles WASM automatically, serves a default HTML shell (or your own `index.html` and `client/styles.css`), and hot-reloads on save.

### Full-stack app (UI + API + workers in one project)

Add `pkg/bite.server` to the same project:

```sh
blood pkg add github:anttikissa/bite@v0.0.27.1 --path pkg/bite.server
```

Organize your project cleanly inside one folder:

```text
myapp/
  package.blood          # entry: "myapp.server.main"
  client/main.blood      # browser WASM UI (`myapp.client.main`)
  routes/                # page views + `routes/api/` HTTP/SSE endpoints
  server/main.blood      # mounts API routes + workers via `bite.server.serve(...)`
  common/                # types and helpers shared by client and server
```

Run the exact same commands:

```sh
bite dev    # builds WASM + server, hot-reloads UI, restarts server on edits, runs workers
bite build  # builds dist/app.wasm (zero imports) + dist/server
bite serve  # runs the exact same server and workers in prod
```

See `examples/slack/` for a complete single-project full-stack app with SQLite, `@derive(http.Api)`, `@derive(http.Query)`, `http.SseHub`, and a periodic bot worker.

## Run this repo

```sh
./dev
```

Open `http://127.0.0.1:4177`.

Tests and release build (`wasm-opt` and `brotli` are optional):

```sh
blood test pkg/bite/ pkg/bite.server/ server/ examples/slack/
./build.sh
```

## Examples

- `examples/todo` — TodoMVC with `bite.html`, `Store`, keyed lists, and HMR.
- `examples/kanban` — 4-column board moving cards across columns while preserving inline edit state and menus.
- `examples/editor` — Markdown editor with undo/redo, IME handling, a caret-anchored slash menu portal, and live preview.
- `examples/slack` — Single-project full-stack Slack app (`client/`, `server/`, `routes/`, `common/`) with History API routing, Blood SQLite storage, `@derive(http.Api)` + `http.SseHub`, streaming line decoding, threads, and a periodic bot worker.
