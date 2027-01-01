# Program, components & event handlers

`bite.Program` says where an app starts. `@derive(bite.Component)` marks a function that draws, and `@derive(bite.EventHandler)` marks a function that handles an event.

> **Compared to Solid 2 and React:**
> - A component is a function, as in both. Like [SolidJS 2.0](https://docs.solidjs.com), Bite tracks which component read which data, so only those components run again.
> - Event handlers are named functions with arguments instead of closures.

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
- `mut ctx: bite.Cx` and `ev: bite.Event` are recognized by type and can be left out. Only event handlers can take an `Event`.
- All other parameters are arguments, and their types need `bind.Pack`. `f.with(..)` takes them in the same order.
- Keep components free of side effects. Change state in event handlers.

Pass `view_row.with(id)` to `bite.child`, `bite.for_each` or `bite.portal`. Pass `remove.with(id)` to `ctx.on`.

## Example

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
fn boot(mut app: App, mut ctx: bite.Cx) { app.count.set(mut ctx, 10i64) }

@derive(bite.EventHandler)
fn add(mut app: App, mut ctx: bite.Cx, n: i64) { app.count.set(mut ctx, app.count.untrack() + n) }

@derive(bite.Component)
fn view(app: App, mut ctx: bite.Cx) -> bite.View {
    bite.html"<button type='button' on:click=${ctx.on(add.with(1i64))}>${app.count.get(mut ctx)}</button>"
}
```

## Builds

Bite connects the marked functions to your app each time `bite dev` or `bite build` runs. You never list them. After you add, rename or remove a marked function, run `bite build` once before a plain `blood check` or `blood test`, or keep `bite dev` running.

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
