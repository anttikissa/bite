# Changelog

## 0.0.30.10 — 2027-01-02

- Fixed a build error when installing Bite from a fresh download.

## 0.0.30.9 — 2027-01-02

- In `.blh`, read signal fields with `get()` and change them with `set(value)`. Bite tracks reads in components and memos automatically.
- Use event handlers directly in `.blh`, for example `on:click={reset}`.
- `bite check` checks your app without building it. Error messages point to the original `.blh` lines.
- Templates display all integer types correctly, including large `u64` values.

## 0.0.30.8 — 2027-01-02

- Blood HTML (`.blh`) templates with standard HTML5 tags, `<if>`, `<else>`, `<match>`, `<case>`, `<for>`, conditional opening-tag attributes and directives, `{@html expr}`, and PascalCase component tags with live `children` support.
- Direct-to-bytes server-side rendering from `.blh` functions taking `mut out: bite.HtmlOut`, and `@blh_stream(name)` to share one stateless `.blh` template across client WebAssembly and fast server streaming.
- Smaller WebAssembly downloads, faster bulk table updates, and lower browser memory use on large lists.
- All showcase examples, `bite new` starter apps, and website pages now use `.blh`, with a new apple counter demo on the homepage and a guide explaining how Bite works under the hood.

## 0.0.30.7 — 2027-01-01

**BREAKING:** Renamed four API names from `0.0.30.5` and changed when `url_changed` runs.

- `@derive(bite.Action)` is now `@derive(bite.EventHandler)`.
- `bite.Parts` is now `bite.Program`. Its `state` field is now `init`, and `navigate` is now `url_changed`.
- `url_changed` now runs after `ctx.navigate()` and `ctx.replace_url()` too, not only on page open, links, and Back/Forward.

## 0.0.30.6 — 2027-01-01

- If an app uses a component or an action of another app, it stops with an error. Before, it could run the wrong function.
- Several apps in one package now build correctly. Their namespaces must differ from the name of the package and its folder.
- `@derive` marks can contain spaces, such as `@derive (bite.Action)`.
- Layout measurements no longer get lost when an app asks for many of them at once.
- After a hot reload, work left over from the old version of the app no longer runs in the new version.
- `Memo` values that read many other values update faster.

## 0.0.30.5 — 2027-01-01

**BREAKING:** Apps written for earlier versions must be changed. All examples use the new style.

- Components and event handlers are now plain functions. Mark them with `@derive(bite.Component)` and `@derive(bite.Action)`, and refer to them by name: `bite.child(view_row.with(id))`, `ctx.on(remove.with(id))`.
- `App.parts()` replaces the `Node` and `Msg` enums, `impl bite.Ui`, and the browser code at the end of each app. It names the first state, the outermost component, and optional `boot` and `navigate` actions.
- In `bite.toml`, the entry of an app is its namespace plus `.root`, such as `myapp.client.root`.
- `bite.render_app` takes only the app and the URL.
- Layout measurements such as `ctx.query_rect` take the action that receives the result.
- A `Handler` can no longer be saved in the app's state.

## 0.0.30.4 — 2027-01-01

- `[cron]` in `bite.toml` runs programs at set times while `bite serve` is running.

## 0.0.30.3 — 2027-01-01

- A project can have a `server` without a browser app. `bite dev`, `bite build`, and `bite serve` no longer require `[app]` in that case.
- `bite update` updates Bite, and Blood when needed.
- Server-rendered pages can read their HTML and Markdown from files on each request.
- The default port is now 8173 instead of 4177.

## 0.0.30.2 — 2027-01-01

- `bite dev` and `bite build` print when compilation starts and finishes, with build duration, WASM bundle sizes, and CSS bundle sizes before and after fast Brotli compression.
- Fast Brotli compression now runs in pure Blood without requiring an external `brotli` binary.

## 0.0.30.1 — 2027-01-01

- Built and tested with Blood 0.0.30.
- `bite new` project scaffolder with `basic`, `bare`, and `fullstack` templates, `AGENTS.md`, and safe handling of existing directories.
- One-line installer (`curl https://bite.kissa.dev/install.sh | sh`) that matches the Blood version from `package.lock`, adds `~/.blood/bin` to your shell `PATH`, and keeps output brief.

## 0.0.29.2 — 2026-12-31

- On macOS and Linux, servers and workers now stop when `bite dev`, `bite serve`, or a server that runs workers crashes or is killed by force.

## 0.0.29.1 — 2026-12-31

- Built and tested with Blood 0.0.29. No API changes.

## 0.0.28.16 — 2026-12-31

- Fixed stuck keys on iPad and touchscreens in Bite-106 by reconciling active touches against the live touch list and releasing held notes on cancel or window blur.
- Removed `apple-mobile-web-app-status-bar-style` and added the top status strip so iOS 26 and iPadOS 26 Home Screen apps render without a blurred top edge.

## 0.0.28.15 — 2026-12-31

- Page metadata and `<head>` tags for server-rendered pages, running browser apps, and `bite.toml` apps via `head = "head.html"`.
- Home Screen support (web app manifest, icons, and full-screen layout) for Bite-106.
- Link preview cards and dedicated titles across `bite.kissa.dev` pages, documentation, and examples.
- Snack updates the browser tab title for the active channel and puts recently opened channels first in the quick switcher.

## 0.0.28.14 — 2026-12-31

- Snack lives only under `/snack`. `/slack` and Snack's other old addresses are gone.
- The website header shows all its links on phones.

## 0.0.28.13 — 2026-12-31

- Breaking: `geo_current`, `geo_watch`, `decode_geo_pos`, and `GeoPos` are removed. To use location, copy `location` from the Device Features example into your own bridge.

## 0.0.28.12 — 2026-12-31

- Device Features example: location, compass, voice, video, photos, and a saved note.
- Guide for using any browser feature from Blood: Write a bridge.
- Conduit example: a site split into three apps, with notes on the costs and on sharing data.

## 0.0.28.11 — 2026-12-31

- Dynamic HTML bindings block `on*` event attributes, `srcdoc`, and unsafe URL schemes in both the browser and native SSR.
- Same-origin request checking via `bite.server.check_same_origin`, used in the Auth and Snack examples.

## 0.0.28.10 — 2026-12-31

- Breaking: `Store` is now `Collection`, and `ids.store()` is `ids.collection()`. It works as before. Solid 2 uses the name `Store` for something else.
- Clearing a collection or group now updates views that show removed records.
- Old documentation addresses redirect to the renamed pages.
- Faster default production builds, with thin LTO for WebAssembly and no LTO for native binaries. Pass `--full` to `bite build` for full LTO.

## 0.0.28.9 — 2026-12-31

- Breaking: explicit `bite.toml` project configuration replaces implicit folder rules and `app.blood`, with `server`, `workers`, `[settings]`, `[app]` or `[apps.<name>]`, extra WASM modules, and static files.
- Background workers build and restart independently from the HTTP server, with `BITE_PORT`, `BITE_WORKER_TOKEN`, and `BITE_CONFIG` passed in the environment.
- Entry-based tracing drives dev file watching and colocated component CSS bundling with no manual source folder lists.
- App access control moves into server code via `AppRoutes.access`, failing closed on non-root apps and keeping private responses out of caches.
- All 17 examples now ship `bite.toml` and standalone CSS themes for running directly with `bite dev`.

## 0.0.28.8 — 2026-12-31

- Breaking: the API uses Solid 2 names. `Cell` is now `Signal`, `Cells` is `Ids`, `Selector` is `Projection`, `each` is `for_each`, `each_view` is `for_each_view`, `peek` is `untrack`, and `failed` is `errored`.
- Breaking: `Loading` and `Errored` replace `Boundary`. To handle both waiting and errors, put `Loading` inside `Errored`.
- Breaking: signal values must implement `Eq`. Setting an equal value no longer updates the page.

## 0.0.28.7 — 2026-12-31

- Restored Bite's browser APIs to their pre-Juno behavior and removed the Juno-106 example.

## 0.0.28.6 — 2026-12-30

- Juno-106: the start page and the phone layout show the Ultramaster KR-106 credit and its GPL v3 license. Bite's main license file states that `examples/kr106` is GPL v3.
- Juno-106: the waveform is visible on phones held sideways.

## 0.0.28.5 — 2026-12-30

- Juno-106 synthesizer (`examples/kr106`, live at `/juno-106`): six-voice sound engine in Blood, 128 factory patches, live waveform, and playing by MIDI, computer keyboard, mouse, or touch. Based on Ultramaster KR-106 by Karl LaRocca and David Mansfield, GPL v3.
- Web APIs for instruments: MIDI input, physical keys, multi-touch drags, live audio samples, and connected lines on canvas.
- Audio worklets support stereo Blood sound engines.
- Errors in browser calls without a reply handler now appear in the console.

## 0.0.28.4 — 2026-12-30

- Sigma multiplayer design studio (`examples/sigma`, live at `/sigma/`): redesigned icon-first Inspector, Auto Layout frames, Light/Dark color variables, Alt-hover distance measurements, SVG and PNG export, and 5 studio artboards (Kajo, Sigma, Bite monograph poster, and Luoto iPhone + 13-inch desktop prototypes).

## 0.0.28.3 — 2026-12-30

- Computed `Memo<T>` caches derived values with automatic dependency tracking, keyed entries, and equality cutoff.
- Scoped `Context<T>` passes values to inline views, child components, portals, and adopted rows without wrapper elements.
- Route transitions support the browser View Transitions API via `<a data-transition>`, `cx.navigate_transition`, and `cx.view_transition`.
- Updated Todo, Data Grid, Kanban, and Auth examples to use `Memo<T>`, `Context<T>`, and route transitions.

## 0.0.28.2 — 2026-12-30

- Renamed the `examples/slack` directory, package, API routes, styles, and build targets to `snack`.

## 0.0.28.1 — 2026-12-30

- Upgraded to Blood `0.0.28` and enabled `blood lint` in the build script.
- Focusing inputs, setting text selection, and scrolling now happen after Bite finishes updating the page.
- The dev server compiles client apps in the background, compresses them with Brotli, and restarts only the backend whose code changed.
- The showcase header now uses a dropdown to switch between all 15 examples and links each example to its `.blood` source file on GitHub.
- Snack (renamed from Slack): automatic loading of older messages on scroll, progressive unread tracking, debounced search with filters, tooltips, Threads, DMs, and Activity views, image preview and drag reordering, Markdown with undo, scoped URLs, and a 2 GiB upload cap.

## 0.0.27.1 — 2026-12-30

- Upgraded to Blood `0.0.27`.
- Coordinated Suspense and error boundaries, DOM ref lifecycles, and zero-bundler JS/Web API interop.
- Canonical inline Markdown engine, UTF-16 text OT, SSE replay cursors, viewport-aware popovers, and tree-shaken colocated component CSS.
- Full-featured Slack example with live OT drafts, Argon2id accounts, media uploads, lightbox, search, quick switcher, and agent access.
- Full-stack Auth & Devices example and 12 revived componentized examples.

## 0.0.26.3 — 2026-12-29

- Faster list updates, row selection (`Selector`), and lower browser memory via zero-wrapper template stamping.
- Pre-minified production browser host (`11.3 KB` Brotli) while keeping dev unminified.
- Reusable `pkg/bite.server` package for single-project full-stack apps (`client/`, `server/`, `routes/`, `common/`).
- Slack example backed by Blood SQLite, 500 channels, multi-channel SSE, and mobile slide transitions.
- Raised default server connection limit to 32,768 (`--max-conns`).

## 0.0.26.2 — 2026-12-29

- Switched the server to Blood's `http` package.
- Client routing with History API and `<a href>` navigation.
- Standalone CLI (`bite dev`, `bite build`, `bite serve`, `--proxy`) and `./install.sh`.
- Moved Slack's API routes into `examples/slack_api/` with channel and thread URLs.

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
