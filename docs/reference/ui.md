# Program, components & event handlers

`bite.Program` says where an app starts. `@derive(bite.Component)` marks a function that draws, and `@derive(bite.EventHandler)` marks a function that handles an event.

> **Compared to Vue 3, MobX, Solid 2, and React:**
> - A component is a plain Blood function. Like [Vue 3](https://vuejs.org/guide/extras/reactivity-in-depth.html), [MobX](https://mobx.js.org/understanding-reactivity.html), and [Preact Signals](https://preactjs.com/guide/v10/signals/), Bite tracks which component owner read which handles and reruns only those owners when state changes, patching flat template holes with no virtual DOM. See [How Bite Works Under the Hood](/docs/concepts/how-bite-works).
> - Event handlers are named functions with typed arguments instead of closures.

## Type signature

```blood
pub struct Program<S> {
    pub init: fn() -> S
    pub view: ComponentCall<NoArgs>
    pub boot: Option<EventHandlerCall<NoArgs>> = .None
    pub url_changed: Option<EventHandlerCall<NoArgs>> = .None
}
```

## Fields of `Program`

- `init` — the function that makes the first state, such as `App.new`.
- `view` — the outermost component.
- `boot` — an event handler that runs once when the app opens, and again after a hot reload. Use it to load data or open a stream.
- `url_changed` — an event handler that runs when the app opens and each time its URL changes: links inside the app, Back and Forward, `ctx.navigate()`, and `ctx.replace_url()`. Set it when the app handles its own links. See [Url, Params & Routing](/docs/reference/router).

## Marked functions

- The first parameter is the app: `app: App` in a component, `mut app: App` in an event handler.
- In `.blh`, Bite supplies the context for `app.count.get()`, `app.count.set(n)`, and `on:click={add}`. Declare `mut ctx: bite.Cx` for calls that use it directly, such as `ctx.focus(r)` or `app.items.ids(mut ctx)`.
- Add `ev: bite.Event` only to handlers that need the event data. Bite recognizes `Cx` and `Event` by type.
- All other parameters are typed props (and their types need `bind.Pack`, except an optional `children: bite.View` parameter). `@derive(bite.Component)` generates `{Name}.with(..)`, `{Name}Props`, and `{Name}.tag(..)` so PascalCase components work directly as tags in `.blh` (`<TodoRow {id} />`, `<Dialog title="Hi">...</Dialog>`).
- Keep components free of side effects. Change state in event handlers.

Mount components with `<Row {id} />` in `.blh` (or `bite.child(Row.with(id))`, `bite.for_each`, or `bite.portal` in `.blood`). In `.blh`, write `on:click={reset}` or `on:click={remove.with(id)}`. In `bite.html`, pass `remove.with(id)` to `ctx.on`.

## Example in `.blh`

```blood
namespace counter

pub fn App.parts() -> bite.Program<App> {
    bite.Program {
        init: App.new
        view: view.with()
        boot: .Some(boot.with())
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
fn boot(mut app: App) { app.count.set(10i64) }

@derive(bite.EventHandler)
fn add(mut app: App, n: i64) { app.count.set(app.count.get() + n) }

@derive(bite.Component)
fn view(app: App) -> bite.View {
    <button type="button" on:click={add.with(1i64)}>{app.count.get()}</button>
}
```

## Builds

Bite connects the marked functions to your app each time `bite dev`, `bite check`, or `bite build` runs. You never list them. Run `bite check` to typecheck without building binaries, or run it before a plain `blood test` after you add, rename, or remove a marked function.

The build writes one file per app to `dist/dispatch`. Keep `dist` out of Git. Blood refuses to build an app if this file misses a marked function.

Bite finds the functions in your source files. If one is missing because of how the mark is written, the build stops with an error that names the function.

## Limits

- An app can run only its own marked functions. If it uses a component or an event handler of another app, it stops in the browser with an error. To share code between apps, write it as plain functions without marks.
- A package can contain several apps if each has its own namespace. Put the namespaces side by side, such as `shop.cart` and `shop.admin`. One cannot be inside another, and none can have the same name as the package or its folder.
- A `Handler` cannot be saved in the app's state. Save the data, and create the handler in the component.
- Marked functions take no type parameters.

## Testing & SSR

- `bite.render_app<App>(App.new(), "/")` renders the app to HTML, in a test or on a server.
- `Runtime.new()`, `Runtime.mount_root` and `Runtime.dispatch_handler` run an app and its event handlers in a test without a browser.

## Related

- `bite.html`, `Cx`, `Event`, `bite.child`, `bite.for_each`, `bite.render_app`, `bite.Schema`
