# Changelog

## 0.0.26.1 — 2026-12-29

- Upgraded to Blood `0.0.26`.
- Added `AGENTS.md`.
- Fixed DOM sibling order when an owner swaps its root template.
- Fixed mobile viewport locking, single vertical scrolling, keyboard sizing, and iOS focus zoom.
- Switched mobile Editor to a `Write`/`View` toggle, synced textarea selection, and fixed mobile Kanban and Slack layouts.

## 0.0.25.3 — 2026-12-29

- Added `Query<K, T>` keyed async state with auto-abort and HMR sanitization.
- Added `LineFramer` for UTF-8-safe streaming and SSE without JSON in WASM.
- Added async fetch, abort, timer, animation, parent messaging, and scroll events.
- Added mock Slack HTTP/SSE endpoints and the `examples/slack` slice.

## 0.0.25.2 — 2026-12-29

- Built the Bite reactive DOM runtime (`bite.html`, `Cells`/`Store`/`Local`, two-pass adoption flush, schema-hashed HMR, `BTOP` binary ops).
- Built the zero-dependency browser host (`host/bite.js`) with portals, geometry queries, and trap recovery.
- Replaced Node.js with the pure Blood `bite-server` (Brotli, SSE reload, zero-import WASM checks).
- Shipped `examples/todo`, `examples/kanban`, and `examples/editor`.
