# Bloodstream

A fine-grained, SolidJS-style reactive DOM framework for [Blood](https://github.com/anomalyco/blood) WebAssembly. No virtual DOM, no npm dependencies, and no experimental browser APIs (no JSPI).

> Experimental early prototype built on Blood `0.0.25`.

## Why Bloodstream

- **Fine-grained DOM updates (zero VDOM):** Static HTML is stamped once via `<template>` cloning. Signals, glitch-free diamond memos, and bindings live in flat arena arrays (working cleanly with Blood's second-class closures) and flush only changed DOM nodes through a compact binary opcode stream (`BSOP`) with a single `TextDecoder` pass per flush.
- **Minimal footprint:** Zero-import freestanding `wasm32-unknown-unknown` modules paired with a **2.0 KB Brotli** JS micro-host (`host/bs-host.js`).
- **Parallel code and data streaming:** Streams `.wasm` modules over HTTP with `WebAssembly.instantiateStreaming` while streaming HTTP chunked data (`ReadableStream`) in parallel into reactive `Resource` signals with `<Suspense>` fallbacks and `AbortController` cancellation.
- **Lazy module streaming:** Secondary `.wasm` modules (`extra.wasm`) stream on demand over HTTP and mount into live DOM slots.
- **State-preserving WASM HMR:** Because all reactive state sits in a flat data arena, a live module exports a version-hashed snapshot before hot reload and imports it into the freshly streamed `.wasm` instance.

## Measured Footprint (`blood 0.0.25`, `--opt z --lto full` + `wasm-opt -Oz`)

| Artifact | Raw | Gzip (-9) | Brotli (-11) |
| --- | ---: | ---: | ---: |
| `bs-host.min.js` (DOM runner, streaming, HMR) | 5,225 B | 2,274 B | **2,023 B** |
| `app.wasm` (signals, memos, 1k table, streaming Resource, lazy loader, HMR) | 49,408 B | 22,897 B | **19,332 B** |
| `extra.wasm` (lazy on-demand module) | 33,700 B | 16,561 B | **14,379 B** |

## Measured Headless Chromium Timings (`server/bench.mjs`)

- **Swap row #1 & #998 (1,000-row table, O(1)):** `0.1 ms` sync
- **Select row #500 (1,000-row table, O(1)):** `0.5 ms` sync
- **Update every 10th row (100 rows):** `0.6 ms` sync
- **Create 1,000 rows (`<template>` clone):** `28.6 ms` sync
- **Lazy `extra.wasm` `instantiateStreaming` + mount:** `11.3 ms`
- **State-preserving WASM HMR swap:** `15.2 ms` (preserves counter and memo values across reload)

## Layout

- `pkg/bloodstream/` — pure Blood (`caps: []`, zero `unsafe`) binary `BSOP` encoder, arena-indexed reactive signals/memos/resources, and versioned HMR snapshot pack/unpack.
- `app/` — main zero-import `wasm32` demo app.
- `extra/` — lazy-loaded secondary `wasm32` module.
- `host/` — `bs-host.js` micro-host and `index.html` shell.
- `server/` — streaming HTTP + Brotli + live file-watcher HMR dev server (`server.mjs`) and headless Chromium verification/benchmark runner (`bench.mjs`).

## Quick Start

Requires `blood` (`0.0.25`), `clang`, `wasm-ld` (`lld`), Node 22+, and optionally `wasm-opt` (`binaryen`), `brotli`, and `bun`.

```sh
# Run native Blood unit tests
blood test pkg/bloodstream/

# Build optimized WASM modules + minified micro-host
sh build.sh

# Start streaming HTTP + HMR server (http://127.0.0.1:4177)
node server/server.mjs

# Run headless Chrome/Chromium end-to-end verification and benchmark
node server/bench.mjs
```

## License

MIT
