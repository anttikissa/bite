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

## Version 0.0.26.1

Versions follow the Blood compiler version: `0.0.x.y` is tested on Blood `0.0.x` and may work on newer releases too. If Bite falls far behind the latest Blood release, it has either reached perfection — or been abandoned.

See [CHANGELOG.md](CHANGELOG.md) for release history.

## How it works

- **Native HTML templates:** `bite.html"""..."""` runs on Blood's `@interpolator` and patches only changed bindings in the real DOM.
- **Fine-grained reactive state:** `Cell<T>`, `Store<T>`, `Local<T>`, and `Query<K, T>` track which components read what, rerunning only affected owners.
- **Keyed lists and portals:** Components can move across containers while keeping their DOM nodes and local state intact; portals render overlays (menus, dialogs) into `document.body`.
- **Standalone WASM and thin JS host:** Apps compile to freestanding WebAssembly modules driven by a small unminified browser bridge (`host/bite.js`).
- **State-preserving HMR:** A pure Blood dev server (`bite-server`) recompiles changed targets, hot-swaps CSS, and preserves app state across reloads when the schema matches.

## Client rendering

Bite renders in the browser via WebAssembly instead of server-side rendering and hydration. Skipping hydration keeps the runtime simple and avoids server/client mismatches. Static HTML for search engines and social previews is planned separately for crawler user agents only.

## Quick start

Requires the Blood compiler (`0.0.26`). `wasm-opt` and `brotli` are optional and used automatically by `build.sh` when installed.

```sh
./build.sh
./dist/bite-server
```

Open `http://127.0.0.1:4177`.

Production mode (serves pre-compressed `.br` assets when available):

```sh
./dist/bite-server --prod --port 4177
```

Tests:

```sh
blood test pkg/bite/ server/
```

## Examples

- `examples/todo` — TodoMVC with `bite.html`, `Store`, keyed lists, and HMR.
- `examples/kanban` — 4-column board moving cards across columns while preserving inline edit state and menus.
- `examples/editor` — Markdown editor with undo/redo, IME handling, a caret-anchored slash menu portal, and live preview.
- `examples/slack` — Multi-channel chat with live HTTP/SSE endpoints, async queries, streaming line decoding, optimistic sends, and threads.
