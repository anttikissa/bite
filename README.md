# Bloodstream

## A note from the author

Bloodstream is my experiment to make a minimal web framework based on Blood. I'm looking for something like SolidJS - render a DOM structure once and have the runtime mutate it efficiently in response to events and data changes, using signals and stores or whatever the Blood equivalent would be.

Aiming to be fast in all aspects - low .wasm footprint, efficient browser updates, quick turnaround time when developing. Also "make it easy to write the right code correctly the first time", which is another type of fast.

I suspect one downside will be lack of debuggability - when something breaks on the browser you'll be left with a bunch of WASM and can't really poke around in the devtools console - haven't really checked what's the debuggability story there in modern browsers.

The text below was AI-written, and you can probably ignore most of it. It contains information, sure, but is probably not particularly enjoyable to read unless you are an LLM yourself. 

## What is this

A fine-grained, SolidJS-style reactive DOM framework for [Blood](https://github.com/anomalyco/blood) WebAssembly. No virtual DOM, no npm dependencies, and no experimental browser APIs (no JSPI).

> Experimental early prototype. Bloodstream's `package.json` version tracks the compatible `blood` compiler version (`0.0.25`), enforced by `build.sh`.

## Why Bloodstream

- **Fine-grained DOM updates (zero VDOM):** Static HTML is stamped once via `<template>` cloning. Signals, glitch-free diamond memos, and bindings live in flat arena arrays (working cleanly with Blood's second-class closures) and flush only changed DOM nodes through a compact binary opcode stream (`BSOP`) with a single `TextDecoder` pass per flush.
- **Minimal footprint:** Zero-import freestanding `wasm32-unknown-unknown` modules paired with a **4.3 KB Brotli** JS micro-host (`host/bs-host.js`).
- **Parallel code and data streaming:** Streams `.wasm` modules over HTTP with `WebAssembly.instantiateStreaming`, lazy child modules (`OP_LOAD_MODULE`) with parent-to-child messaging (`OP_POST_MODULE`), streaming HTTP chunks (`ReadableStream`), and `EventSource` SSE updates into reactive signals with `<Suspense>` fallbacks and `AbortController` cancellation.
- **Virtualized scroll and surgical DOM primitives:** Built-in `OP_MOUNT_BEFORE`, `OP_MOVE_BEFORE` (focus-preserving cross-parent node move), `OP_SPLICE_VALUE` (selection-preserving text splice for OT), `OP_SET_STYLE`, and `OP_SCROLL_CTRL` (`SCROLL_BOTTOM`, `SCROLL_FOLLOW_BOTTOM`, `SCROLL_ANCHOR_SAVE`/`RESTORE`) keep scroll position steady to `0.0 px` across prepends, evictions, and live SSE edits.
- **State-preserving WASM HMR:** Because all reactive state sits in a flat data arena, a live module exports a version-hashed snapshot before hot reload, restores state and element scroll positions into the freshly streamed `.wasm` instance, and cleans up old streams/timers/child modules automatically.
- **Layered component CSS (zero `!important`):** Uses `@layer tokens, base, components, states;` with 1-to-1 PascalCase component classes and filenames (`Button.css`, `Header.css`, `Chat.css`, `Collab.css`, `Sheet.css`, `Logs.css`, `Kanban.css`, `Outline.css`, `DataGrid.css`, `OrderBook.css`, `ApiLab.css`).

## Practical Examples (13 Apps)

All examples compile to zero-import freestanding `wasm32-unknown-unknown` modules with full state-preserving WASM HMR:

### Made by Neon (5)

1. **`examples/todo/Todo.blood` (TodoMVC):** Form submission, checkboxes, live remaining counter, `All`/`Active`/`Completed` filtering, `Toggle all`, `Clear completed`.
2. **`examples/bench/Bench.blood` (JS Framework Benchmark):** Classic Krausest-style keyed table (`Create 1,000`, `Create 10,000`, `Append 1,000`, `Update every 10th`, `O(1)` `Swap #1 & #998`, `O(1)` `Select row`, `Delete`, `Clear`).
3. **`examples/slack/Chat.blood` + `Message.blood` (Slack Clone):** 5,200+ server-stored messages per channel (never preloaded into browser memory), lazy `HTTP GET` scroll pagination, sliding-window eviction capping DOM and WASM memory at 200 messages, `0.0 px` scroll-anchor preservation across prepends and edits, live SSE (`NEW`, `EDIT`, `REACT`), URL state, `Cmd/Ctrl+F` search focus, and mobile navigation.
4. **`examples/monitor/Monitor.blood` (Fleet Monitor, 120 Nodes):** Live streaming telemetry (`/api/metrics-stream`) pulsing across 120 nodes in 6 regions, reactive KPI cards, search/region/status filters, non-blocking `Restart` timers, and a streaming log tailer (`/api/logs`) with `<Suspense>` and `AbortController`.
5. **`app/Showcase.blood` + `extra/Extra.blood` (Core Showcase):** Diamond memos, keyed table, parallel HTTP stream + Suspense, and lazy code-streaming of `extra.wasm`.

### Made by Opus (4)

6. **`examples/collab/Collab.blood` + `Edit.blood` (Collaborative OT Editor, 100 Server Bots):** Real operational transformation (`diff`, `transform`, `rebase`, `apply`) in Blood WASM with selection-preserving `OP_SPLICE_VALUE`, up to 100 concurrent server bots over SSE, offline queueing, and conflict resolution.
7. **`examples/sheet/Sheet.blood` + `Grid.blood` (Reactive Spreadsheet):** 100x8 formula grid (`SUM`, `AVG`, `MIN`, `MAX`, arithmetic, cycle detection) with fine-grained dependency-graph patching (editing a cell patches only dependent cells), keyboard navigation (`data-bs-keys`), and streaming HTTP presets.
8. **`examples/logs/Logs.blood` (10,000-Entry Live Log Explorer):** Server-stored 10,000+ structured logs with paginated `HTTP GET`, 200-row sliding-window eviction, shared multi-tab SSE stream, level/search filters in URL, and detail side drawer.
9. **`examples/kanban/Kanban.blood` + `examples/kanban_stats/KanbanStats.blood` (Kanban Board, 500+ Cards):** Drag-and-drop cards across lanes and within lanes (`EV_DROP` + `OP_MOVE_BEFORE`, touching one DOM node among 500+), streaming card import, and lazy-loaded `kanban_stats.wasm` fed live counts via `OP_POST_MODULE`.

### Made by Astra (4)

10. **`examples/outline/Outline.blood` (Block Outliner / Markdown Editor):** 500+ block document with in-place heading/todo/code editing, folding, reorder/indent, streaming HTTP import, and lazy-loaded `/wasm/extra.wasm`.
11. **`examples/datagrid/DataGrid.blood` (10,000-Row Employee Grid):** Server-paginated, multi-column sorted and filtered table with inline salary/score/status edits that update server state and summary averages without full reloads.
12. **`examples/orderbook/OrderBook.blood` (High-Frequency Order Book & Trade Tape):** Live SSE market depth stream updating only changed cells and CSS `--depth` bars via `OP_SET_STYLE`, trade tape, and simulated order entry with net positions.
13. **`examples/apilab/ApiLab.blood` (Stream Workbench):** Interactive `GET` stream, `POST` stream, and `SSE` client with presets, live chunk/byte counters, `AbortController` cancel, 200-chunk ring window, and request replay history.

## Measured Footprint (`blood 0.0.25`, `--opt z --lto full` + `wasm-opt -Oz`)

| Artifact | Maker | Raw | Gzip (-9) | Brotli (-11) |
| --- | --- | ---: | ---: | ---: |
| `bs-host.min.js` (micro-host) | Core | 13,111 B | 4,842 B | **4,346 B** |
| `examples/bench.wasm` (JS Bench) | Neon | 43,659 B | 21,018 B | **17,965 B** |
| `examples/todo.wasm` (TodoMVC) | Neon | 44,948 B | 21,110 B | **18,086 B** |
| `examples/apilab.wasm` (Stream Workbench) | Astra | 45,559 B | 21,621 B | **18,575 B** |
| `app.wasm` (Core Showcase) | Neon | 50,931 B | 23,578 B | **19,817 B** |
| `examples/monitor.wasm` (Fleet Monitor) | Neon | 53,909 B | 24,919 B | **21,008 B** |
| `examples/logs.wasm` (Log Explorer) | Opus | 61,641 B | 28,260 B | **24,086 B** |
| `examples/outline.wasm` (Markdown Outline) | Astra | 60,595 B | 28,461 B | **24,552 B** |
| `examples/kanban.wasm` (Kanban Board) | Opus | 68,257 B | 31,617 B | **26,615 B** |
| `examples/orderbook.wasm` (Order Book) | Astra | 68,606 B | 31,749 B | **27,242 B** |
| `examples/slack.wasm` (Slack Clone) | Neon | 73,241 B | 33,119 B | **27,807 B** |
| `examples/datagrid.wasm` (Employee Grid) | Astra | 72,117 B | 33,128 B | **28,324 B** |
| `examples/collab.wasm` (Collab OT, 100 Bots) | Opus | 76,484 B | 34,783 B | **29,432 B** |
| `examples/sheet.wasm` (Spreadsheet) | Opus | 124,796 B | 65,746 B | **55,640 B** |
| `extra.wasm` (Lazy module) | Neon | 33,938 B | 16,633 B | **14,437 B** |
| `examples/kanban_stats.wasm` (Lazy stats module) | Opus | 38,992 B | 19,009 B | **16,386 B** |

## Quick Start

Requires `blood` (`0.0.25`), `clang`, `wasm-ld` (`lld`), Node 22+, and optionally `wasm-opt` (`binaryen`), `brotli`, and `bun`.

```sh
# Run native Blood unit tests
blood test pkg/bloodstream/ examples/collab/ examples/sheet/

# Build all optimized WASM modules + minified micro-host
sh build.sh

# Start streaming HTTP + HMR server (http://127.0.0.1:4177)
node server/server.mjs

# Run headless Chrome/Chromium end-to-end verification across all 13 examples
node server/bench.mjs
```

## License

MIT
