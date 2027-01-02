# Cx, Handler & Event

Declare `mut ctx: bite.Cx` when you call a method such as `ctx.url()`, `ctx.focus(r)`, or `app.items.ids(mut ctx)`. In `.blh` components and event handlers, Bite supplies the context for signal fields and `on:` attributes automatically.

> **Compared to Solid 2, React, and Elm:**
> - In a component, `Cx` records which values the component reads. For example, `app.count.get()` makes the component update when the count changes.
> - In an event handler, `Cx` queues side effects (like Elm `Cmd`), and commands such as `ctx.focus`, `ctx.set_selection`, and `ctx.set_scroll` run automatically **after** Bite finishes updating the DOM.

## Type signature

```blood
pub struct Handler

pub fn pack<M: bind.Pack>(m: M) -> Vec<u8>
pub fn unpack<T: bind.Pack>(b: [u8]) -> Option<T>
pub fn bytes_to_str(b: [u8]) -> str

pub enum NetKind { Data, Done, Error }
pub enum JsKind { Data, Done, Error }

pub enum Event {
    None
    Input { text: str, sel_start_u16: u32, sel_end_u16: u32, composing: bool, input_type: str }
    CompositionEnd { text: str, sel_start_u16: u32, sel_end_u16: u32 }
    Change { text: str, checked: bool }
    Key { key: str, mods: u8, composing: bool }
    Pointer { x: f32, y: f32, buttons: u8, pid: u32 }
    Measure { rects: Vec<Rect> }
    Scroll { top: f32, height: f32, client_height: f32, left: f32 }
    Net { req_id: u32, kind: NetKind, status: u16, data: Vec<u8> }
    Js { req_id: u32, kind: JsKind, data: Vec<u8> }
    Timer { req_id: u32 }
    Navigate { url: Url }
}
```

## Key `Cx` methods

### Document head
- `ctx.use_head(view)` / `ctx.use_head_tags(tags)` — registers `<title>`, `<meta>`, `<link>`, `<style>`, or `<script>` tags for the component that calls it. Updates reactively and restores previous tags on unmount or HMR. See [Head & use_head](/docs/reference/head).

### Events & modifiers
- `ctx.on(save.with(id))` — makes a `Handler` from an event handler, for `on:*=${...}`, network replies, timers and measurements. It accepts only marked event handlers. In `.blh`, `on:click={save.with(id)}` uses the component's context. In a plain helper, declare that context as a parameter. You cannot save a `Handler` in the app's state.
- `ctx.prevent_default()` / `ctx.stop_propagation()` — controls browser event propagation.
- Keyboard modifier bitflags on `Event.Key.mods`: `MOD_CTRL`, `MOD_META`, `MOD_SHIFT`, `MOD_ALT`, `MOD_EDITING`.

### Post-flush DOM commands
- `ctx.focus(r)` / `ctx.focus_no_scroll(r)` — focuses the element bound to `DomRef`.
- `ctx.set_selection(r, start_u16, end_u16)` — sets input/textarea selection in UTF-16 units.
- `ctx.splice_value(r, at_u16, del_u16, ins)` — splices input/textarea text without breaking browser undo.
- `ctx.set_scroll(r, top_px, left_px)` — sets scroll offsets directly (no `scrollIntoView`).
- `ctx.query_rect(id, r, reply)` / `ctx.query_caret_rect(id, r, reply)` / `ctx.query_viewport(id, reply)` / `ctx.query_target_rect(id, reply)` — measures the layout and runs `reply` with `Event.Measure { rects }`. `reply` is a handler such as `ctx.on(placed.with())`.

### Network, timers & JS bridge
- `ctx.fetch(method, url, body, on_res)` — HTTP request (`0=GET`, `1=POST`, `2=PUT`, `3=DELETE`); returns `req_id`.
- `ctx.fetch_get(url, on_res)` / `ctx.fetch_post(url, body, on_res)` — GET / POST shortcuts.
- `ctx.stream_get(url, on_res)` — incremental streaming HTTP GET.
- `ctx.sse(url, on_res)` — opens a Server-Sent Events (`EventSource`) stream.
- `ctx.timer(ms, on_fire)` — schedules a one-shot timer; returns `req_id`.
- `ctx.abort(req_id)` — cancels an active fetch, stream, SSE, timer, or JS request.
- `ctx.js(name, data, reply)` / `ctx.js_at(r, name, data, reply)` / `ctx.post_js(r, name, data)` — calls a function in the file that `js` in `bite.toml` names. See [Write a bridge](/docs/write-a-bridge).

## Example

```blood
@derive(bite.EventHandler)
fn key_down(mut app: App, mut ctx: bite.Cx, ev: bite.Event) {
    let .Key { key, mods, composing } = ev else { return }
    if composing || key != "Enter" || mods & bite.MOD_META == 0u8 { return }
    ctx.prevent_default()
    submit_message(mut app, mut ctx)
}
```

## Related

- `Program<S>`, `Head`, `Url`, `DomRef`, `Query<K, T>`, `LineFramer`
