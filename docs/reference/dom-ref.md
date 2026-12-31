# DomRef & Rect

`DomRef` binds an opaque handle to a real DOM element for post-flush commands, layout measurements, and declarative JS bridge attachments.

> **Compared to React, Solid, and Svelte:**
> - `DomRef` corresponds to [React `useRef`](https://react.dev/reference/react/useRef) / Solid `ref`, remaining serializable via `bind.Pack` so refs survive HMR.
> - `DomRef.attach` corresponds to [Svelte `use:` actions](https://svelte.dev/docs/svelte/use) and [Solid `use:` directives](https://docs.solidjs.com/reference/jsx-attributes/use).

## Type signature

```blood
@derive(Copy, Eq, bind.Pack)
pub struct DomRef { pub id: u32 }

pub fn DomRef.attach(r: DomRef, name: str, data: [u8], reply: Handler) -> Hole
pub fn DomRef.attach_post(r: DomRef, name: str, data: [u8]) -> Hole
pub fn attach(name: str, data: [u8], reply: Handler) -> Hole
pub fn attach_post(name: str, data: [u8]) -> Hole

@derive(Copy, Eq)
pub struct Rect {
    pub query_id: u32
    pub x: f32, pub y: f32, pub w: f32, pub h: f32
    pub extra0: f32, pub extra1: f32
}

@derive(Copy, Eq, bind.Pack, bite.Schema)
pub struct PopoverPos { pub x: i64, pub y: i64, pub placed_above: bool }

pub fn compute_popover_pos(
    ax: f32, ay: f32, aw: f32, ah: f32,
    pop_w: f32, pop_h: f32,
    view_w: f32, view_h: f32,
    prefer_above: bool
) -> PopoverPos
```

## Declarative bridge attachments (`DomRef.attach` and `bite.attach`)

`r.attach("my.adapter", bytes, reply_handler)` binds `r` to the element and runs the named adapter when the element mounts or its `data` changes. When the element unmounts or its hole clears, `host/bite.js` aborts the request ID and runs the adapter's cleanup automatically. Use `r.attach_post` when no reply callback is needed.

Use `bite.attach("my.adapter", bytes, reply_handler)` or `bite.attach_post` for page-wide listeners (such as MIDI, online status, or workers) that do not need a `DomRef`. They receive `el: null` and work inside an opening tag or in view content. Multiple attachments can share the same element.

## Example

```blood
// Bind a ref and ResizeObserver directly in bite.html:
<div class="Card" ${a.card_ref.observe_resize(cx.on(Msg.Resized))}>
  ...
</div>

// Measure anchor + viewport, then place a floating popover cleanly:
let pos = bite.compute_popover_pos(ar.x, ar.y, ar.w, ar.h, 240.0f32, 180.0f32, vw, vh, false)
```

## SSR behavior

`DomRef`, `DomRef.attach`, and `bite.attach` holes are automatically omitted during `bite.render_html` and `bite.render_app`.

## Related

- `Cx`, `Browser APIs (bite-web)`, `bite.portal`, `Cells`
