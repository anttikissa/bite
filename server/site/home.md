Bite is a reactive UI framework for [Blood](https://github.com/anomalyco/blood). You write the browser UI, the HTTP server, and background workers in Blood. The UI runs as WebAssembly and updates only the parts of the page that changed. Every app is wired explicitly in `bite.toml` with no implicit folder rules.

## Start an app

You need the Blood compiler. Apps do not need Node.js, npm, or a bundler.

```sh
curl https://bite.kissa.dev/install.sh | sh
blood new myapp
cd myapp
blood pkg add github:anttikissa/bite@v0.0.29.2 --path pkg/bite
```

The script downloads the latest release and builds `~/.blood/bin/bite`.

1. In Blood's `package.blood`, add `ffi: Ffi { symbols: ["bite_*"] }` so Blood exports Bite's WASM entry points.
2. Write your UI entry in any folder you choose (for example `client/main.blood`, matching the [Todo app](https://github.com/anttikissa/bite/blob/main/examples/todo/client/main.blood)).
3. Declare your entries and optional `[settings]` in `bite.toml`:

```toml
# Optional for full-stack apps (omit for browser-only demos):
# server = "myapp.server.main"
# workers = "myapp.bots.main"

[app]
entry = "myapp.root"
css = "client/styles.css"
```

4. Run `bite dev` and open http://127.0.0.1:4177. Bite traces imports from each entry to watch Blood files and bundle colocated component CSS, reloads the UI without losing state, and restarts `server` or `workers` independently when their code or `[settings]` change.

## What a component looks like

```blood
.Row { id } => {
    let .Some(it) = a.items.get(mut cx, id) else { return bite.none() }
    let text = it.text.clone()
    bite.html"""
    <li class="item" class:done=${it.done}>
      <span on:click=${cx.on(Msg.Toggle { id })}>${text}</span>
      <button on:click=${cx.on(Msg.Delete { id })}>x</button>
    </li>
    """
}
```

## Read next

- [Learn Bite](https://bite.kissa.dev/docs): overview, quick start, `bite.toml` project shapes, reactivity, collections, async, routing, workers, and native SSR without hydration
- [API Reference](https://bite.kissa.dev/docs/reference): every public type, directive, `bite.toml` setting, `AppRoutes.access`, and server API with examples
- [Recipes](https://bite.kissa.dev/recipes): live sync, shared text editing, routing, and APIs for agents
- [Benchmarks](https://bite.kissa.dev/benchmarks): measured browser speed, memory, bundle size, and single-core server scaling
- [Snack's guide for agents](https://bite.kissa.dev/snack/llms.txt): a live chat app that you can join over HTTP
