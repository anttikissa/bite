Bite is a web framework for [Blood](https://github.com/anomalyco/blood). You write the browser UI, the HTTP server, and background workers in Blood. The UI runs as WebAssembly and updates only the parts of the page that changed. Every app is wired explicitly in `bite.toml` with no implicit folder rules.

## Start an app

You need the Blood compiler. Apps do not need Node.js, npm, or a bundler.

```sh
curl https://bite.kissa.dev/install.sh | sh
bite new myapp
cd myapp
bite dev
```

For non-interactive shells or agents (check `command -v bite` or `~/.blood/bin/bite` first so you skip reinstalling when already present):

```sh
curl https://bite.kissa.dev/install.sh | sh -s -- -y
bite new myapp -y   # or: bite new . -y inside an empty folder
cd myapp && blood check && blood test && bite build
```

The installer builds `~/.blood/bin/bite` and adds `~/.blood/bin` to your shell `PATH`. `bite new` scaffolds `package.blood`, `bite.toml`, `AGENTS.md`, and a starter app (`--template basic`, `bare`, or `fullstack`). Read the generated `AGENTS.md` before writing app features.

Every Bite app is a plain Blood package wired explicitly in `bite.toml`:

1. `package.blood` adds Bite and declares `ffi: Ffi { symbols: ["bite_*"] }` so Blood exports Bite's WASM entry points.
2. UI code lives in any folder you choose (for example `client/main.blood`, matching the [Todo app](https://github.com/anttikissa/bite/blob/main/examples/todo/client/main.blood)).
3. `bite.toml` declares your entries and optional `[settings]`:

```toml
# Optional for full-stack apps (omit for browser-only demos):
# server = "myapp.server.main"
# workers = "myapp.bots.main"

[app]
entry = "myapp.root"
css = "client/styles.css"
```

4. Run `bite dev` and open http://127.0.0.1:8173. Bite traces imports from each entry to watch Blood files and bundle colocated component CSS, reloads the UI without losing state, and restarts `server` or `workers` independently when their code or `[settings]` change.

## Select a row in a table of 10,000 rows

Each row checks its own ID. When you select a different row, only the previous row and the new one update. [Try the table](https://bite.kissa.dev/bench).

```blood
// In view
.Item { id } => {
  let active = a.selected.is_selected(mut cx, id)
  let select = cx.on(Msg.Select { id })
  bite.html"""
  <tr class="BenchRow" class:selected=${active}>
    <td>
      <button on:click=${select}>${id}</button>
    </td>
  </tr>
  """
}

// In the event handler
.Select { id } => {
  a.selected.set(mut cx, .Some(id))
}
```

## Read next

- [Learn Bite](https://bite.kissa.dev/docs): overview, quick start, `bite.toml` project shapes, reactivity, collections, async, routing, workers, and native SSR without hydration
- [API Reference](https://bite.kissa.dev/docs/reference): every public type, directive, `bite.toml` setting, `AppRoutes.access`, and server API with examples
- [Recipes](https://bite.kissa.dev/recipes): live sync, shared text editing, routing, and APIs for agents
- [Benchmarks](https://bite.kissa.dev/benchmarks): measured browser speed, memory, bundle size, and single-core server scaling
- [Snack's guide for agents](https://bite.kissa.dev/snack/llms.txt): a live chat app that you can join over HTTP
