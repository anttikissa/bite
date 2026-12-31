# Cx, Handler & Event

`Cx` is the context passed into `Ui.view` and `Ui.on`. Inside `view`, it tracks reactive reads and builds event `Handler` values. Inside `on`, it queues DOM, network, timer, navigation, and JS bridge commands.

> **Compared to Solid 2, React, and Elm:**
> - Inside `view`, `Cx` carries the reactive tracking scope (like Solid's implicit current observer, made explicit in Blood).
> - Inside `on`, `Cx` queues side effects (like Elm `Cmd`), and commands such as `cx.focus`, `cx.set_selection`, and `cx.set_scroll` run automatically **after** Bite finishes updating the DOM.

## Type signature

```blood
pub struct Handler { pub owner: u32, pub gen: u32, pub msg: Vec<u8> }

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
- `cx.use_head(view)` / `cx.use_head_tags(tags)` — registers `<title>`, `<meta>`, `<link>`, `<style>`, or `<script>` tags for the current render (`Ui.view`). Updates reactively and restores previous tags on unmount or HMR. See [Head & use_head](/docs/reference/head).

### Events & modifiers
- `cx.on(msg)` — creates an owner-stamped `Handler` for `on:*=${...}` or async callbacks.
- `cx.prevent_default()` / `cx.stop_propagation()` — controls browser event propagation.
- Keyboard modifier bitflags on `Event.Key.mods`: `MOD_CTRL`, `MOD_META`, `MOD_SHIFT`, `MOD_ALT`, `MOD_EDITING`.

### Post-flush DOM commands
- `cx.focus(r)` / `cx.focus_no_scroll(r)` — focuses the element bound to `DomRef`.
- `cx.set_selection(r, start_u16, end_u16)` — sets input/textarea selection in UTF-16 units.
- `cx.splice_value(r, at_u16, del_u16, ins)` — splices input/textarea text without breaking browser undo.
- `cx.set_scroll(r, top_px, left_px)` — sets scroll offsets directly (no `scrollIntoView`).
- `cx.query_rect(id, r)` / `cx.query_caret_rect(id, r)` / `cx.query_viewport(id)` / `cx.query_target_rect(id)` — schedules a layout measurement delivered back as `Event.Measure { rects }`.

### Network, timers & JS bridge
- `cx.fetch(method, url, body, on_res)` — HTTP request (`0=GET`, `1=POST`, `2=PUT`, `3=DELETE`); returns `req_id`.
- `cx.fetch_get(url, on_res)` / `cx.fetch_post(url, body, on_res)` — GET / POST shortcuts.
- `cx.stream_get(url, on_res)` — incremental streaming HTTP GET.
- `cx.sse(url, on_res)` — opens a Server-Sent Events (`EventSource`) stream.
- `cx.timer(ms, on_fire)` — schedules a one-shot timer; returns `req_id`.
- `cx.abort(req_id)` — cancels an active fetch, stream, SSE, timer, or JS request.
- `cx.js(name, data, reply)` / `cx.js_at(r, name, data, reply)` / `cx.post_js(r, name, data)` — calls a function in the file that `js` in `bite.toml` names. See [Write a bridge](/docs/write-a-bridge).

## Example

```blood
.KeyDown => {
    if ev is .Key { key, mods, composing } {
        if !composing && key == "Enter" && (mods & bite.MOD_META != 0u8) {
            cx.prevent_default()
            submit_message(mut a, mut cx)
        }
    }
}
```

## Related

- `Ui<N>`, `Head`, `Url`, `DomRef`, `Query<K, T>`, `LineFramer`
