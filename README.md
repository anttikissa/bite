<p align="left">
  <img src="server/site/logo.png" alt="Bite logo" width="112" height="112">
</p>

# Bite

## A note from the author

Bite is my experiment to make a minimal web framework based on Blood. I'm looking for something like SolidJS - render a DOM structure once and have the runtime mutate it efficiently in response to events and data changes, using signals and stores or whatever the Blood equivalent would be.

Aiming to be fast in all aspects - low .wasm footprint, efficient browser updates, quick turnaround time when developing. Also "make it easy to write the right code correctly the first time", which is another type of fast.

I suspect one downside will be lack of debuggability - when something breaks on the browser you'll be left with a bunch of WASM and can't really poke around in the devtools console - haven't really checked what's the debuggability story there in modern browsers.

The text below was AI-written, and you can probably ignore most of it. It contains information, sure, but is probably not particularly enjoyable to read unless you are an LLM yourself. 

## What is this

A reactive web framework for [Blood](https://github.com/anomalyco/blood) WebAssembly and native SSR without hydration. Live showcase: [bite.kissa.dev](https://bite.kissa.dev).

Write the browser UI, heavy browser compute, and the native server in one compiled language. There is no virtual DOM and no JavaScript toolchain.

Components use signals and Blood HTML (`.blh`), our take on JSX with real HTML: PascalCase component tags (`<TodoRow {id} />`, `<Dialog title="Hi">...</Dialog>`) and native `<if>` / `<match>` / `<for>` control flow. There is nothing to register.

```html
@derive(bite.EventHandler)
fn add(mut app: App, mut ctx: bite.Cx, n: u64) {
    app.count.set(mut ctx, app.count.untrack() + n)
}

@derive(bite.EventHandler)
fn reset(mut app: App, mut ctx: bite.Cx) {
    app.count.set(mut ctx, 0)
}

@derive(bite.Component)
fn view(app: App, mut ctx: bite.Cx) -> bite.View {
    let count = app.count.get(mut ctx)

    <section class="Apples">
      <h2 aria-live="polite">
        <match count>
          <case 0>No apples</case>
          <case 1>One apple</case>
          <case n if (n > 99)>99+ apples</case>
          <case n>{n} apples</case>
        </match>
      </h2>
      <div class="actions">
        <button type="button" on:click={add.with(1)}>Add one</button>
        <button type="button" on:click={add.with(50)}>Add 50</button>
        <if (count > 0)>
          <button type="button" on:click={reset}>Eat them all</button>
        </if>
      </div>
    </section>
}
```

Void elements (`<input>`, `<br>`) need no `/>`, standard HTML attributes (`class`, `for`, `autocomplete`) work as written, and the compiler catches invalid HTML nesting early. See the [Blood HTML Reference](docs/reference/blh.md).

## Why Bite and project goals

Bite lets you write heavy browser compute, reactive UI, and a real-time server in one language: Blood.

- **Heavyweight WASM modules + UI in one language:** Build canvas 2D/3D games, Figma-style editors, Web Audio DSP and synthesizers, emulators, or photo and video editors where the compute engine shares types and memory directly with the interface -- no JS/WASM glue layer between two languages.
- **Multiplayer and live streaming by default:** Designed around live updates from the start, targeting 100 to 1,000+ concurrent live users on a single small server with minimal CPU and RAM overhead.
- **Performance and footprint targets:**
  - Match or beat Solid 2 on browser DOM speed.
  - Keep the Hello World download floor under 50 KB Brotli (a WASM runtime and bridge will never beat VanillaJS on an empty page, so the floor stays tight instead).
  - Use less memory and server hardware than JS stacks on real-world apps, both in the browser and on the server.
- **Developer experience for humans and agents:** Fast hot reloading that works out of the box, paired with predictable Blood code that both developers and AI agents can change reliably (to be tested empirically against matching Solid 2 and React versions of the Snack example).

## Benchmarks

Browser runs measured on Apple M5 macOS Chrome 159 (with Linux ARM64 Chromium 158 as a cross-check); server runs measured on one Linux ARM64 core (Hetzner Cloud CAX21), all with full optimizations (`bite build --full`):

- **Server memory & headroom (synthetic vs Bun `1.4.4`):** 2.8 MB idle RAM (`18.4 MB` in Bun), 19.3 MB RAM for 1,000 live SQLite+SSE users at 1.5 ms p99 (`50.7 MB` / `15.7 ms` in Bun), ~50% more concurrent chat users before saturation, and 35,000 live HTTP connections in 9.6 MB RAM. Native servers in Rust, Zig, or Go are expected to be comparable.
- **Browser DOM performance:** On Apple M5 macOS Chrome (11 targets interleaved), Bite (`1.046x` baseline) sits in the top tier alongside Solid 2 (`1.030x`, `+1.5%`), `blood-web-slots` (`1.032x`), Leptos (`1.039x`), Silkenweb (`1.048x`), Svelte 5 (`1.051x`), and Dioxus (`1.053x`), while running **2.7% faster** than Vue 3.5 (`1.074x`), **9.1% faster** than `blood-web` VDOM (`1.151x`), and **17.6% faster** than React 19 (`1.270x`). Bite is fastest overall on 10,000-row creation (`203.2 ms`).
- **Browser memory:** Real OS tab RAM on macOS (`Physical footprint`: `40.2 MB` at 1,000 rows, `182.7 MB` at 10,000 rows) is the **lowest among all 10 real frameworks at 10,000 rows** (`-3.8%` vs Svelte 5, `-3.9%` vs Solid 2, `-12.9%` vs Vue 3.5, `-13.5%` vs React 19, `-13.9%` vs Leptos, `-16.9%` vs Dioxus, and `-17.0%` vs `blood-web` VDOM).
- **Minimum download size:** ~44 KB Brotli floor (Hello World is 44.3 KB for the WebAssembly runtime and JS host), so tiny apps cannot beat VanillaJS (1.0 KB), Svelte 5 (9.7 KB), Solid 2 (20.0 KB), `blood-web-slots` (23.3 KB), or Vue 3.5 (23.4 KB). The keyed table app transfers 49.8 KB (`-13.8%` vs React 19, `-57.2%` vs Dioxus, right beside Leptos at 49.3 KB). Real-world app comparisons against React and Solid ports of Snack are planned.

See [BENCHMARKS.md](BENCHMARKS.md) for descriptions of every tested framework, full tables, and methodology.

## Versioning

Versions follow the Blood compiler version: `0.0.x.y` is tested on Blood `0.0.x` and may work on newer releases too. If Bite falls far behind the latest Blood release, it has either reached perfection -- or been abandoned.

See [CHANGELOG.md](CHANGELOG.md) for release history.

## Project status

Bite was born on 2026-12-28. Because version numbers track Blood compiler releases rather than framework maturity (`1.0` / `2.0`), progress is tracked in three phases:

| Phase | Goal | Progress | Status |
|---|---|---|---|
| **Phase 1: Feature parity** | Match modern React / Solid 2 app capabilities | Done | Core reactive UI, `Memo<T>`, routing with View Transitions, portals, HMR, `Loading`/`Errored`, DOM ref lifecycle, and zero-bundler JS interop all ship |
| **Phase 2: Performance & footprint** | Within 10% of Solid 2 on DOM speed; less RAM than JS frameworks on real apps; < 50 KB Brotli hello-world transfer | Targets hit | Benchmarks on Blood `0.0.30` sit within 1.5% of Solid 2 on DOM speed (`1.046x` vs `1.030x`), beat Vue 3.5, `blood-web`, and React 19, and rank #1 on 10k-row tab RAM (`182.7 MB` vs `190.1 MB`), with 44.3 KB Brotli hello world |
| **Phase 3: Ideal Blood DX** | Find the best way to express DOM UI in Blood | ~85% | Blood HTML (`.blh`) ships across all examples with HTML tags, `<if>` / `<match>` / `<for>`, PascalCase component tags, live `children: bite.View`, conditional opening-tag attributes, and compile-time static templates. Event handler shorthand and further DX polish remain |

### Phase 1 checklist

| Area | Status | Notes |
|---|---|---|
| Signals / reactive collections | Done | `Signal<T>`, `Collection<T>`, `Projection`, `Local<T>`, and computed `Memo<T>` |
| Keyed lists & DOM adoption | Done | `for_each` with minimal-move reordering and cross-container state preservation |
| Portals | Done | Render overlays (menus, dialogs) into `document.body` or any selector |
| Routing & smart `<a href>` | Done | `ctx.url()`, `match_path`, History API link interception, and View Transitions (`data-transition`, `ctx.navigate_transition`, `ctx.view_transition`) |
| Dev hot reloading (HMR) | Done | Auto-rebuild with `@derive(bite.Schema)` state preservation |
| Async, streaming & loading | Done | `Query<K, T>`, `Async<T>`, `fetch`/`stream_get`/`sse`, auto-abort, `await_view`/`errored`, and wrapper-free `Loading` and `Errored` boundaries |
| DOM refs | Done | `DomRef` supports focus, selection, scroll, animation, geometry queries, and declarative `.attach()` / `.observe_resize()` / `.observe_intersect()` / Canvas / element access |
| Arbitrary JS / Web API interop | Done | Explicit `js` and `files` in `bite.toml`, binary `OP_JS` bridge (`ctx.js`/`ctx.js_at`/`ctx.post_js`/`r.attach`), and lazy-loaded `bite-web.js` (`localStorage`, IndexedDB, Canvas 2D, `AudioWorklet` DSP) |

## How it works

Bite combines **component-owner reactivity** (like [Vue 3](https://vuejs.org/guide/extras/reactivity-in-depth.html), [MobX](https://mobx.js.org/understanding-reactivity.html), and [Preact Signals](https://preactjs.com/guide/v10/signals/)) with **compile-time static HTML templates and flat hole patching** (like [Lit](https://lit.dev/docs/templates/overview/)). Bite uses Solid 2's clear state names (`Signal`, `Memo`, `Projection`, `Loading`, `Errored`), with no virtual DOM and no hydration. Read [How Bite Works Under the Hood](docs/learn/how-bite-works.md) for architecture diagrams and detailed comparisons with Solid 2, Vue 3, Preact, MobX, Lit, React, and [`blood-web`](https://github.com/anomalyco/blood-web).

- **Blood HTML (`.blh`) templates:** Real HTML tags (`<input>`, `<br>`, `<svg>`), `<if>` / `<else>` / `<match>` / `<case>` / `<for>`, conditional opening-tag attributes/directives, and PascalCase component tags (`<TodoRow {id} />`, `<Dialog title="...">...</Dialog>`) compiled at build time into precomputed static HTML strings and template hashes (`bite.static_builder`). Plain `.blood` files can still use `bite.html"""..."""`.
- **Component-owner reactive state:** `Signal<T>`, `Collection<T>`, `Projection`, `Local<T>`, `Memo<T>`, and `Query<K, T>` record which component owners read which handles, rerunning only affected owners and patching only changed holes in the real DOM.
- **Code-first routing:** `ctx.url()` subscribes to the browser URL, `url.match_path("/channels/:id")` parses typed params/queries, normal `<a href="/channels/2">` links navigate via History API, and `data-transition` or `ctx.navigate_transition` runs View Transitions.
- **Keyed lists and portals:** `<for id in ids key id><Row {id} /></for>` reorders with LIS minimal moves and adopts owners across containers while keeping their DOM nodes and local state intact; portals render overlays (menus, dialogs) into `document.body`.
- **Standalone WASM and thin JS host:** Apps compile to freestanding WebAssembly modules driven by `host/bite.js` in dev and pre-minified `host/bite.min.js` (`12.5 KB` Brotli) in prod, with zero JS runtime needed for users.
- **Blood `pkg/http` dev/prod server:** `bite` runs on Blood's first-party `http` package with HMR, Brotli, `--proxy`, and SSE via `http.SseHub`.

## Native SSR without hydration

Bite separates server-side HTML rendering from interactive WebAssembly mounting. You choose one mode per page, with no hydration layer and no mismatch bugs.

- **Pure SSR (`bite.HtmlOut`, `@blh_stream`, `bite.render_html`, `bite.render_app`, and `bite.Head`):** Compile `.blh` templates directly to coalesced byte-buffer writes on the server (73.9% faster than `blood-web` on 1,000-row tables, `+0 B` client WASM) or render Bite views and whole apps with `use_head` tag deduplication across layouts, nested routes, and live WebAssembly views (`ctx.use_head`). Content and documentation pages ship complete HTML with zero JavaScript and zero WebAssembly.
- **Interactive WebAssembly & Home Screen (PWA):** Interactive pages can show a complete Bite SSR page first and mount a fresh WebAssembly app on tap (or directly on deep routes), replacing `#root` wholesale with zero hydration markers. Serverless apps can set `head = "head.html"` in `bite.toml` to add titles, Open Graph previews, and web app manifests while keeping automatic CSS bundling, WASM boot, and dev HMR.

Attach rendered documents to `bite.server.Config` using `PublicPage.html` and `Config.missing_html`:

```blood
pages: [
    bite.server.PublicPage {
        path: "/",
        title: "My app",
        description: "What it does.",
        html: bite.render_html(view_home())?,
    },
    bite.server.PublicPage {
        path: "/chat",
        title: "Chat",
        description: "Talk to your team.",
        subpaths: true,
        html: bite.render_html(view_chat_page())?,
    },
],
missing_html: bite.render_html(view_not_found())?,
public_origin: "https://example.com",
```

- People and crawlers receive the same complete HTML response on every route.
- To update a page without restarting the server, set `PublicPage.html_file` or `PublicPage.markdown_file`. Bite reads the requested file on each request.
- Standalone apps can still use a static `index.html` with `{{page.*}}` placeholders when `PublicPage.html` is empty.
- Bite serves `/robots.txt` and `/sitemap.xml` from `pages`, and answers unknown addresses with status 404.
- Agents that send `Accept: text/markdown` receive each page as Markdown. `/llms.txt` introduces the site and lists its public pages.
- Set `index: false` to ask search engines to skip a page. This does not protect private data.

## Install

Requires the Blood compiler (`0.0.30`), Clang 18 or newer (16+ on x86_64), and `wasm-ld`. Install the `bite` CLI and browser bridge. If Blood or Clang is missing, the script offers to install them first:

```sh
curl https://bite.kissa.dev/install.sh | sh
```

The script downloads the latest release and builds `~/.blood/bin/bite`. Later, run `bite update` to update to the latest release (or `bite update --check` to check first).

To install from a clone of this repo instead, run `./install.sh`.

## Create a new app

Run `bite new` to create a working Blood + Bite project with `package.blood`, `bite.toml`, `AGENTS.md`, and a starter app:

```sh
bite new myapp
cd myapp
bite dev
```

Or create an app inside an empty or fresh folder you already made (`mkdir myapp && cd myapp && bite new`). Choose a template with `--template`:

- `basic` (default): counter app with colocated component CSS and a test
- `bare`: minimal empty shell
- `fullstack`: client app + Blood HTTP server + SQLite + live SSE

Open `http://127.0.0.1:8173`. `bite dev` compiles WASM, traces your imports to watch Blood files and bundle colocated component CSS, serves a clean HTML shell (or your own `html`), and hot-reloads on save.

Every Bite app is still a plain Blood package with explicit wiring in `bite.toml`, so you can also add Bite to any existing Blood package with `blood pkg add github:anttikissa/bite@v0.0.30.8 --path pkg/bite` and `ffi: Ffi { symbols: ["bite_*"] }`.

### Full-stack app (UI + server + workers in one project)

Add `pkg/bite.server` to the same project:

```sh
blood pkg add github:anttikissa/bite@v0.0.30.8 --path pkg/bite.server
```

Declare the server, optional background workers, scheduled jobs, app settings, and browser apps in `bite.toml` (put your files in any folders you like):

```toml
server = "myapp.server.main"
workers = "myapp.bots.main"

[settings]
reset_secs = 3600

[cron]
"0 3 * * *" = "myapp.cleanup.main"   # every night at 03:00

[app]
entry = "myapp.client.root"
css = "client/styles.css"
js = "client/bridge.js"
```

Run the exact same commands:

```sh
bite new     # creates a new project (basic, bare, or fullstack)
bite dev     # builds WASM, server, and workers; hot-reloads UI; restarts changed processes
bite check   # compiles .blh templates and typechecks apps, server, workers, and cron
bite build   # builds dist/apps/app.wasm, dist/server, dist/workers/*, and dist/cron/* (--full for full LTO)
bite serve   # runs the server, workers, and [cron] jobs in production
bite update  # updates the bite CLI to the latest release (--check, --force)
```

See `examples/snack/` for a complete full-stack app with SQLite, `@derive(http.Api)`, `http.SseHub`, `[settings]`, and an independent bot worker.

## Hot module replacement (HMR)

With `bite dev`, you can edit a form and see the result without reloading the page or filling it out again. The tradeoff is that **you can lose work that exists only on the page**. Use `bite build` and `bite serve` for production.

- **Edit CSS:** Bite replaces the stylesheet. The input you're typing in stays in place.
- **Edit client Blood code:** The server rebuilds the whole WASM module and notifies the browser over `/__hmr`. The browser takes a snapshot of the app state, closes the old instance and downloads the new module. Bite recreates the DOM from the restored state and restores scroll positions for matching `DomRef` IDs.

### Which form values survive?

Try typing a task in [Todo](examples/todo/client/main.blood) without submitting it. Change the button label in [TodoForm](examples/todo/client/components/TodoForm.blh) and save. The draft survives because `TodoApp` stores it in a `bite.Signal<str>`. The binding works in both directions:

```html
<input type="text" value={draft} on:input={edit_draft}>
```

`value={draft}` on `<input>` compiles to `prop:value` and displays the value read from `app.draft.get(mut ctx)`. On each edit, `on:input` runs the `edit_draft` event handler, which copies the new text into the signal:

```blood
@derive(bite.EventHandler)
fn edit_draft(mut app: TodoApp, mut ctx: bite.Cx, ev: bite.Event) { if ev is .Input { text, .. } { app.draft.set(mut ctx, text.clone()) } }
```

If you read the fields only on submit, the snapshot has no record of what you typed. In a checkout form, for example, bind the name and payment method. The view can then show the card fields again when the restored payment method is credit card.

### Where it can bite you

- **A schema change can reset the whole form.** Todo derives `bind.Pack` to serialize the app and `bite.Schema` to check compatibility. Its schema covers `TodoApp` and the types inside it. Changing a component or an event handler keeps your draft. Adding a field to `TodoApp` changes the schema, so Bite discards the entire snapshot and shows a notice.
- **Typing can be interrupted.** Even a bound input can lose keystrokes after the snapshot. Bite doesn't restore focus, selection or browser undo history. Save important drafts separately.
- **A missing confirmation doesn't mean the action failed.** A WASM swap cancels pending requests in the browser. The server may already have placed an order. Retrying blindly can place it twice. Check the order status first, or reuse the same order ID on retries and have the server reject duplicates.

## Run this repo

```sh
./dev
```

Open `http://127.0.0.1:8173`.

Run `./build.sh` to build only Bite. Run `./build-showcase.sh` to build Bite and all examples with fast defaults (thin LTO for WebAssembly without `wasm-opt`, `--opt 1` without LTO for native servers; `brotli` is optional). Both skip programs whose source, compiler, and build flags have not changed; delete `dist/.stamps` to rebuild everything. Run `./build-slow.sh` for a full-LTO build of Bite (pass `--showcase` to also run full LTO and `wasm-opt` on all examples).

To test and build Bite:

```sh
blood test pkg/bite/ pkg/bite.server/ server/ examples/todo/ examples/snack/ examples/sigma/
./build.sh
```

## Examples

Try all 19 apps live at [bite.kissa.dev](https://bite.kissa.dev) or run them locally with `./dev`:

- **[Snack](https://bite.kissa.dev/snack)** (`examples/snack`) -- Single-project full-stack chat app with SQLite, `@derive(http.Api)`, `http.SseHub` live streaming, channels, DMs, threads, reactions, History API routing, and an independent bot worker.
- **[Bite-106](https://bite.kissa.dev/bite-106)** (`examples/bite-106`) -- Polyphonic Web Audio synthesizer whose DSP engine compiles to an extra Blood WASM module running inside an `AudioWorklet`.
- **[Sigma](https://bite.kissa.dev/sigma/)** (`examples/sigma`) -- Multiplayer vector & UI design studio with Auto Layout, Light/Dark color variables, Alt-hover redlines, SVG/PNG export, text OT, and supervised editing bots.
- **[Auth & Devices](https://bite.kissa.dev/auth)** (`examples/auth`) -- SQLite accounts with Blood Argon2id hashing, guarded routes, live SSE device sessions, user-agent parsing, and remote sign-out.
- **[Kanban](https://bite.kissa.dev/kanban)** (`examples/kanban`) -- 4-column board with drag and drop for mouse and touch, editable priority and assigned person, live search, and priority filters.
- **[Markdown Editor](https://bite.kissa.dev/editor)** (`examples/editor`) -- Editor with undo/redo, IME handling, caret-anchored slash menu portal, and live preview.
- **[Todo](https://bite.kissa.dev/todo)** (`examples/todo`) -- TodoMVC with `.blh` templates, `Collection`, keyed lists, and state-preserving HMR.
- **[Conduit](https://bite.kissa.dev/conduit)** (`examples/conduit`) -- Blog split into three apps with `[apps.<name>]`, each with its own WASM. The README explains the costs and how the apps share data.
- **[Device Features](https://bite.kissa.dev/device)** (`examples/device`) -- Location, compass, voice, video, photos, and a saved note. The browser code is one short file in the app. To add your own, follow [Write a bridge](https://bite.kissa.dev/docs/write-a-bridge).
- **[Spreadsheet](https://bite.kissa.dev/sheet)** (`examples/sheet`) -- Formula parser, topological dependency DAG, cycle detection, and surgical cell updates in Blood WASM.
- **[Employee Data Grid](https://bite.kissa.dev/datagrid)** (`examples/datagrid`) -- 10,000-row dataset sorted, filtered, paginated, and edited directly in Blood WASM.
- **[Order Book](https://bite.kissa.dev/orderbook)** (`examples/orderbook`) -- Live bid/ask depth ladder with cumulative volume bars, spread telemetry, and high-frequency tick simulation.
- **[Collaborative Editor](https://bite.kissa.dev/collab)** (`examples/collab`) -- Operational transformation via `bite.ot_transform` with up to 100 concurrent bots and caret-preserving splices.
- **[Markdown Outline](https://bite.kissa.dev/outline)** (`examples/outline`) -- Structured block outliner with section folding, indentation, 500-block stress mode, and streamed imports.
- **[Service Fleet Monitor](https://bite.kissa.dev/monitor)** (`examples/monitor`) -- 120 live service nodes with fine-grained `Collection` patches, non-blocking restarts, and log streaming with `Loading`.
- **[Log Explorer](https://bite.kissa.dev/logs)** (`examples/logs`) -- 10,000+ log archive in a 200-row DOM window with live burst streaming and detail inspection.
- **[Stream Workbench](https://bite.kissa.dev/apilab)** (`examples/apilab`) -- HTTP streaming, SSE inspection, replay history, and `Loading` and `Errored` boundaries.
- **[Table Benchmark](https://bite.kissa.dev/bench)** (`examples/bench`) -- Keyed 1k/10k row create, replace, update-every-10th, swap, select, and clear benchmark.
- **[Kanban Stats](https://bite.kissa.dev/kanban-stats)** (`examples/kanban_stats`) -- Live board analytics widget showing column breakdown, priority mix, and throughput.
