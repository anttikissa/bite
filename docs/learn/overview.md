# Overview

> **These docs cover Bite for Blood 0.0.30.** Bite is written in [Blood](https://blood-lang.org) and requires no Node.js, npm, or JavaScript bundler.

Bite is a web framework for [Blood](https://blood-lang.org). You write your user interface, browser compute, HTTP server, and background workers in one language.

For interactive apps, Bite compiles your Blood UI to a WebAssembly module. State lives in fine-grained reactive primitives such as `Signal<T>`, `Collection<T>`, and `Memo<T>`. When data changes, Bite updates only the exact DOM bindings that read that data. There is no virtual DOM and no full-tree diffing.

Every Bite project is wired explicitly in `bite.toml` with no implicit folder rules. Declare your optional HTTP `server`, independent `workers`, scheduled `[cron]` jobs, app `[settings]`, and one or more browser apps (`[app]` or `[apps.<name>]`). Bite traces imports from each entry to watch files and bundle colocated component CSS, and gates multi-app routes in server code with `AppRoutes.access`.

For content pages, documentation, and landing pages, Bite renders your exact same `bite.html` templates natively to HTML on the server with `bite.render_html` and `bite.render_app`. Bite never runs hydration. Every page is either server-rendered HTML or a fresh WebAssembly app mounted in the browser.

> **Compared to Solid 2 and React:** Bite follows [SolidJS 2.0](https://docs.solidjs.com)'s fine-grained reactivity model rather than [React](https://react.dev)'s virtual DOM re-rendering. Unlike SolidStart or Next.js, Bite skips hydration completely so there is never a hydration mismatch or duplicate client bundle for static pages.

## Where to start

If you are new to Bite, read these guides in order:

1. [Quick start](/docs/quick-start) installs the `bite` CLI and walks through your first counter app with `bite.toml` and live hot reload.
2. [Project shapes](/docs/project-shapes) shows how to configure full-stack apps with `server`, `workers`, `[settings]`, and multiple `[apps.<name>]`, browser-only demos, or pure SSR sites.
3. [Reactivity & State](/docs/concepts/reactivity) covers `Ids`, `Signal<T>`, `Memo<T>`, `Projection`, and `Local<T>`.
4. [Components & bite.html](/docs/concepts/components) covers `Program<S>`, components, event handlers, `bite.html`, directives, `bite.for_each`, and `bite.portal`.
5. [Collections](/docs/concepts/collections) covers keyed rows and grouped lists in `Collection<T>`.

## How these docs are organized

- **Learn** teaches Bite concepts step by step, with direct comparisons to Solid 2, React, Svelte, and Vue.
- **Reference** documents every single public type, function, directive, and server module in `pkg/bite` and `pkg/bite.server` with exact signatures, examples, and caveats.
- **Recipes & Patterns** ([/recipes](/recipes)) shows complete end-to-end patterns for live SSE sync, collaborative editing, SQLite persistence, and agent APIs.
- **Benchmarks** ([/benchmarks](/benchmarks)) lists measured browser speed, browser memory, Brotli transfer sizes, and single-core ARM server numbers.

## Prerequisites

Bite apps are written in [Blood](https://blood-lang.org). If you have not used Blood yet, read the [Blood documentation](https://blood-lang.org) for `struct`, `enum`, `impl`, `match`, `mut`, `move`, and capability rows (`needs { ... }` and `fails { ... }`).

Every Bite symbol in inline code across this site links directly to its entry in the [API Reference](/docs/reference).
