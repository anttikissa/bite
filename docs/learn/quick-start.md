# Quick start

This guide installs the Bite CLI, creates a working Blood WebAssembly app, and starts live hot reload. You need the [Blood compiler](https://blood-lang.org) (`0.0.30`), Clang 18 or newer (16+ on x86_64), and `wasm-ld`. You do not need Node.js, Bun, npm, or Vite.

## 1. Install the Bite CLI

Run the installer. It needs `git`. If Blood or Clang is missing, it offers to install them first:

```sh
curl https://bite.kissa.dev/install.sh | sh
```

The script downloads the latest release and builds `~/.blood/bin/bite`.

The installer also copies the small browser files (`bite.js` and `bite.min.js`) to `~/.blood/share/bite/`.

To update an existing installation later, run `bite update` (or `bite update --check` to check for a newer release first).

## 2. Create a new project

Create a starter app with `bite new` and start the dev server:

```sh
bite new counter
cd counter
bite dev
```

You can also create an app inside a fresh directory you already made (`mkdir counter && cd counter && bite new`), or choose another starter with `--template bare` or `--template fullstack`.

`bite new` writes a plain [Blood package](https://blood-lang.org) (`package.blood`, `bite.toml`, `AGENTS.md`, and starter files under `client/`). If you prefer wiring an existing Blood package by hand:

```sh
blood new counter
cd counter
rm main.blood
blood pkg add github:anttikissa/bite@v0.0.30.4 --path pkg/bite
```

Set `package.blood` to expose Bite's WASM exports via `ffi`:

```blood
Package {
    name: "counter"
    src: "."
    entry: "counter.root"
    deps: [Dep { name: "bite", source: .Git { url: "https://github.com/anttikissa/bite.git", tag: "v0.0.30.4", path: "pkg/bite" }, caps: [] }]
    caps: []
    test_caps: []
    ffi: Ffi { symbols: ["bite_*"] }
}
```

> **Why `caps: []`?** Browser code cannot use files, the network, or other system features directly, so the app needs no permissions. Your app asks for browser actions through `Cx`.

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

Add this code at the bottom of `client/main.blood`. It connects your app to the browser, and it is the same in every app except for the `App` and `Node` names:

```blood
priv fn schema() -> u64 {
    bite.combine_schema(App.schema_hash(), bite.combine_schema(Node.schema_hash(), Msg.schema_hash()))
}

@export("bite_open")
pub fn bite_open() -> u64 { bite.host_open<App, Node>(App.new(), Node.Root, schema()) }

@export("bite_init")
pub fn bite_init(handle: u64, mut out: [u8]) -> u32 { bite.host_init<App, Node>(handle, mut out) }

@export("bite_flush")
pub fn bite_flush(handle: u64, mut out: [u8]) -> u32 { bite.host_flush<App, Node>(handle, mut out) }

@export("bite_event")
pub fn bite_event(handle: u64, owner: u32, gen: u32, inst: u32, slot: u32, kind: u32, payload: [u8], mut out: [u8]) -> u32 {
    bite.host_event<App, Node>(handle, owner, gen, inst, slot, kind, payload, mut out)
}

@export("bite_resume")
pub fn bite_resume(handle: u64, payload: [u8], mut out: [u8]) -> u32 {
    bite.host_resume<App, Node>(handle, payload, mut out)
}

@export("bite_export_state")
pub fn bite_export_state(handle: u64, mut out: [u8]) -> u32 {
    bite.host_export_state<App, Node>(handle, mut out)
}

@export("bite_import_state")
pub fn bite_import_state(handle: u64, data: [u8], mut out: [u8]) -> u32 {
    bite.host_import_state<App, Node>(handle, data, mut out)
}

@export("bite_close")
pub fn bite_close(handle: u64) -> u32 { bite.host_close<App, Node>(handle) }

@export("bite_root")
pub fn root(flag: u32) -> u32 {
    if flag == 0x4245_4e43u32 {
        let h = bite_open()
        let inp: [u8; 4] = [0u8, 0u8, 0u8, 0u8]
        let out: [u8; 4] = [0u8, 0u8, 0u8, 0u8]
        let _ = bite_init(h, mut out)
        let _ = bite_flush(h, mut out)
        let _ = bite_event(h, 0u32, 0u32, 0u32, 0u32, 0u32, inp, mut out)
        let _ = bite_resume(h, inp, mut out)
        let _ = bite_export_state(h, mut out)
        let _ = bite_import_state(h, inp, mut out)
        let _ = bite_close(h)
    }
    0x4245_4e43u32
}
```

Create `bite.toml` in the project root:

```toml
[app]
entry = "counter.root"
```

## 4. Run the dev server

```sh
bite dev
```

Open `http://127.0.0.1:8173`. Bite compiles your Blood code to `dist/dev/apps/app.wasm`, bundles colocated CSS, and watches for changes.

Edit the heading or add a button and save. Bite recompiles the module and preserves your live `count` value automatically via `bite.Schema` and `bind.Pack`.

## 5. Build for production

```sh
bite build
bite serve
```

`bite build` compiles your WASM module with size optimization and thin LTO, and writes `dist/apps/app.wasm`. Pass `--full` for full LTO on critical releases.

## Next steps

- Learn how projects scale from client-only to full-stack in [Project shapes](/docs/project-shapes).
- Explore how `Signal<T>`, `Memo<T>`, and `Collection<T>` track updates in [Reactivity & State](/docs/concepts/reactivity).
