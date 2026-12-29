# Changelog

## 0.0.26.2 — 2026-12-29

- Replaced the hand-rolled HTTP/1.1 server with Blood's first-party `http` package (`BoundServer`, `Exchange`, `SseHub`, `Ticker`, `PipeLane`).
- Added code-first client routing (`bite.Url`, `bite.Params`, `cx.url()`, `cx.navigate()`) and History API `<a href>` interception in `host/bite.js`.
- Moved Slack's backend out of Bite's server into `examples/slack_api/routes/api/` using `@derive(http.Api)`, `@derive(http.Query)`, and `http.SseHub`, and wired Slack channel/thread URLs.
- Added standalone app CLI modes (`bite dev`, `bite build`, `bite serve`, `--proxy`), `./install.sh`, and one-step `./dev`.

## 0.0.26.1 — 2026-12-29

- Upgraded to Blood `0.0.26`.
- Fixed DOM sibling order when an owner swaps its root template.
- Fixed basic mobile browser errors in initial examples.

## 0.0.25.3 — 2026-12-29

- `Query<K, T>`: keyed async state with auto-abort on key switch or disposal.
- `LineFramer`: line-based streaming and SSE without pulling JSON into WASM.
- Async fetch, abort, timers, animations, parent messaging, and scroll events.
- Brought back the Slack example with live HTTP/SSE endpoints using these primitives.

## 0.0.25.2 — 2026-12-29

- New native HTML template DSL (`bite.html"""..."""`) replacing manual HTML string building.
- Rebuilt reactive runtime (`Cells`, `Store`, `Local`, cross-parent adoption, schema-hashed HMR).
- Updated browser host (`host/bite.js`) with portals, geometry queries, and trap recovery.
- Replaced Node.js in the build and dev server with pure Blood (`bite-server`), shipping `host/bite.js` unminified by default.
- Replaced the 13 prototype examples with `todo`, `kanban`, and a new `editor`.

## 0.0.25.1 — 2026-12-28

- Initial prototype with a Node.js dev server, fine-grained WASM DOM updates, HMR, and 13 examples.
