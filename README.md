# Bloodstream

A fine-grained, SolidJS-style reactive DOM framework for [Blood](https://github.com/anomalyco/blood) WebAssembly. No virtual DOM, no npm dependencies, and no experimental browser APIs (no JSPI).

> Experimental early prototype. Bloodstream's `package.json` version tracks the compatible `blood` compiler version (`0.0.25`), enforced by `build.sh`.

## Why Bloodstream

- **Fine-grained DOM updates (zero VDOM):** Static HTML is stamped once via `<template>` cloning. Signals, glitch-free diamond memos, and bindings live in flat arena arrays (working cleanly with Blood's second-class closures) and flush only changed DOM nodes through a compact binary opcode stream (`BSOP`) with a single `TextDecoder` pass per flush.
- **Minimal footprint:** Zero-import freestanding `wasm32-unknown-unknown` modules paired with a **2.2 KB Brotli** JS micro-host (`host/bs-host.js`).
- **Parallel code and data streaming:** Streams `.wasm` modules over HTTP with `WebAssembly.instantiateStreaming` while streaming HTTP chunked data (`ReadableStream`) in parallel into reactive `Resource` signals with `<Suspense>` fallbacks and `AbortController` cancellation.
- **Lazy module streaming:** Secondary `.wasm` modules (`extra.wasm`) stream on demand over HTTP and mount into live DOM slots.
- **State-preserving WASM HMR:** Because all reactive state sits in a flat data arena, a live module exports a version-hashed snapshot before hot reload and imports it into the freshly streamed `.wasm` instance.

## Practical Examples (`examples/`)

All examples compile to zero-import freestanding `wasm32-unknown-unknown` modules and run inside the single example hub (`host/index.html`, selectable via `?ex=todo|bench|slack|monitor|core`):

1. **`examples/todo/todo.blood` (TodoMVC):** Form submission (`EV_SUBMIT` + `EV_INPUT`), checkboxes (`EV_CHANGE`), live remaining counter, `All`/`Active`/`Completed` filtering via surgical `hidden` toggles, `Toggle all`, `Clear completed`, and HMR state preservation.
2. **`examples/bench/bench.blood` (JS Framework Benchmark):** Classic Krausest-style keyed table benchmark (`Create 1,000`, `Create 10,000`, `Append 1,000`, `Update every 10th`, `O(1)` `Swap #1 & #998`, `O(1)` `Select row`, `Delete`, `Clear`) with live sync/paint timing HUD.
3. **`examples/slack/slack.blood` (Mini Slack Clone):** Multi-channel sidebar with reactive unread badges, instant zero-recreation channel switching, live case-insensitive message search, composer form, clickable reaction pills, and a live chunked message stream (`/api/slack-stream`) with pause/abort.
4. **`examples/monitor/monitor.blood` (Real-Time Fleet Monitor):** Live streaming telemetry (`/api/metrics-stream`), reactive KPI cards, service status filters (`All`/`Degraded`/`Healthy`), non-blocking `Restart` action via `OP_TIMER`, and a streaming log tail drawer (`/api/logs`) with `<Suspense>` and `AbortController`.

## Measured Footprint (`blood 0.0.25`, `--opt z --lto full` + `wasm-opt -Oz`)

| Artifact | Raw | Gzip (-9) | Brotli (-11) |
| --- | ---: | ---: | ---: |
| `bs-host.min.js` (DOM runner, forms, streaming, HMR) | 6,071 B | 2,545 B | **2,265 B** |
| `examples/bench.wasm` (JS Framework Benchmark 1k/10k) | 42,053 B | 20,367 B | **17,441 B** |
| `examples/todo.wasm` (TodoMVC) | 43,810 B | 20,687 B | **17,643 B** |
| `examples/slack.wasm` (Slack workspace clone) | 50,653 B | 23,738 B | **20,100 B** |
| `examples/monitor.wasm` (Real-time fleet monitor) | 52,914 B | 24,547 B | **20,737 B** |
| `app.wasm` (Core showcase) | 49,408 B | 22,897 B | **19,332 B** |
| `extra.wasm` (Lazy on-demand module) | 33,700 B | 16,561 B | **14,379 B** |

## Measured Headless Chromium Timings (`server/bench.mjs`)

- **Swap row #1 & #998 (1,000-row table, O(1)):** `0.3–0.4 ms` sync
- **Select row #500 (1,000-row table, O(1)):** `0.3 ms` sync
- **Update every 10th row (100 rows):** `0.8 ms` sync
- **Create 1,000 rows (`<template>` clone):** `25.5–34.3 ms` sync
- **Create 10,000 rows (`<template>` clone):** `243.2 ms` sync
- **Lazy `extra.wasm` `instantiateStreaming` + mount:** `10.9 ms`
- **State-preserving WASM HMR swap:** `19.9 ms` (preserves counter and memo values across reload)

## Layout

- `pkg/bloodstream/` — pure Blood (`caps: []`, zero `unsafe`) binary `BSOP` encoder, arena-indexed reactive signals/memos/resources, and versioned HMR snapshot pack/unpack.
- `examples/` — four practical standalone Blood WASM apps (`todo/`, `bench/`, `slack/`, `monitor/`).
- `app/` — core feature showcase (`app.wasm`).
- `extra/` — lazy-loaded secondary `wasm32` module (`extra.wasm`).
- `host/` — `bs-host.js` micro-host and multi-example `index.html` hub.
- `server/` — streaming HTTP + Brotli + live file-watcher HMR dev server (`server.mjs`) and headless Chromium end-to-end verification/benchmark runner (`bench.mjs`).

## Quick Start

Requires `blood` (`0.0.25`), `clang`, `wasm-ld` (`lld`), Node 22+, and optionally `wasm-opt` (`binaryen`), `brotli`, and `bun`.

```sh
# Run native Blood unit tests
blood test pkg/bloodstream/

# Build all optimized WASM modules + minified micro-host
sh build.sh

# Start streaming HTTP + HMR server (http://127.0.0.1:4177)
node server/server.mjs

# Run headless Chrome/Chromium end-to-end verification across all examples
node server/bench.mjs
```

## License

MIT
