# Overview

> **These docs cover Bite for Blood 0.0.30.** Bite is written in [Blood](https://blood-lang.org) and requires no Node.js, npm, or JavaScript bundler.

Bite is a web framework for [Blood](https://blood-lang.org). You write your user interface, browser compute, HTTP server, and background workers in one compiled language.

For interactive apps, Bite compiles your Blood HTML (`.blh`) components to a freestanding WebAssembly module with zero host imports. State lives in tracked reactive primitives (`Signal<T>`, `Collection<T>`, `Projection`, `Memo<T>`, `Local<T>`). When data changes, Bite reruns only the component owners that read that data and patches only the changed holes in precomputed static HTML templates. There is no virtual DOM and no full-tree diffing.

Every Bite project is wired explicitly in `bite.toml` with no implicit folder rules. Declare your optional HTTP `server`, independent `workers`, scheduled `[cron]` jobs, app `[settings]`, and one or more browser apps (`[app]` or `[apps.<name>]`). Bite traces imports from each entry to compile `.blh` files, watch source files, and bundle colocated component CSS, and gates multi-app routes in server code with `AppRoutes.access`.

For content pages, documentation, and landing pages, Bite renders HTML natively on the server (including direct-to-bytes streaming HTML and `bite.render_html` / `bite.render_app`). Bite never runs hydration. Every page is either server-rendered HTML with zero JavaScript or a fresh WebAssembly app mounted in the browser.

> **Mental model:** Bite uses Solid 2's clear state names (`Signal`, `Memo`, `Projection`, `Loading`, `Errored`), executes updates at **component-owner granularity** like [Vue 3](https://vuejs.org/guide/extras/reactivity-in-depth.html), [MobX](https://mobx.js.org/understanding-reactivity.html), and [Preact Signals](https://preactjs.com/guide/v10/signals/), and patches DOM slots via compile-time static templates like [Lit](https://lit.dev/docs/templates/overview/). Unlike React, there is no virtual DOM; unlike Next.js, SolidStart, or `blood-web`, there is no hydration. Read [How Bite Works Under the Hood](/docs/concepts/how-bite-works) for the full architecture and framework comparison.

## Where to start

If you are new to Bite, read these guides in order:

1. [Quick start](/docs/quick-start) installs the `bite` CLI and walks through your first `.blh` app with `bite.toml` and live hot reload.
2. [Project shapes](/docs/project-shapes) shows how to configure full-stack apps with `server`, `workers`, `[settings]`, and multiple `[apps.<name>]`, browser-only demos, or pure SSR sites.
3. [How Bite Works Under the Hood](/docs/concepts/how-bite-works) explains component-owner reactivity, flat static templates, keyed reconciliation, and how Bite compares to Solid 2, Vue 3, Preact, MobX, Lit, React, and `blood-web`.
4. [Reactivity & State](/docs/concepts/reactivity) covers `Ids`, `Signal<T>`, `Memo<T>`, `Projection`, and `Local<T>`.
5. [Components & Blood HTML (`.blh`)](/docs/concepts/components) covers `Program<S>`, `.blh` HTML5 templates, `<if>`/`<match>`/`<for>`, component tags with `children`, conditional attributes, and portals.
6. [Collections](/docs/concepts/collections) covers keyed rows and grouped lists in `Collection<T>`.

## How these docs are organized

- **Learn** teaches Bite concepts step by step, with grounded comparisons to Solid 2, Vue 3, Preact, MobX, Lit, React, and `blood-web`.
- **Reference** documents every public type, `.blh` construct, directive, and server module in `pkg/bite` and `pkg/bite.server` with exact signatures, examples, and caveats.
- **Recipes & Patterns** ([/recipes](/recipes)) shows complete end-to-end patterns for live SSE sync, collaborative editing, SQLite persistence, and agent APIs.
- **Benchmarks** ([/benchmarks](/benchmarks)) lists measured browser speed, browser memory, Brotli transfer sizes, and single-core ARM server numbers.

## Prerequisites

Bite apps are written in [Blood](https://blood-lang.org). If you have not used Blood yet, read the [Blood documentation](https://blood-lang.org) for `struct`, `enum`, `impl`, `match`, `mut`, `move`, and capability rows (`needs { ... }` and `fails { ... }`).

Every Bite symbol in inline code across this site links directly to its entry in the [API Reference](/docs/reference).
