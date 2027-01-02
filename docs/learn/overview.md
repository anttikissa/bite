# Overview

> **These docs cover Bite for Blood 0.0.30.** Bite is written in [Blood](https://blood-lang.org) and requires no Node.js, npm, or JavaScript bundler.

Bite is a web framework for [Blood](https://blood-lang.org). You write your user interface, browser compute, HTTP server, and background workers in one compiled language.

Write interactive components in Blood HTML (`.blh`). A component reads a `Signal<T>` with `app.count.get()`. An event handler can change it with `app.count.set(0)`. When the count changes, Bite reruns the components that read it and updates the parts of the page that changed.

For example, the [Todo form](/examples/todo) reads the draft as you type. The list reads the saved tasks. Each keystroke updates the form without running the list again.

Every Bite project is wired explicitly in `bite.toml` with no implicit folder rules. Declare your optional HTTP `server`, independent `workers`, scheduled `[cron]` jobs, app `[settings]`, and one or more browser apps (`[app]` or `[apps.<name>]`). Bite traces imports from each entry to compile `.blh` files, watch source files, and bundle colocated component CSS, and gates multi-app routes in server code with `AppRoutes.access`.

For content pages, documentation, and landing pages, Bite renders HTML natively on the server (including direct-to-bytes streaming HTML and `bite.render_html` / `bite.render_app`). Bite never runs hydration. Every page is either server-rendered HTML with zero JavaScript or a fresh WebAssembly app mounted in the browser.

## Where to start

To learn how a Bite interface works, start with the counter and follow it into a form and a list:

1. [Quick start](/docs/quick-start) shows how to run the starter app and change its counter.
2. [Reactivity & State](/docs/concepts/reactivity) explains which components update when you change a value.
3. [Components & Blood HTML (`.blh`)](/docs/concepts/components) connects inputs and buttons to event handlers.
4. [Collections](/docs/concepts/collections) covers keyed rows and grouped lists in `Collection<T>`.

Read [Project shapes](/docs/project-shapes) to configure your own app. [How Bite Works Under the Hood](/docs/concepts/how-bite-works) explains how Bite updates the page and compares it with other frameworks.

## How these docs are organized

- **Learn** teaches Bite concepts step by step, with grounded comparisons to Solid 2, Vue 3, Preact, MobX, Lit, React, and blood-web.
- **Reference** documents every public type, `.blh` construct, directive, and server module in `pkg/bite` and `pkg/bite.server` with exact signatures, examples, and caveats.
- **Recipes & Patterns** ([/recipes](/recipes)) shows complete end-to-end patterns for live SSE sync, collaborative editing, SQLite persistence, and agent APIs.
- **Benchmarks** ([/benchmarks](/benchmarks)) lists measured browser speed, browser memory, Brotli transfer sizes, and single-core ARM server numbers.

## Prerequisites

Bite apps are written in [Blood](https://blood-lang.org). If you have not used Blood yet, read the [Blood documentation](https://blood-lang.org) for `struct`, `enum`, `impl`, `match`, `mut`, `move`, and capability rows (`needs { ... }` and `fails { ... }`).

Follow the links on Bite types and functions to the [API Reference](/docs/reference).
