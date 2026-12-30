# API Reference

Complete reference for every public type, function, directive, and server primitive in `pkg/bite` and `pkg/bite.server`.

Every inline code symbol on `bite.kissa.dev` links directly to its reference page here. New to Bite? Start with the [Learn overview](/docs) first.

## Reactivity & State

| Primitive | Purpose | Closest equivalent |
|---|---|---|
| `Cells` | Monotonic ID allocator for reactive handles | — |
| `Cell<T>` | Single reactive value | [Solid `createSignal`](https://docs.solidjs.com/reference/solid-js/reactivity/create-signal), [React `useState`](https://react.dev/reference/react/useState), Svelte `$state` |
| `Store<T>` | Keyed and grouped record collection | [Solid `createStore`](https://docs.solidjs.com/concepts/stores), Redux entity adapter |
| `Selector` | O(1) active-ID selection signal | [Solid `createSelector`](https://docs.solidjs.com/reference/solid-js/reactivity/create-selector) |
| `Memo<T>` | Cached derived computation | [Solid `createMemo`](https://docs.solidjs.com/reference/solid-js/reactivity/create-memo), [React `useMemo`](https://react.dev/reference/react/useMemo), Vue `computed` |
| `Local<T>` | Per-owner component-local state | React per-instance `useState` |
| `Context<T>` | Scoped dependency injection | [Solid `createContext`](https://docs.solidjs.com/reference/solid-js/context/create-context), React `createContext` |

## Components & Templates

| Primitive | Purpose | Closest equivalent |
|---|---|---|
| `Ui<N>` & `Host` | App component trait and WASM host lifecycle | Component root + renderer |
| `bite.html` | Native Blood HTML templates and directives | Solid JSX, Svelte templates |
| `bite.each` | Keyed reactive child component list | [Solid `<For>`](https://docs.solidjs.com/reference/solid-js/components-jsx/for), React keyed `.map` |
| `bite.index` | Positional child component list | [Solid `<Index>`](https://docs.solidjs.com/reference/solid-js/components-jsx/index) |
| `bite.repeat` | Count-driven child component list | [Solid `<Repeat>`](https://docs.solidjs.com/reference/solid-js/components-jsx/repeat) |
| `bite.each_view` | Inline sibling `ViewList` without owners | Inline fragment list |
| `bite.child` | Mount one child component owner | Child component element |
| `bite.portal` | Render child into another DOM element | [Solid `<Portal>`](https://docs.solidjs.com/reference/solid-js/components-jsx/portal), React `createPortal` |

## Async, Streams & Boundaries

| Primitive | Purpose | Closest equivalent |
|---|---|---|
| `Async<T>` & `loading` | Async state enum, `loading`, `await_view`, `suspend`, `failed` | [Solid `<Loading>`](https://docs.solidjs.com/reference/solid-js/components-jsx/loading) |
| `Boundary` | Coordinated Suspense + Error boundary | [Solid `<Suspense>` + `<ErrorBoundary>`](https://docs.solidjs.com/concepts/boundaries) |
| `Query<K, T>` | Stale-while-revalidate keyed fetch/stream | [TanStack Query](https://tanstack.com/query), [Solid `createAsync`](https://docs.solidjs.com/concepts/async) |
| `LineFramer` & `SseSyncState` | Incremental NDJSON line framer and SSE reconnect cursor | Streaming parser + EventSource cursor |

## Events, Routing, Browser APIs & SSR

| Area | Primitives |
|---|---|
| Events & commands | `Cx`, `Handler`, `Event`, `pack`, `unpack` |
| Routing | `Url`, `Params`, `cx.url()`, `cx.navigate()`, View Transitions |
| DOM & behaviors | `DomRef`, `Behavior`, `ux_scroll_anchor`, `ux_drag`, `ux_flip`, `ux_editor_caret`, `Rect`, `compute_popover_pos` |
| Browser Web APIs | `storage_get`, `idb_get`, `geo_current`, `observe_resize`, `observe_intersect`, `observe_feed`, `observe_drag`, `observe_keys`, `midi_open`, `CanvasCmds`, `audio_start`, `audio_wave` |
| Editing & OT | `utf16_to_utf8`, `diff_utf16_edit`, `toggle_inline_style`, `render_markdown_inline_html`, `OtOp`, `ot_diff`, `ot_transform` |
| Native SSR | `bite.render_html`, `bite.render_app`, `bite.render_markdown_doc`, `RenderError` |
| HMR & Snapshots | `bite.Schema`, `bind.Pack` |
| Server (`bite.server`) | `Config`, `serve`, `serve_static`, `PublicPage`, `html_page_response`, `AppRoutes`, `ProxyRule`, `ProcessSpec`, `check_wasm_bytes` |
