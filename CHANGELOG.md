# Changelog

All notable changes to Bite are documented here.
Version format: `<blood-version>.<bite-release>`.

## 0.0.26.1 — 2026-12-29

### Changed
- Upgraded the toolchain and build to Blood `0.0.26`.
- Added `AGENTS.md` with toolchain, versioning, and zero-JS-runtime rules.

### Fixed
- Fixed runtime owner replacement to mount swapped root templates before their next live sibling instead of appending to the end of the parent slot.
- Locked mobile app views (`Slack`, `Kanban`, `Editor`) to the visible viewport with a single vertical scroll container and no outer page panning.
- Moved mobile `16 px` input, textarea, and select sizing to `@layer states` so component styles never trigger iOS Safari focus zoom.
- Sized the mobile viewport directly from `visualViewport` while the software keyboard is open and removed the leftover 200 px bottom spacer so nav bars, toolbars, and inputs stay visible at full height.
- Switched mobile Editor to a single-pane `Write`/`View` toggle, synced textarea selection and caret updates to `on:select`, fixed Kanban mobile `Add` overflow, compacted the mobile nav and Slack channel bars, and rendered mobile Slack threads in normal flow.

## 0.0.25.3 — 2026-12-29

### Added
- `Query<K, T>` keyed async state with stale-response dropping, automatic abort on key change or owner disposal, and HMR state sanitization.
- UTF-8-safe `LineFramer` for incremental streaming and SSE without pulling `std.json` into WASM.
- Async transport, timer, animation, parent-message, and generic scroll primitives (`OP_FETCH`, `OP_ABORT`, `OP_TIMER`, `OP_ANIMATE`, `OP_POST_PARENT`, `EV_SCROLL`, `bite_async`, `Store.put_grouped_sorted`, generic `bite.loading`).
- Pure Blood mock Slack HTTP and SSE endpoints in `server/main.blood`, plus `examples/slack` (channel switching, live SSE reactions, optimistic sends by client nonce, userland scroll anchoring, and `ThreadDrawer`).

## 0.0.25.2 — 2026-12-29

### Added
- Core Bite reactive DOM runtime in `pkg/bite/`: native `@interpolator` HTML templates (`bite.html`), flat non-recursive `View` chunks, `Cells`/`Cell<T>`/`Store<T>`/runtime-owned `Local<T>`, deterministic two-pass flush with bidirectional cross-parent adoption and O(N log N) LIS reordering, `@derive(bite.Schema)` HMR hashing, and `BTOP` binary wire ops.
- Zero-dependency browser host (`host/bite.js`, shipped unminified by default) with pre-parse directive extraction, compiled walk paths, `document` event delegation (`bite.portal`), `moveBefore` with focus-preserving fallback, synchronous geometry queries, and WASM trap recovery.
- Pure native Blood dev/prod server (`server/main.blood` -> `dist/bite-server`) with Brotli compression, SSE live reload, and zero-import WASM verification (`--check-wasm`), removing Node.js and `package.json` from the build and server path.
- Initial zero-import WASM examples: `examples/todo`, `examples/kanban`, and `examples/editor` (single-writer textarea, IME `compositionend` sync, UTF-16/UTF-8 conversion, inverse-edit undo/redo, caret-anchored slash menu portal, and live Markdown block preview).
