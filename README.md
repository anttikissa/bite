<p align="left">
  <img src="host/logo.png" alt="Bite logo" width="112" height="112">
</p>

# Bite

## A note from the author

Bite is my experiment to make a minimal web framework based on Blood. I'm looking for something like SolidJS - render a DOM structure once and have the runtime mutate it efficiently in response to events and data changes, using signals and stores or whatever the Blood equivalent would be.

Aiming to be fast in all aspects - low .wasm footprint, efficient browser updates, quick turnaround time when developing. Also "make it easy to write the right code correctly the first time", which is another type of fast.

I suspect one downside will be lack of debuggability - when something breaks on the browser you'll be left with a bunch of WASM and can't really poke around in the devtools console - haven't really checked what's the debuggability story there in modern browsers.

The text below was AI-written, and you can probably ignore most of it. It contains information, sure, but is probably not particularly enjoyable to read unless you are an LLM yourself. 

## What is this

A reactive DOM framework for [Blood](https://github.com/anomalyco/blood) WebAssembly.

```blood
.Row { id } => {
    let .Some(it) = a.items.get(mut cx, id) else { return bite.none() }
    let text = it.text.clone()
    let done = it.done
    bite.html"""
    <li class="item" class:done=${done}>
      <input type="checkbox" prop:checked=${done} on:change=${cx.on(Msg.Toggle { id })}>
      <span on:click=${cx.on(Msg.Toggle { id })}>${text}</span>
      <button on:click=${cx.on(Msg.Delete { id })}>x</button>
    </li>
    """
}
```

## Version 0.0.26.2

Versions follow the Blood compiler version: `0.0.x.y` is tested on Blood `0.0.x` and may work on newer releases too. If Bite falls far behind the latest Blood release, it has either reached perfection — or been abandoned.

See [CHANGELOG.md](CHANGELOG.md) for release history.

## How it works

- **Native HTML templates:** `bite.html"""..."""` runs on Blood's `@interpolator` and patches only changed bindings in the real DOM.
- **Fine-grained reactive state:** `Cell<T>`, `Store<T>`, `Local<T>`, and `Query<K, T>` track which components read what, rerunning only affected owners.
- **Code-first routing:** `cx.url()` subscribes to the browser URL, `url.match_path("/channels/:id")` parses typed params/queries, and normal `<a href="/channels/2">` links navigate via History API.
- **Keyed lists and portals:** Components can move across containers while keeping their DOM nodes and local state intact; portals render overlays (menus, dialogs) into `document.body`.
- **Standalone WASM and thin JS host:** Apps compile to freestanding WebAssembly modules driven by an unminified browser bridge (`host/bite.js`).
- **Blood `pkg/http` dev/prod server:** `bite` runs on Blood's first-party `http` package with HMR, Brotli, `--proxy`, and SSE via `http.SseHub`.

## Client rendering

Bite renders in the browser via WebAssembly instead of server-side rendering and hydration. Skipping hydration keeps the runtime simple and avoids server/client mismatches. Static HTML for search engines and social previews is planned separately for crawler user agents only.

## Install

Requires the Blood compiler (`0.0.26`). Install the `bite` CLI and browser bridge once from this repo:

```sh
./install.sh
```

This builds `~/.blood/bin/bite` and copies `host/bite.js` to `~/.blood/share/bite/bite.js`.

## Create a new app

Create a Blood package and add Bite (no scaffolding generator needed):

```sh
blood new myapp
cd myapp
blood pkg add github:anttikissa/bite@v0.0.26.2 --path pkg/bite
```

Add `ffi: Ffi { symbols: ["bite_*"] }` to `package.blood`, implement `bite.Ui<Node>` with `@export("bite_*")` entrypoints, and start the dev server:

```sh
bite dev
```

Open `http://127.0.0.1:4177`. `bite dev` compiles WASM automatically, serves a default HTML shell (or your own `index.html` and `styles.css`), and hot-reloads on save.

To proxy API calls to a backend during development:

```sh
bite dev --proxy /api=http://127.0.0.1:8080
```

For full-stack Blood API routes, use Blood's own `pkg/http` (`@derive(http.Api)`, `@derive(http.Query)`, `http.SseHub`) — see `examples/slack_api/routes/api/` for a working example with channels, validated query params, mutations, and live SSE.

## Run this repo

```sh
./dev
```

Open `http://127.0.0.1:4177`.

Tests and release build (`wasm-opt` and `brotli` are optional):

```sh
blood test pkg/bite/ server/ examples/slack_api/
./build.sh
```

## Examples

- `examples/todo` — TodoMVC with `bite.html`, `Store`, keyed lists, and HMR.
- `examples/kanban` — 4-column board moving cards across columns while preserving inline edit state and menus.
- `examples/editor` — Markdown editor with undo/redo, IME handling, a caret-anchored slash menu portal, and live preview.
- `examples/slack` + `examples/slack_api` — Multi-channel chat with History API URL routing, Blood `pkg/http` API routes (`@derive(http.Api)`, `@derive(http.Query)`, `http.SseHub`), streaming line decoding, optimistic sends, and threads.
