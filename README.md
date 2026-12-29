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

Every Bite app is **one Blood package** (no scaffolding generator needed):

```sh
blood new myapp
cd myapp
blood pkg add github:anttikissa/bite@v0.0.26.2 --path pkg/bite
```

Add `ffi: Ffi { symbols: ["bite_*"] }` to `package.blood`, implement `bite.Ui<Node>` in `client/main.blood`, and run:

```sh
bite dev
```

Open `http://127.0.0.1:4177`. `bite dev` compiles WASM automatically, serves a default HTML shell (or your own `index.html` and `client/styles.css`), and hot-reloads on save.

### Full-stack app (UI + API + workers in one project)

Add `pkg/bite.server` to the same project:

```sh
blood pkg add github:anttikissa/bite@v0.0.26.2 --path pkg/bite.server
```

Organize your project cleanly inside one folder:

```text
myapp/
  package.blood          # entry: "myapp.server.main"
  client/main.blood      # browser WASM UI (`myapp.client.main`)
  routes/                # page views + `routes/api/` HTTP/SSE endpoints
  server/main.blood      # mounts API routes + workers via `bite.server.serve(...)`
  common/                # types and helpers shared by client and server
```

Run the exact same commands:

```sh
bite dev    # builds WASM + server, hot-reloads UI, restarts server on edits, runs workers
bite build  # builds dist/app.wasm (zero imports) + dist/server
bite serve  # runs the exact same server and workers in prod
```

See `examples/slack/` for a complete single-project full-stack app with SQLite, `@derive(http.Api)`, `@derive(http.Query)`, `http.SseHub`, and a periodic bot worker.

## Run this repo

```sh
./dev
```

Open `http://127.0.0.1:4177`.

Tests and release build (`wasm-opt` and `brotli` are optional):

```sh
blood test pkg/bite/ pkg/bite.server/ server/ examples/slack/
./build.sh
```

## Examples

- `examples/todo` — TodoMVC with `bite.html`, `Store`, keyed lists, and HMR.
- `examples/kanban` — 4-column board moving cards across columns while preserving inline edit state and menus.
- `examples/editor` — Markdown editor with undo/redo, IME handling, a caret-anchored slash menu portal, and live preview.
- `examples/slack` — Single-project full-stack Slack app (`client/`, `server/`, `routes/`, `common/`) with History API routing, Blood SQLite storage, `@derive(http.Api)` + `http.SseHub`, streaming line decoding, threads, and a periodic bot worker.
