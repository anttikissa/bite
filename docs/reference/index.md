# API Reference

Complete reference for every public type, function, directive, and server primitive in `pkg/bite` and `pkg/bite.server`.

New to Bite? Start with the [counter](/docs/quick-start). In `.blh`, use `app.count.get()` and `app.count.set(value)` to read and write a `Signal<T>`. The [Signal reference](/docs/reference/signal) also gives the signatures for plain `.blood` files.

## Reactivity & State

| Primitive | Purpose | Closest equivalent |
|---|---|---|
| `Ids` | Monotonic ID allocator for reactive handles | — |
| `Signal<T>` | Single reactive value | [Solid `createSignal`](https://docs.solidjs.com/reference/solid-js/reactivity/create-signal), [React `useState`](https://react.dev/reference/react/useState), Svelte `$state` |
| `Collection<T>` | Keyed and grouped record collection | TanStack DB `Collection`, Redux Toolkit `createEntityAdapter` |
| `Projection` | One active ID; only the old and new rows update | Solid `createProjection` |
| `Memo<T>` | Cached derived computation | [Solid `createMemo`](https://docs.solidjs.com/reference/solid-js/reactivity/create-memo), [React `useMemo`](https://react.dev/reference/react/useMemo), Vue `computed` |
| `Local<T>` | Per-owner component-local state | React per-instance `useState` |

Looking for `createContext` / `useContext`? Read [Context considered harmful](/docs/context-considered-harmful).

## Components & Templates

| Primitive | Purpose | Closest equivalent |
|---|---|---|
| `Program<S>`, components & event handlers | Where an app starts, and the functions that draw and handle events | Component functions and event handlers |
| [Blood HTML (`.blh`)](/docs/reference/blh) | HTML templates, `<if>`/`<match>`/`<for>`, component tags, live `children`, conditional attributes | Vue SFC templates, Svelte templates, Lit |
| `bite.html` | Inline Blood HTML string interpolator and directives | Lit `html\`...\`` |
| `bite.for_each` | Keyed reactive child component list | [Solid `<For>`](https://docs.solidjs.com/reference/solid-js/components-jsx/for), React keyed `.map` |
| `bite.for_each_view` | Inline sibling `ViewList` without owners | Inline fragment list |
| `bite.child` | Mount one child component owner | Child component element |
| `bite.portal` | Render child into another DOM element | [Solid `<Portal>`](https://docs.solidjs.com/reference/solid-web/components/portal), React `createPortal` |

## Async, Streams & Boundaries

| Primitive | Purpose | Closest equivalent |
|---|---|---|
| `Async<T>` & `loading` | Async state enum, `loading`, `await_view`, `suspend`, `errored` | [Solid `<Loading>`](https://docs.solidjs.com/reference/solid-js/components-jsx/loading) |
| `Loading` | Fallback while a subtree waits for data | [Solid `<Loading>`](https://docs.solidjs.com/reference/solid-js/components-jsx/loading), React `<Suspense>` |
| `Errored` | Fallback after an error, until reset | [Solid `<Errored>`](https://docs.solidjs.com/reference/solid-js/components-jsx/errored), React error boundary |
| `Query<K, T>` | Stale-while-revalidate keyed fetch/stream | [TanStack Query](https://tanstack.com/query), Solid 2 async [`createMemo`](https://docs.solidjs.com/reference/solid-js/reactivity/create-memo) |
| `LineFramer` & `SseSyncState` | Incremental NDJSON line framer and SSE reconnect cursor | Streaming parser + EventSource cursor |

## Events, Routing, Browser APIs & SSR

| Area | Primitives |
|---|---|
| Events & commands | `Cx`, `Handler`, `Event`, `pack`, `unpack` |
| Routing | `Url`, `Params`, `ctx.url()`, `ctx.navigate()`, View Transitions |
| DOM & layout | `DomRef`, `DomRef.attach`, `Rect`, `compute_popover_pos` |
| Browser Web APIs | `storage_get`, `idb_get`, `observe_resize`, `observe_intersect`, `CanvasCmds` |
| Editing & OT | `utf16_to_utf8`, `diff_utf16_edit`, `apply_utf16_splice`, `OtOp`, `ot_diff`, `ot_transform` |
| Native SSR | `HtmlOut`, `HtmlText`, `HtmlAttr`, `@blh_stream`, `bite.render_html`, `bite.render_app`, `bite.render_app_with_head`, `RenderError` |
| Head & Metadata | `Head`, `HeadTag`, `head.use_head`, `ctx.use_head` |
| HMR & Snapshots | `bite.Schema`, `bind.Pack` |
| Server (`bite.server`) | `bite.toml`, `Settings`, `Config`, `serve`, `serve_static`, `render_app_shell`, `PublicPage`, `html_page_response`, `AppRoutes`, `AppAccess`, `ProxyRule`, `ProcessSpec`, `check_same_origin`, `check_wasm_bytes` |
