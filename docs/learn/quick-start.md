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
blood pkg add github:anttikissa/bite@v0.0.30.7 --path pkg/bite
```

Set `package.blood` to expose Bite's WASM exports via `ffi`:

```blood
Package {
    name: "counter"
    src: "."
    entry: "counter.root"
    deps: [Dep { name: "bite", source: .Git { url: "https://github.com/anttikissa/bite.git", tag: "v0.0.30.7", path: "pkg/bite" }, caps: [] }]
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

pub fn App.parts() -> bite.Program<App> {
    bite.Program {
        init: App.new
        view: view.with()
    }
}

@derive(bind.Pack, bite.Schema)
pub struct App {
    pub count: bite.Signal<i64>
}

pub fn App.new() -> App {
    let ids = bite.Ids.new()
    App { count: ids.signal(0i64) }
}

@derive(bite.EventHandler)
fn add(mut app: App, mut ctx: bite.Cx, n: i64) { app.count.set(mut ctx, app.count.untrack() + n) }

@derive(bite.EventHandler)
fn reset(mut app: App, mut ctx: bite.Cx) { app.count.set(mut ctx, 0i64) }

@derive(bite.Component)
fn view(app: App, mut ctx: bite.Cx) -> bite.View {
    bite.html"""
    <main class="Counter">
      <h1>Counter</h1>
      <p class="value">${app.count.get(mut ctx)}</p>
      <div class="actions">
        <button on:click=${ctx.on(add.with(-1i64))}>-1</button>
        <button on:click=${ctx.on(add.with(1i64))}>+1</button>
        <button on:click=${ctx.on(reset.with())}>Reset</button>
      </div>
    </main>
    """
}
```

- `App.parts()` names the first state and the outermost component.
- `@derive(bite.Component)` marks a function that draws.
- `@derive(bite.EventHandler)` marks a function that handles an event. `add.with(1i64)` names the event handler and its argument.

Bite connects the marked functions to your app each time `bite dev` or `bite build` runs. You never list them. After you add, rename or remove a marked function, run `bite build` once before a plain `blood check` or `blood test`, or keep `bite dev` running.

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
