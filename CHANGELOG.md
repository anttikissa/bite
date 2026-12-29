# Changelog

## 0.0.26.1 — 2026-12-29

- Blood `0.0.26` toolchain upgrade.
- Fixed DOM sibling order when an owner swaps its root template.
- Fixed basic mobile browser errors in initial examples.

## 0.0.25.3 — 2026-12-29

- `Query<K, T>`: keyed async state with auto-abort on key switch or disposal.
- `LineFramer`: faster line-based streaming and SSE without JSON in WASM.
- Async fetch, abort, timers, animations, parent messaging, and scroll events.
- Rebuilt the Slack example with pure Blood HTTP/SSE endpoints using these primitives.

## 0.0.25.2 — 2026-12-29

- New native HTML template DSL (`bite.html"""..."""`) replacing manual HTML string building.
- Rebuilt reactive runtime (`Cells`, `Store`, `Local`, cross-parent adoption, schema-hashed HMR).
- Zero-dependency browser host (`host/bite.js`) with portals, geometry queries, and trap recovery.
- Replaced Node.js with the pure Blood `bite-server` (Brotli, SSE live reload, zero-import WASM checks).
- Three focused examples: `todo`, `kanban`, and `editor`.

## 0.0.25.1 — 2026-12-28

- Initial prototype with a Node.js dev server, fine-grained WASM DOM updates, HMR, and 13 examples.
