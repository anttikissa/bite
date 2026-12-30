# Ui<N> & Host

`Ui<N>` is the core trait every Bite application implements. `Host<S, N>` connects a `Ui<N>` app to the browser WASM ABI (`host/bite.js`) and handles initial mount, event dispatch, navigation, and state-preserving hot reload (HMR).

> **Compared to Solid 2, React, and Elm:**
> - Like [Elm's Model-View-Update](https://guide.elm-lang.org/architecture/), Bite separates pure rendering (`view`) from state mutation (`on`).
> - Unlike Elm's full-tree virtual DOM diff, Bite tracks fine-grained dependencies per `Node` variant like [SolidJS 2.0](https://docs.solidjs.com), so only dirty `Node` owners re-run `view`.

## Type signature

```blood
pub trait Ui<N> {
    fn view(a: Self, node: N, mut cx: Cx) -> View
    fn on(mut a: Self, node: N, msg: [u8], ev: Event, mut cx: Cx)
}

pub struct Host<S, N>

pub fn Host.new<S: Ui<N> + bind.Pack, N: bind.Pack + std.Clone>(
    move app: S,
    move root_node: N,
    schema_hash: u64
) -> Host<S, N>

pub fn Host.new_boot<S: Ui<N> + bind.Pack, N: bind.Pack + std.Clone>(
    move app: S,
    move root_node: N,
    move boot_msg: Vec<u8>,
    schema_hash: u64
) -> Host<S, N>

pub fn Host.new_routed<S: Ui<N> + bind.Pack, N: bind.Pack + std.Clone>(
    move app: S,
    move root_node: N,
    move boot_msg: Vec<u8>,
    move nav_msg: Vec<u8>,
    schema_hash: u64
) -> Host<S, N>
```

## Parameters

- `view(a, node, mut cx)` — renders one mounted component (`node`) into a `View`. Keep `view` free of side effects; read reactive state via `cx` and attach handlers via `cx.on(...)`.
- `on(mut a, node, msg, ev, mut cx)` — receives packed message bytes (`bite.unpack<Msg>(msg)`) and the browser `Event` payload when a user event, timer, network reply, or navigation fires.
- `Host.new` — creates a host without boot or route messages.
- `Host.new_boot` — dispatches `boot_msg` to the root owner right after initial mount (and after HMR restore) so you can start initial fetches or SSE streams.
- `Host.new_routed` — also dispatches `nav_msg` whenever the browser URL changes via History API navigation.

## Example

```blood
@derive(Copy, Eq, bind.Pack, bite.Schema)
pub enum Node { Root, Row { id: u64 } }

@derive(Copy, Eq, bind.Pack, bite.Schema)
pub enum Msg { Boot, Nav, Add }

impl bite.Ui<Node> for MyApp {
    fn view(a: Self, node: Node, mut cx: bite.Cx) -> bite.View {
        match node {
            .Root => view_root(a, mut cx)
            .Row { id } => view_row(a, id, mut cx)
        }
    }

    fn on(mut a: Self, _node: Node, msg: [u8], ev: bite.Event, mut cx: bite.Cx) {
        match bite.unpack<Msg>(msg) {
            .Some(.Boot) => start_initial_load(mut a, mut cx)
            .Some(.Nav) => on_route_change(mut a, ev, mut cx)
            .Some(.Add) => add_item(mut a, mut cx)
            .None => {}
        }
    }
}
```

## Testing & SSR

- Use `Runtime.new()`, `Runtime.mount_root`, and `Runtime.dispatch_handler` to unit-test your entire `Ui<N>` app natively in Blood without a browser.
- Use `bite.render_app` to render an initialized `Ui<N>` app directly to HTML on the server.

## Related

- `bite.html`, `Cx`, `Event`, `bite.render_app`, `bite.Schema`
