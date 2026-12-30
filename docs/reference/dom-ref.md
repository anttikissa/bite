# DomRef, Behavior & Rect

`DomRef` binds an opaque handle to a real DOM element for post-flush commands, layout measurements, and declarative JS bridge attachments. `Behavior` attaches built-in browser micro-interactions directly in `bite.html`.

> **Compared to React, Solid, and Svelte:**
> - `DomRef` corresponds to [React `useRef`](https://react.dev/reference/react/useRef) / Solid `ref`, remaining serializable via `bind.Pack` so refs survive HMR.
> - `Behavior` corresponds to [Svelte `use:` actions](https://svelte.dev/docs/svelte/use) and [Solid `use:` directives](https://docs.solidjs.com/reference/jsx-attributes/use).

## Type signature

```blood
@derive(Copy, Eq, bind.Pack)
pub struct DomRef { pub id: u32 }

pub fn DomRef.attach(r: DomRef, name: str, data: [u8], reply: Handler) -> Hole
pub fn DomRef.attach_post(r: DomRef, name: str, data: [u8]) -> Hole

@derive(Copy, Eq)
pub struct Behavior { pub kind: u16, pub arg: u64 }

pub fn ux_scroll_anchor() -> Behavior
pub fn ux_drag(id: u64) -> Behavior
pub fn ux_flip(ms: u64) -> Behavior
pub fn ux_editor_caret() -> Behavior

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

## Built-in behaviors

- `ux_scroll_anchor()` — keeps a chat or log scroll container pinned to the bottom while at bottom, and never moves scroll once the user scrolls up.
- `ux_drag(id)` — marks an element draggable with item key `id`.
- `ux_flip(ms)` — applies a smooth FLIP transform animation (`ms` duration) when the element moves.
- `ux_editor_caret()` — enables synchronized caret tracking for editors.

## Declarative bridge attachments (`DomRef.attach`)

`r.attach("my.adapter", bytes, reply_handler)` binds `r` to the element and runs the named adapter when the element mounts or its `data` changes. When the element unmounts or its hole clears, `host/bite.js` aborts the request ID and runs the adapter's cleanup automatically. Use `r.attach_post` when no reply callback is needed.

## Example

```blood
// Bind a ref, FLIP animation, and ResizeObserver directly in bite.html:
<div class="Card" ${a.card_ref.observe_resize(cx.on(Msg.Resized))} ${bite.ux_flip(180u64)}>
  ...
</div>

// Measure anchor + viewport, then place a floating popover cleanly:
let pos = bite.compute_popover_pos(ar.x, ar.y, ar.w, ar.h, 240.0f32, 180.0f32, vw, vh, false)
```

## SSR behavior

`DomRef`, `DomRef.attach`, and `Behavior` holes are automatically omitted during `bite.render_html` and `bite.render_app`.

## Related

- `Cx`, `Browser APIs (bite-web)`, `bite.portal`, `Cells`
