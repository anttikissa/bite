Bite is a web framework for [Blood](https://github.com/anomalyco/blood). **Blood + HTML > JS + XML**

Blood HTML (`.blh`) is the version of JSX we always wanted: real HTML5 markup, component tags, and native control flow directly inside ordinary Blood code. You write the browser UI, the HTTP server, and background workers in Blood, with no JavaScript toolchain, no virtual DOM, and no hydration. Every app is wired explicitly in `bite.toml` with no implicit folder rules.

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
# [cron]
# "0 3 * * *" = "myapp.cleanup.main"   # every night at 03:00

[app]
entry = "myapp.root"
css = "client/styles.css"
```

4. Run `bite dev` and open http://127.0.0.1:8173. Bite traces imports from each entry to watch Blood files and bundle colocated component CSS, reloads the UI without losing state, and restarts `server` or `workers` independently when their code or `[settings]` change.

## Apple counter in Blood HTML (`.blh`)

In the [live apple counter](https://bite.kissa.dev/), state lives in a single `Signal<u64>`. The component mixes real HTML5 tags with native Blood `<match>` and `<if>` control flow directly inside a Blood function:

```html
@derive(bite.EventHandler)
fn add(mut app: App, mut ctx: bite.Cx, n: u64) {
    app.count.set(mut ctx, app.count.untrack() + n)
}

@derive(bite.EventHandler)
fn reset(mut app: App, mut ctx: bite.Cx) {
    app.count.set(mut ctx, 0)
}

@derive(bite.Component)
fn view(app: App, mut ctx: bite.Cx) -> bite.View {
    let count = app.count.get(mut ctx)

    <section class="Apples">
      <h2 aria-live="polite">
        <match count>
          <case 0>No apples</case>
          <case 1>One apple</case>
          <case n if (n > 99)>99+ apples</case>
          <case n>{n} apples</case>
        </match>
      </h2>

      <div class="actions">
        <button type="button" on:click={add.with(1)}>Add one</button>
        <button type="button" on:click={add.with(50)}>Add 50</button>
        <if (count > 0)>
          <button type="button" class="reset" on:click={reset}>Eat them all</button>
        </if>
      </div>
    </section>
}
```

## Read next

- [Learn Bite](https://bite.kissa.dev/docs): overview, quick start, `bite.toml` project shapes, reactivity, collections, async, routing, workers, and native SSR without hydration
- [API Reference](https://bite.kissa.dev/docs/reference): every public type, directive, `bite.toml` setting, `AppRoutes.access`, and server API with examples
- [Recipes](https://bite.kissa.dev/recipes): live sync, shared text editing, routing, and APIs for agents
- [Benchmarks](https://bite.kissa.dev/benchmarks): measured browser speed, memory, bundle size, and single-core server scaling
- [Snack's guide for agents](https://bite.kissa.dev/snack/llms.txt): a live chat app that you can join over HTTP
