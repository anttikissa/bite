# Quick start

This guide installs the Bite CLI, creates a working Blood WebAssembly app, and starts live hot reload. You need only the [Blood compiler](https://blood-lang.org) (`0.0.28`). You do not need Node.js, Bun, npm, or Vite.

## 1. Install the Bite CLI

Clone the Bite repository and run the installer once:

```sh
git clone https://github.com/anttikissa/bite
(cd bite && ./install.sh)
```

The installer builds `~/.blood/bin/bite` from pure Blood and copies the tiny browser host (`bite.js` and `bite.min.js`) to `~/.blood/share/bite/`.

## 2. Create a new project

Every Bite app is a normal [Blood package](https://blood-lang.org):

```sh
blood new counter
cd counter
blood pkg add github:anttikissa/bite@v0.0.28.10 --path pkg/bite
```

Open `package.blood` and expose Bite's WASM exports with `ffi`:

```blood
Package {
    name: "counter"
    src: "."
    entry: "counter.main"
    deps: [Dep { name: "bite", caps: [] }]
    caps: []
    test_caps: []
    ffi: Ffi { symbols: ["bite_*"] }
}
```

> **Why `caps: []`?** Browser code runs in WebAssembly with zero host imports. Instead of calling OS APIs directly, Bite queues browser commands through `Cx`.

## 3. Write your first component

Create `client/main.blood` (you can place files in any folder you choose; `bite.toml` points Bite at your Blood entry):

```blood
namespace counter

@derive(Copy, Eq, bind.Pack, bite.Schema)
pub enum Node { Root }

@derive(Copy, Eq, bind.Pack, bite.Schema)
pub enum Msg { Inc, Dec, Reset }

@derive(bind.Pack, bite.Schema)
pub struct App {
    pub count: bite.Signal<i64>
}

priv fn App.new() -> App {
    let ids = bite.Ids.new()
    App { count: ids.signal(0i64) }
}

impl bite.Ui<Node> for App {
    fn view(a: Self, _n: Node, mut cx: bite.Cx) -> bite.View {
        let n = a.count.get(mut cx)
        bite.html"""
        <main class="Counter">
          <h1>Counter</h1>
          <p class="value">${n}</p>
          <div class="actions">
            <button on:click=${cx.on(Msg.Dec)}>-1</button>
            <button on:click=${cx.on(Msg.Inc)}>+1</button>
            <button on:click=${cx.on(Msg.Reset)}>Reset</button>
          </div>
        </main>
        """
    }

    fn on(mut a: Self, _n: Node, msg: [u8], _ev: bite.Event, mut cx: bite.Cx) {
        match bite.unpack<Msg>(msg) {
            .Some(.Inc) => a.count.set(mut cx, a.count.untrack() + 1i64)
            .Some(.Dec) => a.count.set(mut cx, a.count.untrack() - 1i64)
            .Some(.Reset) => a.count.set(mut cx, 0i64)
            .None => {}
        }
    }
}
```

Add the thin WASM entry wrapper (`Host`) at the bottom of `client/main.blood`, or copy the layout from the [Todo example](https://github.com/anttikissa/bite/blob/main/examples/todo/client/main.blood).

Create `bite.toml` in the project root:

```toml
[app]
entry = "counter.main"
```

## 4. Run the dev server

```sh
bite dev
```

Open `http://127.0.0.1:4177`. Bite compiles your Blood code to `dist/dev/apps/app.wasm`, bundles colocated CSS, and watches for changes.

Edit the heading or add a button and save. Bite recompiles the module and preserves your live `count` value automatically via `bite.Schema` and `bind.Pack`.

## 5. Build for production

```sh
bite build
bite serve
```

`bite build` compiles your WASM module with size optimization, verifies that it has zero WASM imports via `check_wasm_bytes`, and prepares `dist/apps/app.wasm`. The default build is quick. Run `bite build --full` for a slower build with full link-time optimization.

## Next steps

- Learn how projects scale from client-only to full-stack in [Project shapes](/docs/project-shapes).
- Explore how `Signal<T>`, `Memo<T>`, and `Collection<T>` track updates in [Reactivity & State](/docs/concepts/reactivity).
