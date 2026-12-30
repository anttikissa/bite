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
| **Phase 2: Performance & footprint** | Within 10% of Solid 2 on DOM speed; less RAM than JS frameworks on real apps; < 50 KB Brotli hello-world transfer | Targets hit | Benchmarks on Blood `0.0.27` are clear across server load, DOM speed vs Solid 2, browser memory, and transfer size (43.4 KB Brotli hello world) |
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

Paired runs on a **Hetzner Cloud CAX21** (4 vCPU ARM64 Ampere Neoverse-N1, 8 GB RAM; single-core server process, Blood `0.0.27`) comparing `bite-server` (Blood `http` + `sql.sqlite`) against a parity `Bun.serve` + `bun:sqlite` implementation of the Slack backend (500 channels, ~9,800 seeded messages, live writes, multi-channel SSE fanout) and high-concurrency HTTP keep-alive connections. A SolidJS / SolidStart backend has not been measured yet.

| Workload | Winner | Bite (Blood `0.0.27`) | Bun (baseline) |
|---|---|---|---|
| Idle HTTP server RAM | **Bite (-85% RSS)** | **2.8 MB** RSS (1.6 MB PSS) | 18.3 MB RSS (4.2 MB PSS) |
| 1,000 live SQLite+SSE users (31.9k SSE/s) | **Bite (-89% p99, -63% RAM)** | **2.2 ms** p99, **18.5 MB**, 39% CPU | 20.1 ms p99, 50.2 MB, 70% CPU |
| 1,500 live SQLite+SSE users (70.5k SSE/s) | **Bite (-88% p99, +23% SSE/s)** | **291 ms** p99 (2.6 ms p50), **28 MB**, 75% CPU | Saturated: 2,472 ms p99, 59.5 MB, 100% CPU |
| Peak SQLite+SSE fanout (2,000 users / 4k conns) | **Bite (+92% SSE/s, -64% p99)** | **95.2k SSE msgs/s**, 2.66 s p99, 0 errs | 49.6k SSE msgs/s, 7.37 s p99 |
| 20,000 HTTP conns (20k req/s, 0 errs) | **Bite (-95% p99, -87% RAM)** | **4.0 ms** p99, **5.9 MB**, 79% CPU | 87.3 ms p99, 44.9 MB, 102% CPU |
| 30,000 HTTP conns (30k req/s, 0 errs) | **Bite (+50% conns, -84% RAM)** | **12.5 ms** p99, **7.3 MB**, 93% CPU | Saturated at 25k conns (1,253 ms p99, 47.0 MB) |
| 35,000 HTTP conns (34.7k req/s, 0 errs) | **Bite (0 drops, 8.2 MB)** | **59.4 ms** p99, **8.2 MB**, 100% CPU | Saturated at 25k conns (20.1k req/s, 1,253 ms p99) |
| Peak single-core HTTP throughput (1,000 conns) | **Bite (+80% req/s, -42% p99, -92% RAM)** | **38.2k req/s** (**29.7 ms** p99, **2.9 MB**; 30.3k at **6.9 ms** p99) | 21.2k req/s (50.9 ms p99, 38.6 MB) |

Takeaways: On a single core, Bite keeps p99 latency in the single-digit milliseconds where Bun degrades or saturates -- **2.2 ms** vs 20.1 ms at 1,000 live SQLite+SSE users, **4.0 ms** vs 87.3 ms at 20,000 concurrent connections (**5.9 MB** RAM), **12.5 ms** at 30,000 connections (**7.3 MB** RAM), and **6.9 ms** at 30.3k req/s (**3.0 MB** RAM). Pushed to saturation with zero dropped connections, one core sustains **35,000 concurrent connections / 34.7k req/s** in **8.2 MB** RAM, **38.2k req/s** peak HTTP throughput in **2.9 MB** RAM, and **95,200 live SSE messages/s** across 2,000 SQLite-backed users.

### Frontend performance (`js-framework-benchmark`, keyed)

Our Phase 2 target is **within 10% of Solid 2** on DOM speed, **lower memory than JS frameworks** on real apps, and **< 50 KB Brotli** total transfer (WASM + host) for a minimal app. Paired 5-run keyed benchmarks on Blood `0.0.27` (`v0.0.27.1`, with Suspense, error boundaries, `DomRef`, and the JS bridge enabled) compare `vanillajs-lite` (`1.000x`, lower is better), **Solid 2 (`2.0.6`)**, **Bite**, and **React 19**:

| Metric | Winner | `vanillajs-lite` | Solid 2 (`2.0.6`) | Bite (`v0.0.27.1`) | React 19 |
|---|---|---|---|---|---|
| Linux Chromium 158 DOM geomean | **`vanillajs-lite`** | **1.000x** | +11.6% (1.116x) | **+2.5% (1.025x)** | +64.4% (1.644x) |
| macOS Chrome 159 DOM geomean | **`vanillajs-lite`** | **1.000x** | +3.9% (1.039x) | +10.1% (1.101x) | +30.4% (1.304x) |
| Memory after 1,000 rows (`run1k`) | **`vanillajs-lite`** | **1.56 MB** | +76.9% (2.76 MB) | **+18.6% (1.85 MB)** | +178.2% (4.34 MB) |
| Memory after 5x create/clear | **`vanillajs-lite`** | **0.55 MB** | +89.1% (1.04 MB) | **+43.6% (0.79 MB)** | +252.7% (1.94 MB) |
| Idle memory (`ready`) | **`vanillajs-lite`** | **0.47 MB** | +36.2% (0.64 MB) | **+34.0% (0.63 MB)** | +142.6% (1.14 MB) |
| Transfer size (Brotli) | **`vanillajs-lite`** | **1.0 KB** | 20.0 KB | **43.4 KB** hello world / 50.1 KB bench | 57.8 KB |

Takeaways: On Linux Chromium, Bite **beats Solid 2 by -8.2%** (`1.025x` vs `1.116x`, winning 8 of 9 benchmarks and all 9 script times) and is **38% faster than React 19**. On macOS Chrome, Bite lands **+6.0% from Solid 2** (`1.101x` vs `1.039x`, **16% faster than React 19**). On memory, Bite **beats Solid 2 at idle (`0.63 MB` vs `0.64 MB`)**, uses **33% less RAM than Solid 2 at 1,000 rows** (`1.85 MB` vs `2.76 MB`, **57% less than React 19**), and **24% less after 5x clear** (`0.79 MB` vs `1.04 MB`). Hello World transfers in **43.4 KB Brotli** (`32.2 KB` WASM + `11.2 KB` host).

## How it works

- **Native HTML templates:** `bite.html"""..."""` runs on Blood's `@interpolator` and patches only changed bindings in the real DOM.
- **Fine-grained reactive state:** `Cell<T>`, `Store<T>`, `Selector`, `Local<T>`, and `Query<K, T>` track which components read what, rerunning only affected owners.
- **Code-first routing:** `cx.url()` subscribes to the browser URL, `url.match_path("/channels/:id")` parses typed params/queries, and normal `<a href="/channels/2">` links navigate via History API.
- **Keyed lists and portals:** Components can move across containers while keeping their DOM nodes and local state intact; portals render overlays (menus, dialogs) into `document.body`.
- **Standalone WASM and thin JS host:** Apps compile to freestanding WebAssembly modules driven by `host/bite.js` in dev and pre-minified `host/bite.min.js` (`11.2 KB` Brotli) in prod, with zero JS runtime needed for users.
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

## Hot module replacement (HMR)

With `bite dev`, you can edit a form and see the result without reloading the page or filling it out again. The tradeoff is that **you can lose work that exists only on the page**. Use `bite build` and `bite serve` for production.

- **Edit CSS:** Bite replaces the stylesheet. The input you're typing in stays in place.
- **Edit client Blood code:** The server rebuilds the whole WASM module and notifies the browser over `/__hmr`. The browser takes a snapshot of the app state, closes the old instance and downloads the new module. Bite recreates the DOM from the restored state and restores scroll positions for matching `DomRef` IDs.

### Which form values survive?

Try typing a task in [Todo](examples/todo/client/main.blood) without submitting it. Change the button label in [TodoForm](examples/todo/client/components/TodoForm.blood) and save. The draft survives because `TodoApp` stores it in a `bite.Cell<str>`. The binding works in both directions:

```blood
<input type="text" prop:value=${draft} on:input=${cx.on(Msg.Draft)}>
```

`prop:value` displays the value read from `a.draft.get(mut cx)`. On each edit, `on:input` sends `Msg.Draft` to the handler, which copies the new text into the cell:

```blood
.Draft => {
    if ev is .Input { text, .. } { a.draft.set(mut cx, text.clone()) }
}
```

If you read the fields only on submit, the snapshot has no record of what you typed. In a checkout form, for example, bind the name and payment method. The view can then show the card fields again when the restored payment method is credit card.

### Where it can bite you

- **A schema change can reset the whole form.** Todo derives `bind.Pack` to serialize the app and `bite.Schema` to check compatibility. Its schema includes `TodoApp`, `Node` and `Msg`. Changing a validation rule can preserve your draft. Adding a field to `TodoApp` or a variant to `Msg` changes the schema, so Bite discards the entire snapshot and shows a notice.
- **Typing can be interrupted.** Even a bound input can lose keystrokes after the snapshot. Bite doesn't restore focus, selection or browser undo history. Save important drafts separately.
- **A missing confirmation doesn't mean the action failed.** A WASM swap cancels pending requests in the browser. The server may already have placed an order. Retrying blindly can place it twice. Check the order status first, or reuse the same order ID on retries and have the server reject duplicates.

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
