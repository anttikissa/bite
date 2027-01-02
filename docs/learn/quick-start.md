# Quick start

This guide installs the Bite CLI, creates a working Blood WebAssembly app in Blood HTML (`.blh`), and starts live hot reload. You need the [Blood compiler](https://blood-lang.org) (0.0.30), Clang 18 or newer (16+ on x86_64), and `wasm-ld`. You do not need Node.js, Bun, npm, or Vite.

## 1. Install the Bite CLI

Run the installer. It needs `git`. If Blood or Clang is missing, it offers to install them first:

```sh
curl https://bite.kissa.dev/install.sh | sh
```

The script downloads the latest release and builds `~/.blood/bin/bite`. It also copies the small browser host files (`bite.js` and `bite.min.js`) to `~/.blood/share/bite/`.

To update an existing installation later, run `bite update` (or `bite update --check` to check for a newer release first).

## 2. Create a new project

Create a starter app with `bite new` and start the dev server:

```sh
bite new counter
cd counter
bite dev
```

You can also create an app inside a fresh directory you already made (`mkdir counter && cd counter && bite new`), or choose another starter with `--template bare` or `--template fullstack`.

`bite new` writes a plain [Blood package](https://blood-lang.org) (`package.blood`, `bite.toml`, `AGENTS.md`, and `.blh` starter files under `client/`). If you prefer wiring an existing Blood package by hand:

```sh
blood new counter
cd counter
rm main.blood
blood pkg add github:anttikissa/bite@v0.0.30.8 --path pkg/bite
```

Set `package.blood` to expose Bite's WASM exports via `ffi`:

```blood
Package {
    name: "counter"
    src: "."
    entry: "counter.root"
    deps: [Dep { name: "bite", source: .Git { url: "https://github.com/anttikissa/bite.git", tag: "v0.0.30.8", path: "pkg/bite" }, caps: [] }]
    caps: []
    test_caps: []
    ffi: Ffi { symbols: ["bite_*"] }
}
```

> **Why `caps: []`?** Browser code cannot use files, the network, or other system features directly, so the app needs no permissions. Your app asks for browser actions through `Cx`.

## 3. Write your first component in `.blh`

Create `client/main.blh` (you can place files in any folder you choose; `bite.toml` points Bite at your Blood entry):

```html
namespace counter

pub fn App.parts() -> bite.Program<App> {
    bite.Program {
        init: App.new
        view: view.with()
    }
}

@derive(bind.Pack, bite.Schema)
pub struct App {
    pub count: bite.Signal<u64>
}

pub fn App.new() -> App {
    let ids = bite.Ids.new()
    App { count: ids.signal(0) }
}

@derive(bite.EventHandler)
fn add(mut app: App, n: u64) {
    app.count.set(app.count.get() + n)
}

@derive(bite.EventHandler)
fn reset(mut app: App) {
    app.count.set(0)
}

@derive(bite.Component)
fn view(app: App) -> bite.View {
    let count = app.count.get()

    <main class="Apples">
      <h1>
        <match count>
          <case 0>No apples</case>
          <case 1>One apple</case>
          <case n if (n > 99)>99+ apples</case>
          <case n>{n} apples</case>
        </match>
      </h1>
      <div class="actions">
        <button type="button" on:click={add.with(1)}>Add one</button>
        <button type="button" on:click={add.with(50)}>Add 50</button>
        <if (count > 0)>
          <button type="button" on:click={reset}>Eat them all</button>
        </if>
      </div>
    </main>
}
```

- `App.parts()` names the initial state and the outermost component.
- Create one `bite.Ids` in `App.new()` and use it for all signals so each gets a unique ID.
- `app.count.get()` reads the count. Bite updates the view when the count changes. The handler runs only on a click.
- `@derive(bite.Component)` marks a component owner function.
- `@derive(bite.EventHandler)` marks an event handler function (`add.with(1)` passes typed arguments).
- `.blh` compiles real HTML tags, `<match>`, and `<if>` into precomputed static templates with 1-to-1 line numbers.

`bite dev`, `bite check`, and `bite build` compile `.blh` files and connect marked functions automatically. Run `bite check` to typecheck your app and `.blh` templates without building binaries. After you add, rename, or remove a `.blh` file or marked function, run `bite check` (or keep `bite dev` running) before a plain `blood test`.

Create `bite.toml` in the project root:

```toml
[app]
entry = "counter.root"
```

## 4. Run the dev server

```sh
bite dev
```

Open `http://127.0.0.1:8173`. Bite compiles your `.blh` and Blood code to `dist/dev/apps/app.wasm`, bundles colocated CSS, and watches for changes.

Edit the heading or add a button and save. Bite recompiles the module and preserves your live `count` value automatically via `bite.Schema` and `bind.Pack`.

## 5. Build for production

```sh
bite build
bite serve
```

`bite build` compiles your WASM module with size optimization and thin LTO, and writes `dist/apps/app.wasm`. Pass `--full` for full LTO on critical releases.

## Next steps

- Learn how projects scale from client-only to full-stack in [Project shapes](/docs/project-shapes).
- Read [How Bite Works Under the Hood](/docs/concepts/how-bite-works) to see how component-owner reactivity and static templates fit together.
- Explore `Signal<T>`, `Memo<T>`, `Projection`, and `Collection<T>` in [Reactivity & State](/docs/concepts/reactivity).
