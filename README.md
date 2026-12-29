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

## Version 0.0.26.3

Versions follow the Blood compiler version: `0.0.x.y` is tested on Blood `0.0.x` and may work on newer releases too. If Bite falls far behind the latest Blood release, it has either reached perfection -- or been abandoned.

See [CHANGELOG.md](CHANGELOG.md) for release history.

## Project status

Bite was born on 2026-12-28. Because version numbers track Blood compiler releases rather than framework maturity (`1.0` / `2.0`), progress is tracked in three phases:

| Phase | Goal | Progress | Status |
|---|---|---|---|
| **Phase 1: Feature parity** | Match modern React / Solid 2 app capabilities | ~65% | Core reactive UI, routing, portals, HMR, and async queries work; JS interop and Suspense remain |
| **Phase 2: Performance & footprint** | Within 10% of Solid 2 on DOM speed; less RAM than JS frameworks on real apps | ~75% | Already near Solid 1.9 on DOM speed, ahead on 1k-row RAM and server load; Solid 2 & wire-format checks remain |
| **Phase 3: Ideal Blood DX** | Find the best way to express DOM UI in Blood | ~15% | Next up -- `bite.html"""..."""` is our current best bet, but expect breaking changes or a full rewrite if a cleaner design emerges |

### Phase 1 checklist

| Area | Status | Notes |
|---|---|---|
| Signals / reactive stores | Done | `Cell<T>`, `Store<T>`, `Selector`, `Local<T>`; computed `Memo<T>` and context still to come |
| Keyed lists & DOM adoption | Done | `each` with minimal-move reordering and cross-container state preservation |
| Portals | Done | Render overlays (menus, dialogs) into `document.body` or any selector |
| Routing & smart `<a href>` | Done | `cx.url()`, `match_path`, History API link interception; route transitions still to come |
| Dev hot reloading (HMR) | Done | Auto-rebuild with `@derive(bite.Schema)` state preservation |
| Async, streaming & loading | Partial | `Query<K, T>`, `Async<T>`, `fetch`/`stream_get`/`sse`, auto-abort; coordinated Suspense and error boundaries still to come |
| DOM refs | Partial | `DomRef` supports focus, selection, scroll, animation, and geometry queries; arbitrary element/canvas/observer access still to come |
| Arbitrary JS / Web API interop | Planned | Clean zero-bundler bridge story for WebAudio, geolocation, `localStorage`, Canvas, and third-party JS |

## Benchmarks

### Server performance (Bite Blood server vs Bun)

Paired runs on Linux comparing `bite-server` (Blood `http` + `sql.sqlite`) against a parity `Bun.serve` + `bun:sqlite` implementation of the Slack backend (500 channels, ~9,800 seeded messages, live writes, multi-channel SSE fanout) and high-concurrency HTTP keep-alive connections. A SolidJS / SolidStart backend has not been measured yet.

| Workload | Winner | Bite (Blood) | Bun (baseline) |
|---|---|---|---|
| Idle HTTP server RAM | **Bite (-82% RSS)** | **3.1 MB** RSS (2.0 MB PSS) | 17.2 MB RSS (4.1 MB PSS) |
| 1,000 live SQLite+SSE users (31.9k SSE/s) | **Bite (-92% p99, -58% RAM)** | **1.4 ms** p99, **21 MB**, 37% CPU | 17.8 ms p99, 50 MB, 64% CPU |
| 1,500 live SQLite+SSE users (70.7k SSE/s) | **Bite (-97% p99, +32% SSE/s)** | **89.5 ms** p99, **24 MB**, 70% CPU | Saturated: 3,062 ms p99, 61 MB, 100% CPU |
| 20,000 HTTP conns (1 req/s each, 0 errs) | **Bite (-85% p99, -85% RAM)** | **3.5 ms** p99, **6.4 MB**, 77% CPU | 24.2 ms p99, 43.2 MB, 101% CPU |
| Max clean HTTP conns (0 errs, p99 < 10 ms) | **Bite (+50% conns, -82% RAM)** | **30,000 conns** (7.2 ms p99, 7.8 MB) | 20,000 conns (saturated at 25k) |

### Frontend performance (`js-framework-benchmark`, keyed)

Our Phase 2 target is **within 10% of Solid 2** on DOM speed and **lower memory than JS frameworks** on real apps. Paired 5-run keyed benchmarks below compare against `vanillajs-lite` (`1.000x`, lower is better), `vanillajs`, **Solid 1.9** (Solid 2 has not been measured yet), and React 19:

| Metric | Winner | `vanillajs-lite` | Solid 1.9 | Bite | React 19 |
|---|---|---|---|---|---|
| macOS Chrome 159 DOM geomean | **Solid 1.9 (-0.9%)** | 1.000x | **-0.9% (0.991x)** | +9.4% (1.094x) | +31.9% (1.319x) |
| Linux Chromium 158 DOM geomean | **`vanillajs` (-0.6%)** | 1.000x | +12.3% (1.123x) | **+8.0% (1.080x)** | +68.3% (1.683x) |
| Memory after 1,000 rows (`run1k`) | **`vanillajs-lite`** | **1.56 MB** | +64.7% (2.57 MB) | **+26.3% (1.97 MB)** | +178.2% (4.34 MB) |
| Idle memory (`ready`) | **`vanillajs-lite`** | **0.47 MB** | +6.4% (0.50 MB) | +55.3% (0.73 MB) | +142.6% (1.14 MB) |
| Transfer size (Brotli) | **`vanillajs-lite`** | **1.0 KB** | 4.5 KB | 49.6 KB (38.3 KB WASM + 11.3 KB host) | 57.8 KB |

Takeaways: Bite is already right on the ~10% line vs Solid 1.9 on macOS Chrome (**17% faster than React 19**), **3.8% faster than Solid 1.9** on Linux Chromium, and uses **23% less memory than Solid 1.9** and **55% less than React 19** at 1,000 rows. The remaining frontend gaps are idle WASM footprint and measuring directly against Solid 2.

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

Requires the Blood compiler (`0.0.26`). Install the `bite` CLI and browser bridge once from this repo:

```sh
./install.sh
```

This builds `~/.blood/bin/bite` and copies `host/bite.js` and `host/bite.min.js` to `~/.blood/share/bite/`.

## Create a new app

Every Bite app is **one Blood package** (no scaffolding generator needed):

```sh
blood new myapp
cd myapp
blood pkg add github:anttikissa/bite@v0.0.26.3 --path pkg/bite
```

Add `ffi: Ffi { symbols: ["bite_*"] }` to `package.blood`, implement `bite.Ui<Node>` in `client/main.blood`, and run:

```sh
bite dev
```

Open `http://127.0.0.1:4177`. `bite dev` compiles WASM automatically, serves a default HTML shell (or your own `index.html` and `client/styles.css`), and hot-reloads on save.

### Full-stack app (UI + API + workers in one project)

Add `pkg/bite.server` to the same project:

```sh
blood pkg add github:anttikissa/bite@v0.0.26.3 --path pkg/bite.server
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
