# Ideas

Loose ideas and experiments for the future. Not a roadmap or commitment. Concrete engineering work with clear next steps lives in `TODO.md`.

## Apps and demos

- **Port real web apps to Bite.** Move existing everyday web apps onto Bite to test routing, forms, auth, mobile behavior, and long-term maintenance under real use rather than demo apps.
- **Classic synthesizer gallery.** Build more classic synthesizers alongside Bite-106 and collect them into a playable gallery.
  - Notes from comparing `blood-web`: Bite's `[app.wasm.<name>]` plus a small app-owned `worklet.js` and `bridge.js` is cleaner and more flexible than baking an audio worklet protocol into the framework. Keeping it in the app lets each synth define its own DSP exports, wire custom Web Audio nodes (such as an `AnalyserNode` oscilloscope), support Web MIDI, and set iOS playback audio sessions without changing Bite.
- **Shared-instrument synth sessions and recording.** Sync two players through an invite link or one-time code so both play the same synthesizer (keys, patch changes, and slider moves). Support two audio modes: each device plays sound locally, or one designated device outputs audio (for example, a laptop or iPad on speakers controlled from a phone). Add recording of both note/parameter events and audio, plus save and playback.

## Benchmarks and comparisons

- **Feature-for-feature Snack clones in React and Solid 2.** Reimplement Snack in React and Solid 2 with the exact same features and edge cases. Compare:
  - Browser memory footprint, startup cost, and interaction speed.
  - How easy each version is to debug, modify, and extend (both by hand and with coding agents).

## Framework

- **Blood HTML (`.blh`) v2 optimizations & ergonomics:**
  - **Pre-size `KeyedList` buffers:** Pass the iterable length (when known) to `bite.keyed_list_with_capacity(n)` so 10,000-row keyed `<for ... key ...>` loops allocate once instead of growing logarithmically.
  - **Zero-copy `static_builder` literal:** Accept `move html: str` or a borrowed static slice in `bite.static_builder` to skip cloning the precomputed static HTML string per render.
  - **Isolate hot container reads in `examples/bench`:** Split the `Bench` table owner from toolbar/stats reads so selecting a row does not scan all 10,000 row IDs.
  - **Selective sub-region memoization:** Isolate expensive independent template regions (such as Markdown rendering in `Message.blh` or static `<option>` lists in `KanbanCard.blh`) without changing ordinary Blood semantics.
  - **Concise event handler syntax:** Reduce `on:click={ctx.on(add.with(1))}` boilerplate once a clean explicit Blood design is settled (no hidden `ctx` invention).
  - **Editor support:** TextMate grammar, formatter, and LSP bridge for `.blh` files.
- **Embedded interactive widgets in SSR pages (islands).** Allow small live Bite apps inside mostly static SSR pages, such as interactive examples inside docs articles or landing pages.
  - What we learned from `blood-web` and Astro:
    - Islands help content-heavy pages with a few scattered widgets, or pages with a heavy optional mode that most visitors never open.
    - Islands add complexity with no payoff for full apps (Snack, Sigma, Bite-106), where the whole screen is interactive and shares state.
    - Bite does not need SSR hydration to support this. Mounting a small Bite app into a target `<div>` on click or when scrolled into view covers the useful case without hydration bugs.
    - If multiple WASM modules ever need to cooperate on one page, `blood-web`'s useful building blocks are lazy boot triggers (`visible`, `interact`, `manual`), an on-demand boot command for a dormant module, and a small in-page topic bus. Each WASM module still has its own isolated memory, so cross-module traffic stays message-based (not shared signals).
- **Run the main site (`bite.kissa.dev`) as a composed Bite app from `bite.toml`.** Today the root `bite.toml` only declares `server = "bite_server.main"`. `server/main.blood` and `build-showcase.sh` still wire the 19 example frontends by hand, spawn `examples/snack`, `examples/auth`, and `examples/sigma` (plus Snack and Sigma bots), and proxy their APIs. The goal is for the root `bite.toml` to declare the main site and mount `examples/snack/bite.toml`, `examples/auth/bite.toml`, `examples/sigma/bite.toml`, and the client-only examples so `bite build`, `bite dev`, and `bite serve` run the whole site without custom glue.
  - Open design questions to solve on the main site before building:
    - **Base paths:** Explicit mount config in the root `bite.toml` is safer than auto-discovery, but a mounted app breaks if it hardcodes root paths (`/api/...`, `/settings`, or `Path=/` cookies). Today Sigma needs `--asset-base` while Snack hardcodes `/snack` and `/api/snack`. Decide how a mounted child receives its prefix without fragile proxy rewriting.
    - **Supervision and data:** The top-level `bite` process should supervise the main site server, Snack, Auth, Sigma, and their bot workers as siblings so restarting the main site server does not restart child servers or bots. Each mounted child needs its own worker token and data path (for `snack.db`, `auth.db`, `sigma.db`, and Snack blobs).
    - **Concurrent `bite dev`:** Running `bite dev` inside `examples/snack` while the main site runs `bite dev` at the repo root must not collide. Internal child servers should bind a free OS-chosen port (or Unix socket) instead of hardcoded `port + 1..3`, and root builds and dev data must stay under the root `dist/` and `.bite/` folders rather than inside `examples/snack/`.
    - **SSR shell around apps:** The main site renders the homepage, docs, and the header frame around each example on the server. `bite.toml` needs a clean way to represent a server-rendered app (no browser `entry`, still bundling CSS and JS) alongside mounted browser apps.
