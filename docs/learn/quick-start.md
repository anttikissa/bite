# Quick start

This guide installs the Bite CLI, creates a working Blood WebAssembly app in Blood HTML (`.blh`), and starts live hot reload. You need the [Blood compiler](https://blood-lang.org) (0.0.30), Clang 18 or newer (16+ on x86_64), and `wasm-ld`. You do not need Node.js, Bun, npm, or Vite.

## 1. Install the Bite CLI

Run the installer. It needs `git`. If Blood or Clang is missing, it offers to install them first:

```sh
curl https://bite.kissa.dev/install.sh | sh
```

The script downloads the latest release and builds `~/.blood/bin/bite`. Open a new terminal so your shell can find `bite`.

To update an existing installation later, run `bite update` (or `bite update --check` to check for a newer release first).

## 2. Create a new project

Create a starter app with `bite new` and start the dev server:

```sh
bite new counter
cd counter
bite dev
```

Open `http://127.0.0.1:8173`. Click **+1** a few times. Leave `bite dev` running.

## 3. Change the counter

Open `client/components/Counter.blh`. The counter shows the current value of `app.count`:

```html
<span class="value">{app.count.get()}</span>
```

The **+1** button calls `add` with the number to add:

```html
<button type="button" class="primary" on:click={add.with(1i64)}>+1</button>
```

```blood
@derive(bite.EventHandler)
fn add(mut app: App, n: i64) { app.count.set(app.count.get() + n) }
```

`get()` reads the count. `set()` changes it. Bite runs `Counter` again when the count changes because `Counter` read it. The handler runs only when you click.

Replace the **+1** button with this one and save:

```html
<button type="button" class="primary" on:click={add.with(5i64)}>+5</button>
```

The label changes and the count stays the same. Click **+5** to increase the count by five. Click **Reset** to return to zero.

## 4. Find the state

Open `client/main.blh`. The app stores the count in a `Signal<i64>`:

```blood
@derive(bind.Pack, bite.Schema)
pub struct App {
    pub count: bite.Signal<i64>
}

pub fn App.new() -> App {
    let ids = bite.Ids.new()
    App { count: ids.signal(0i64) }
}
```

Create one `bite.Ids` in `App.new()`. Use it for every signal in this app so each has a unique ID. `ids.signal(0i64)` starts the count at zero.

`App.parts()` tells Bite to create the state with `App.new` and draw the page with `view`. The page includes `<Counter />`. Bite passes the same `app` to the component and its event handlers.

`bind.Pack` lets Bite save the state on hot reload. `bite.Schema` lets it check whether the new code can use that state. Changing a button keeps the count. Changing the fields of `App` can reset it.

## 5. Build for production

Stop `bite dev` with Ctrl+C. Check the code, run the starter's test, then build and serve the app:

```sh
bite check
blood test
bite build
bite serve
```

`bite check` checks your Blood code and `.blh` templates without building binaries. Run it before `blood test` after adding, removing, or renaming a component, an event handler, or a `.blh` file.

`bite build` writes `dist/apps/app.wasm`. Pass `--full` for full link-time optimization.

## Other ways to start

- In an empty directory, run `bite new` without a project name.
- For an empty shell, use `bite new myapp --template bare`. For an app with a server and database, use `bite new myapp --template fullstack`.
- For an existing Blood package, use the same Bite version as your CLI (`bite --version`). Copy the `bite` dependency and `ffi` settings from a fresh starter's `package.blood`. Set `[app]` in `bite.toml` to point to your entry, for example `entry = "counter.root"`. You can put components in any directory.

## Next steps

- [Reactivity & State](/docs/concepts/reactivity) explains why the counter updates when you click.
- [Components & Blood HTML](/docs/concepts/components) shows how the same pattern works in a form.
- [Project shapes](/docs/project-shapes) shows how to add a server or workers to a browser app.
