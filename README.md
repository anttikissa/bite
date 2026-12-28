# Bloodstream

A fine-grained, SolidJS-style reactive DOM framework for [Blood](https://github.com/anomalyco/blood) WebAssembly. No virtual DOM, no npm dependencies, and no experimental browser APIs (no JSPI).

> Experimental early prototype. Bloodstream's `package.json` version tracks the compatible `blood` compiler version (`0.0.25`), enforced by `build.sh`.

## Why Bloodstream

- **Fine-grained DOM updates (zero VDOM):** Static HTML is stamped once via `<template>` cloning. Signals, glitch-free diamond memos, and bindings live in flat arena arrays (working cleanly with Blood's second-class closures) and flush only changed DOM nodes through a compact binary opcode stream (`BSOP`) with a single `TextDecoder` pass per flush.
- **Minimal footprint:** Zero-import freestanding `wasm32-unknown-unknown` modules paired with a **3.2 KB Brotli** JS micro-host (`host/bs-host.js`).
- **Parallel code and data streaming:** Streams `.wasm` modules over HTTP with `WebAssembly.instantiateStreaming` while streaming HTTP chunked data (`ReadableStream`) and `EventSource` SSE updates into reactive signals with `<Suspense>` fallbacks and `AbortController` cancellation.
- **Virtualized scroll primitives:** Built-in `OP_MOUNT_BEFORE` and `OP_SCROLL_CTRL` (`SCROLL_BOTTOM`, `SCROLL_FOLLOW_BOTTOM`, `SCROLL_ANCHOR_SAVE`/`RESTORE`) keep scroll position steady to `0.0 px` across prepends, evictions, and live SSE edits.
- **State-preserving WASM HMR:** Because all reactive state sits in a flat data arena, a live module exports a version-hashed snapshot before hot reload and imports it into the freshly streamed `.wasm` instance.

## Practical Examples (`examples/`)

All examples compile to zero-import freestanding `wasm32-unknown-unknown` modules with PascalCase component classes and matching filenames (`host/styles/Button.css`, `Header.css`, `Chat.css`, `Message.css`, `Todo.css`, `Table.css`, `Monitor.css`, etc.):

1. **`examples/todo/Todo.blood` (TodoMVC):** Form submission, checkboxes, live remaining counter, `All`/`Active`/`Completed` filtering, `Toggle all`, `Clear completed`, and full HMR state preservation.
2. **`examples/bench/Bench.blood` (JS Framework Benchmark):** Classic Krausest-style keyed table (`Create 1,000`, `Create 10,000`, `Append 1,000`, `Update every 10th`, `O(1)` `Swap #1 & #998`, `O(1)` `Select row`, `Delete`, `Clear`) with full HMR state preservation.
3. **`examples/slack/Chat.blood` + `Message.blood` (Slack Clone):** 5,200+ server-stored messages per channel (never preloaded into browser memory), lazy `HTTP GET` scroll pagination, sliding-window eviction capping DOM and client WASM memory at 200 messages, `0.0 px` scroll-anchor preservation across prepends and edits, live SSE (`NEW`, `EDIT`, `REACT`), URL state, `Cmd/Ctrl+F` search focus, and responsive mobile channel-list <-> chat navigation.
4. **`examples/monitor/Monitor.blood` (Real-Time Fleet Monitor):** Live streaming telemetry (`/api/metrics-stream`), reactive KPI cards, status filters, non-blocking `Restart` timers, and a streaming log tailer (`/api/logs`) with `<Suspense>` and `AbortController`.

## Measured Footprint (`blood 0.0.25`, `--opt z --lto full` + `wasm-opt -Oz`)

| Artifact | Raw | Gzip (-9) | Brotli (-11) |
| --- | ---: | ---: | ---: |
| `bs-host.min.js` (DOM runner, scroll anchor, SSE, POST, HMR) | 9,186 B | 3,615 B | **3,245 B** |
| `examples/bench.wasm` (JS Framework Benchmark 1k/10k) | 43,610 B | 20,995 B | **17,944 B** |
| `examples/todo.wasm` (TodoMVC) | 44,932 B | 21,088 B | **18,057 B** |
| `examples/slack.wasm` (Slack clone, 5k+ server pagination + SSE) | 73,202 B | 33,088 B | **27,804 B** |
| `examples/monitor.wasm` (Real-time fleet monitor) | 53,870 B | 24,904 B | **20,990 B** |
| `app.wasm` (Core showcase) | 50,915 B | 23,562 B | **19,859 B** |
| `extra.wasm` (Lazy on-demand module) | 33,938 B | 16,633 B | **14,437 B** |

## Layout

- `pkg/bloodstream/` — pure Blood (`caps: []`, zero `unsafe`) binary `BSOP` encoder, arena-indexed reactive signals/memos/resources, and versioned HMR snapshot pack/unpack.
- `examples/` — four practical standalone Blood WASM apps (`todo/Todo.blood`, `bench/Bench.blood`, `slack/Chat.blood` + `Message.blood`, `monitor/Monitor.blood`).
- `app/Showcase.blood` — core feature showcase (`app.wasm`).
- `extra/Extra.blood` — lazy-loaded secondary `wasm32` module (`extra.wasm`).
- `host/` — `bs-host.js` micro-host, `index.html` hub, and PascalCase component stylesheets under `host/styles/`.
- `server/` — streaming HTTP + Brotli + paginated Slack API + SSE + dev HMR server (`server.mjs`) and headless Chromium end-to-end verification/benchmark runner (`bench.mjs`).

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
