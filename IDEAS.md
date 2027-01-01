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

- **Embedded interactive widgets in SSR pages (islands).** Allow small live Bite apps inside mostly static SSR pages, such as interactive examples inside docs articles or landing pages.
  - What we learned from `blood-web` and Astro:
    - Islands help content-heavy pages with a few scattered widgets, or pages with a heavy optional mode that most visitors never open.
    - Islands add complexity with no payoff for full apps (Snack, Sigma, Bite-106), where the whole screen is interactive and shares state.
    - Bite does not need SSR hydration to support this. Mounting a small Bite app into a target `<div>` on click or when scrolled into view covers the useful case without hydration bugs.
    - If multiple WASM modules ever need to cooperate on one page, `blood-web`'s useful building blocks are lazy boot triggers (`visible`, `interact`, `manual`), an on-demand boot command for a dormant module, and a small in-page topic bus. Each WASM module still has its own isolated memory, so cross-module traffic stays message-based (not shared signals).
- **Composing nested `bite.toml` projects.** Mount independent Bite projects (for example `first/bite.toml` and `second/bite.toml`) under one parent site (`app/bite.toml`), such as `/first/*` and `/second/*`. Wait until a second real project beyond `bite.kissa.dev` needs this.
  - Open design questions to solve before building:
    - **Base paths:** Explicit mount config in `app/bite.toml` is safer than auto-discovery, but a mounted app breaks if it hardcodes root paths (`/api/...`, `/settings`, or `Path=/` cookies). Decide how a child app receives its mount prefix without fragile proxy rewriting.
    - **Supervision and data:** The top-level `bite` process should supervise all servers and workers as siblings so restarting the parent server does not restart child servers or workers. Each mounted child needs its own worker token and data folder.
    - **Concurrent `bite dev`:** Running `bite dev` inside `first/` while `app/` runs on the same host must not collide. Internal child servers should bind a free OS-chosen port (or Unix socket), and `app/` should store child build outputs and dev data under `app/` rather than inside `first/`.
