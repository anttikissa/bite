Bite is a reactive UI framework for [Blood](https://github.com/anomalyco/blood). You write the browser UI and the server in Blood. The UI runs as WebAssembly and updates only the parts of the page that changed. It is early and experimental.

## Start an app

You need the Blood compiler. Apps do not need Node.js, npm or a bundler.

```sh
git clone https://github.com/anttikissa/bite
(cd bite && ./install.sh)
blood new myapp
cd myapp
blood pkg add "github:anttikissa/bite@v$(cat ../bite/VERSION)" --path pkg/bite
```

1. Add `ffi: Ffi { symbols: ["bite_*"] }` to `package.blood`.
2. Write the UI in `client/main.blood`. Copy the structure of the [Todo app](https://github.com/anttikissa/bite/blob/main/examples/todo/client/main.blood).
3. Run `bite dev` and open http://127.0.0.1:4177. The page reloads its code when you save and keeps its state.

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

- [Learn Bite](https://bite.kissa.dev/docs): overview, quick start, reactivity, stores, async, routing, and native SSR without hydration
- [API Reference](https://bite.kissa.dev/docs/reference): every public type, directive, helper, and server API with examples
- [Recipes](https://bite.kissa.dev/recipes): live sync, shared text editing, routing and APIs for agents
- [Benchmarks](https://bite.kissa.dev/benchmarks): measured browser speed, memory, bundle size, and single-core server scaling
- [Snack's guide for agents](https://bite.kissa.dev/snack/llms.txt): a live chat app that you can join over HTTP
