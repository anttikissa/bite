# Bite

## A note from the author

Bloodstream is my experiment to make a minimal web framework based on Blood. I'm looking for something like SolidJS - render a DOM structure once and have the runtime mutate it efficiently in response to events and data changes, using signals and stores or whatever the Blood equivalent would be.

Aiming to be fast in all aspects - low .wasm footprint, efficient browser updates, quick turnaround time when developing. Also "make it easy to write the right code correctly the first time", which is another type of fast.

I suspect one downside will be lack of debuggability - when something breaks on the browser you'll be left with a bunch of WASM and can't really poke around in the devtools console - haven't really checked what's the debuggability story there in modern browsers.

The text below was AI-written, and you can probably ignore most of it. It contains information, sure, but is probably not particularly enjoyable to read unless you are an LLM yourself. 

## What is this

A zero-VDOM, zero-dependency reactive DOM framework for [Blood](https://github.com/anomalyco/blood) WebAssembly.

> Version format: `<blood-version>.<bite-release>` (for example `0.0.25.3`), enforced by `build.sh`.

## Core architecture

- **Native HTML templates (`bite.html"""..."""`):** Built on Blood's `@interpolator` with zero preprocessor. Flat non-recursive `View` chunks keep every chunk's hole slice contiguous and diff nested inline views by template ID.
- **Per-owner reactive updates:** `bite.Cells` allocates tracked `bite.Cell<T>`, `bite.Store<T>` (with row, order, and group buckets), and runtime-owned `bite.Local<T>` under `(owner, gen, cell)`.
- **Deterministic two-pass flush:** Pass 1 renders shallowest owners first, skipping dropped owners. Pass 2 adopts keyed components across distinct containers in either direction, requeues dirty adopted owners before emitting the `BTOP` binary frame, applies O(N log N) LIS reordering, and disposes unadopted owners last.
- **Thin generic host (`host/bite.js`):** Pre-parse directive extraction preserves attribute case, compiles integer walk paths once per template, delegates events from `document` (supporting `bite.portal`), uses `moveBefore` with a focus-preserving fallback, supports two-beat synchronous geometry queries (`Q_CARET_RECT`, `Q_RECT`, `Q_VIEWPORT`), and recovers cleanly from WASM traps.
- **Async queries & streaming (`bite.Query<K, T>`, `bite.LineFramer`):** Keyed async queries keep prior data visible during refreshes, auto-abort superseded requests on key switches or owner disposal, and drop stale responses. `LineFramer` decodes UTF-8-safe incremental streams and SSE over `OP_FETCH`/`OP_ABORT`/`OP_TIMER` and `bite_async` without pulling `std.json` into WASM.
- **Schema-hashed HMR:** `@derive(bite.Schema)` hashes `App`, `Node`, and `Msg` names and order at compile time; `Async<T>`, `Query<K, T>`, and `LineFramer` sanitize in-flight states during packing.

## Quick start

Zero Node.js, Bun, or npm required — only the Blood compiler (`0.0.25`).

```sh
./build.sh
./dist/bite-server
```

Run in production mode (serves pre-compressed `.br` assets):

```sh
./dist/bite-server --prod --port 4177
```

Run tests:

```sh
blood test pkg/bite/ server/
```

## Examples

- `examples/todo` — TodoMVC with `bite.html`, `bite.Store`, `bite.each`, and schema-hashed HMR.
- `examples/kanban` — 4-column board with bidirectional cross-column adoption, `Local<T>` inline editing, nested `CardMenu`, and simultaneous move+rename updates.
- `examples/editor` — Rich Markdown editor spike with single-writer `<textarea>`, Chromium IME `compositionend` sync, shared UTF-16/UTF-8 conversion, Blood inverse-edit undo/redo, caret-anchored `bite.portal` slash menu, and live block preview.
- `examples/slack` — Multi-channel Slack slice backed by pure Blood mock HTTP + SSE endpoints: `Query<K, T>` channel switching with auto-abort, `LineFramer` streaming & live SSE reactions updating a single message owner, optimistic sends matched by client mutation nonce, userland scroll-anchor preservation (`EV_SCROLL` + `Q_RECT` + `OP_SET_SCROLL`), and `ThreadDrawer`.
