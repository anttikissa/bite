# How Bite Works Under the Hood

Bite pairs **component-owner reactivity** with **compile-time static HTML templates**. There is no virtual DOM and no hydration.

Understanding the two halves of that architecture makes Bite's performance profile, API names, and tradeoffs easy to predict.

```text
  Signal / Collection write
            |
            v
  1. Dependency Graph (WASM)      -> Marks only the component owners that read it
            |
            v
  2. Component Owner Reruns       -> Runs those component functions, returns flat Views
            |
            v
  3. Flat Hole Diff (WASM)        -> Compares new Hole[] vs previous Hole[]
            |
            v
  4. Compact Binary Batch         -> Sends only changed hole ops across WASM -> JS
            |
            v
  5. Browser Host (host/bite.js)  -> Clones cached <template> once; patches exact DOM slots
```

## 1. Reactive tracking: component-owner granularity

Every function annotated with `@derive(bite.Component)` is an independent **reactive owner**.

When Bite renders an owner, it passes a mutable context (`mut ctx: bite.Cx`). Every reactive read through that context records a dependency edge from that state handle to the current owner:

- `app.count.get(mut ctx)` subscribes this owner to `count`.
- `app.rows.get(mut ctx, id)` subscribes this owner only to row `id`.
- `app.selected.is_selected(mut ctx, id)` subscribes this owner only to selection changes involving `id`.
- `app.summary.get(mut ctx, ...)` subscribes this owner to a cached `Memo<T>`.

When an event handler writes to a signal or collection row, Bite marks **only the owners that read that exact handle** dirty, coalesces multiple writes in the same event into one flush pass, and reruns dirty owners shallowest-first.

If a branch stops reading a signal (for example, an `<if>` branch flips from true to false), Bite diffs the owner's read set and removes the stale subscription automatically.

### Why component owners instead of Solid's run-once closures?

In [SolidJS](https://docs.solidjs.com/concepts/reactivity), each component function executes **once**, and every dynamic JSX expression compiles into a fine-grained JavaScript closure subscribed directly to its own signals.

Bite intentionally uses **component-owner reactivity** instead — the same execution granularity used by [Vue 3's component render effect](https://vuejs.org/guide/extras/reactivity-in-depth.html), [MobX `observer`](https://mobx.js.org/understanding-reactivity.html), and [Preact Signals](https://preactjs.com/guide/v10/signals/):

1. **Ordinary Blood control flow and ownership:** Blood enforces value ownership and does not store heap-allocated capturing closures across renders. With component owners, `let count = app.count.get(mut ctx)` is a plain local variable — standard `if`, `match`, `for`, and borrowed `view` slices work with zero closure traps or stale-snapshot surprises.
2. **Tiny memory footprint:** Storing one subscription edge per owner instead of one closure + subscriber list per DOM expression keeps WebAssembly memory tight (matching Solid 2's RAM at 10,000 rows in [Benchmarks](/benchmarks)).
3. **Predictable performance scaling:** When a list has 10,000 rows, each `<Row {id} />` is its own component owner. Updating one row or toggling selection wakes 1 or 2 tiny row owners, not the list or the rest of the page.

> **API vocabulary vs execution model:** Bite borrows Solid 2's clear primitive names (`Signal<T>`, `Memo<T>`, `Projection`, `Loading`, `Errored`, `for_each`) because they describe *what* the state holds cleanly. Under the hood, execution follows the MobX / Vue 3 / Preact Signals owner model paired with Lit-style static template patching.

## 2. DOM rendering: static templates and flat hole patching

When a dirty component owner reruns, Bite does **not** build or diff a virtual DOM tree of elements and attribute maps.

Instead, the Blood HTML (`.blh`) compiler turns each HTML template into a **precomputed static string** and a **compile-time 64-bit FNV-1a template ID** (`tid`). Dynamic expressions become a flat array of typed `Hole` values (`Text`, `Int`, `Flag`, `On`, `Ref`, `Sub`, `Subs`, `Kids`, `Portal`).

For example, a row template:

```html
<tr class="BenchRow" class:selected={selected}>
  <td class="id">{id}</td>
  <td class="label"><a class="link" on:click={ctx.on(select.with(id))}>{label}</a></td>
</tr>
```

compiles at build time into one static template call:

- **Static HTML** (computed once at compile time): `"<tr class=\"BenchRow\" class:selected=\x01>...<td class=\"id\">\x01</td>..."`
- **Template hash** (`tid`): a constant `u64` literal (zero runtime string concatenation or hashing)
- **Flat hole buffer**: `[Flag(selected), Int(id), On(select), Text(label)]`

### What happens on the browser side

1. **First mount of a template ID:** `host/bite.js` parses the static HTML string **once** into a browser `<template>`, walks the hole markers once to record each slot's DOM path, and caches the compiled template by integer ID.
2. **Subsequent mounts:** The host clones the cached `<template>` (`cloneNode(true)`) and fills only the initial hole values.
3. **Updates:** Inside WebAssembly, Bite compares each new `Hole` against the instance's previous `Hole` at the same index. Unchanged holes emit nothing. Changed holes append compact binary opcodes into a single buffer flushed once at the end of the frame.

This is the same core rendering insight as [Lit (`lit-html`)](https://lit.dev/docs/templates/overview/): static HTML structure is never re-parsed and never diffed — only the dynamic hole values are checked and patched.

## 3. Flat views and component `children`

Bite keeps `View` strictly **flat** (no recursive heap tree of boxed nodes). A `View` holds two flat arrays: `chunks: Vec<ViewChunk>` and `holes: Vec<Hole>`.

- **Inline subviews** (`<if>`, `<match>`, unkeyed `<for>`) append their chunks and holes directly into the parent builder's flat arrays and reference them by `u32` chunk index (`Hole.Sub` / `Hole.Subs`).
- **Leaf components** (`<TodoRow {id} />`) pack their props into a flat byte slice (`ComponentCall<A>`). If a parent reruns and packs identical bytes for a child, Bite skips rerunning that child completely.
- **Slotted components** (`<Dialog title="Confirm">...</Dialog>`) keep the live `children: bite.View` out of the packed props bytes. The parent appends the child view's chunks contiguously into its own flat buffer, records `(first_chunk, chunk_count)`, and hands the extracted child `View` to the wrapper owner's cold side table (`owner_children`). Leaf components pay zero bytes for this feature.

## 4. List reconciliation and cross-container adoption

Keyed loops (`<for id in ids key id><Card {id} /></for>`) reconcile child owners in three fast paths before falling back to general reordering:

1. **Prefix and suffix trim:** Unchanged items at the start and end match in a linear scan with zero allocations.
2. **O(1) swap detection:** Exchanging two rows emits two DOM moves and zero map allocations.
3. **Longest Increasing Subsequence (LIS):** Arbitrary shuffles and multi-insertions compute the LIS of retained keys and move only the minimum number of DOM nodes.
4. **Cross-container adoption:** When `Collection.move_grouped` moves an item from one column to another (such as moving a Kanban card between columns), the orphaned owner is adopted by the new list in the same flush pass — preserving its live DOM nodes, focus, and `Local<T>` state.

## 5. Server rendering without hydration

Bite separates server HTML from interactive WebAssembly cleanly instead of trying to hydrate one into the other:

- **Pure server HTML (0 B JS, 0 B WASM):** Content pages, docs, landing pages, and data tables render natively in Blood directly to HTML bytes. No hydration markers, no serialized state blobs, and no hydration mismatch errors.
- **Interactive WebAssembly (wholesale mount):** Interactive apps compile to freestanding zero-import WebAssembly (`wasm32-unknown-unknown`) and mount cleanly into their container.

See [Rendering & SSR](/docs/concepts/ssr) for server rendering modes, including direct-to-bytes streaming templates.

---

## How Bite compares to other frameworks

| Framework | Reactivity granularity | DOM update strategy | Templates | SSR & hydration | Runtime |
|---|---|---|---|---|---|
| **Bite** | Component owners (`Signal`, `Collection`, `Projection`, `Memo`) | Compile-time static `<template>` + flat hole diffing (no VDOM) | Blood HTML (`.blh`) & `bite.html` | Pure SSR or wholesale WASM mount (**no hydration**) | Blood -> zero-import WASM + ~12 KB JS host |
| **[Solid 2](https://docs.solidjs.com/concepts/reactivity)** | Per-expression fine-grained closures (components run once) | Compiled DOM creation + direct reactive node bindings (no VDOM) | JSX compiled by Babel/Vite | SSR + hydration (SolidStart) | JavaScript |
| **[Vue 3](https://vuejs.org/guide/extras/reactivity-in-depth.html)** | Component `ReactiveEffect` (tracks reads during render) | Compiler-optimized VDOM with static hoisting & patch flags | Single-File Components (`.vue`) | SSR + hydration (Nuxt / Vue SSR) | JavaScript |
| **[Preact Signals](https://preactjs.com/guide/v10/signals/)** | Component tracking + direct text-node signal bindings | Lightweight VDOM diffing + signal text fast path | JSX / HTM | SSR + hydration | JavaScript |
| **[MobX](https://mobx.js.org/understanding-reactivity.html)** | Tracked reactions / `observer` components | Delegates rendering to React/Preact VDOM | Host framework (usually JSX) | Host framework | JavaScript |
| **[Lit](https://lit.dev/docs/templates/overview/)** | Reactive properties on Web Components | Static `<template>` cloning + dynamic part dirty checking (no VDOM) | JS tagged template literals (`html\`...\``) | Declarative Shadow DOM + hydration | JavaScript |
| **[React](https://react.dev/learn/render-and-commit)** | Component state (`useState`); reruns subtree top-down | Virtual DOM fiber tree diffing + commit phase | JSX | SSR + RSC + hydration | JavaScript |
| **[blood-web](https://github.com/anomalyco/blood-web)** | Elm-style `init`/`update`/`draw` (`Cmds`/`Subs`) + opt-in `View.memo` | 56 B flat-arena VDOM reconciler + optional `web.slots` template API | Blood builder functions (`View.tag`, `View.cls`) | Progressive tiers (0 B / tap JS / WASM islands) + **zero-marker in-place hydration** | Blood -> zero-import WASM + tiered JS runtimes |

### Bite vs React

In [React](https://react.dev/learn/render-and-commit), calling `setState` schedules a re-render of that component and every child below it unless memoized. React rebuilds virtual element objects, diffs the fiber tree, and commits DOM changes.

In Bite:
- Updating a `Signal<T>` or `Collection<T>` row wakes **only** the owners that read it. Parent and sibling components do not run.
- `Projection` updates only the old and new selected rows (2 owners instead of 1,000).
- There is no virtual DOM tree allocation or tree diff — only flat hole comparisons on dirty owners.
- There are no dependency arrays (`useEffect`, `useMemo`, `useCallback`) and no Rules of Hooks.

### Bite vs Solid 2

Bite shares Solid 2's API names (`Signal`, `Memo`, `Projection`, `Loading`, `Errored`, `for_each`) and its rejection of the virtual DOM.

The core difference is **how often a component body runs**:
- In **Solid 2**, a component runs once as a setup function; every `{expr}` inside JSX becomes an independent reactive computation closure.
- In **Bite**, a component function runs again whenever one of its own tracked reads changes, then diffs its flat holes against the previous render.

In practice, when each list item or independent panel is its own component (`<Row {id} />`), both frameworks isolate updates to the exact changed rows. On Apple M5 Chrome across 11 interleaved targets ([Benchmarks](/benchmarks)), Bite stays within 1.5% of Solid 2 overall (`1.046x` vs `1.030x`), finishes ahead of Svelte 5 (`1.051x`), Vue 3.5 (`1.074x`), `blood-web` VDOM (`1.151x`), and React 19 (`1.270x`), and uses the least 10,000-row tab memory (`182.7 MB` vs Solid 2's `190.1 MB`).

### Bite vs Vue 3, Preact Signals, and MobX

Bite's dependency tracking follows the exact same rule as [Vue 3](https://vuejs.org/guide/extras/reactivity-in-depth.html), [MobX](https://mobx.js.org/understanding-reactivity.html), and [Preact Signals](https://preactjs.com/guide/v10/signals/): any reactive value read while a component executes becomes a dependency of that component, and writes notify only dependent components.

Where Vue 3 and Preact hand the component's output to a VDOM diff, Bite pairs that tracking graph with [Lit](https://lit.dev/docs/templates/overview/)-style compile-time static templates and flat hole patching inside WebAssembly.

### Bite vs `blood-web`

[`blood-web`](https://github.com/anomalyco/blood-web) is another Blood 0.0.30 web framework that compiles to freestanding zero-import WebAssembly with no JavaScript toolchain. Both projects share Blood's strengths — small native servers, fast WebAssembly, and zero Node/npm build steps — while making deliberately different architectural bets:

- **State & reactivity:** `blood-web` follows an Elm-style `init`/`update`/`draw` architecture with a flat-arena VDOM reconciler (`Tree` + opt-in `View.memo`) and a separate VDOM-free `web.slots` escape hatch. Bite makes signal-driven component-owner reactivity (`Signal`, `Collection`, `Projection`, `Memo`) and flat static templates the single default path — no manual `View.memo` boundaries and no two separate view systems.
- **Templates:** `blood-web` constructs views with Blood builder calls (`View.tag`, `View.cls`, `View.table`). Bite compiles HTML5-first templates in Blood HTML (`.blh`) directly into precomputed static templates and hashes, with `<if>`, `<match>`, `<for>`, and `<Component />` tags.
- **SSR & hydration:** `blood-web` focuses on progressive enhancement tiers (0 B static -> tiny tap runtime -> WASM islands) with zero-marker in-place DOM hydration (`View.mount`). Bite takes a strict **no-hydration** stance: content pages stream directly to bytes from `.blh` templates (`bite.HtmlOut` and `@blh_stream`) while interactive apps mount fresh WebAssembly roots without reconciling against server DOM. In paired interleaved benchmarks rendering identical HTML, Bite's direct `.blh` SSR runs **73.9% faster** than `blood-web` on 1,000 rows (`76.2 us` vs `292.2 us`) and **76.7% faster** on 100 rows (`7.1 us` vs `30.5 us`), with `+0 B` client WASM overhead.

**Which should you choose?** Choose `blood-web` if you prefer Elm-style unidirectional `update` loops, built-in spring/FLIP animations, and progressive islands that hydrate server HTML in place. Choose **Bite** if you want real HTML5 templates (`.blh`), automatic signal-driven component updates with O(1) collections and selection, and a clean no-hydration boundary between pure server pages and rich interactive WebAssembly apps.

## Performance tips for Bite authors

Because reactivity runs at component-owner granularity, three simple habits keep large apps fast:

1. **Give hot rows and panels their own `@derive(bite.Component)`:** Put `<Row {id} />` inside `<for id in ids key id>` so updating row #42 never reruns the parent table.
2. **Keep high-frequency reads out of container owners:** If a root component reads both `app.rows.ids(mut ctx)` and a fast-changing `app.selected.get(mut ctx)`, changing selection reruns the root and scans the row ID list. Read `selected` in a small `<Stats />` child component instead.
3. **Cache derived filters and totals in `Memo<T>`:** If a derived summary scans a collection, wrap it in `Memo<T>` so unchanged results short-circuit downstream renders.
4. **Use leaf components for 10,000-row lists:** Slotted `<Wrapper>...</Wrapper>` children are great for dialogs, cards, and layout shells, but the parent builds their child `View` on every parent redraw. For massive keyed tables, pass IDs to leaf row components (`<BenchRow {id} />`).
