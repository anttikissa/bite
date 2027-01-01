# Browser APIs (bite-web)

Typed Blood wrappers in `pkg/bite/web.blood` for browser platform APIs executed by `host/bite-web.js`: localStorage, IndexedDB, ResizeObserver, IntersectionObserver, and batched Canvas 2D drawing.

> **Why a binary protocol?** Every call encodes a compact binary payload via `ctx.js` / `DomRef.attach`, so your Blood code stays pure, portable, and testable without JS glue.

For any other browser feature, such as location, [write a bridge](/docs/write-a-bridge) in your app.

## Storage & IndexedDB

```blood
pub fn storage_get(mut ctx: Cx, key: str, reply: Handler) -> u32
pub fn storage_set(mut ctx: Cx, key: str, val: str)
pub fn storage_remove(mut ctx: Cx, key: str)

pub fn idb_get(mut ctx: Cx, db: str, key: str, reply: Handler) -> u32
pub fn idb_set(mut ctx: Cx, db: str, key: str, data: [u8], reply: Handler) -> u32
pub fn idb_delete(mut ctx: Cx, db: str, key: str, reply: Handler) -> u32
pub fn idb_keys(mut ctx: Cx, db: str, reply: Handler) -> u32
```

Replies arrive as `Event.Js { req_id, kind, data }`.

## DOM observers (auto-cleaned on unmount)

```blood
pub struct ResizeInfo { pub width: f32, pub height: f32, pub dpr: f32 }
pub fn DomRef.observe_resize(r: DomRef, reply: Handler) -> Hole
pub fn decode_resize(data: [u8]) -> Option<ResizeInfo>

pub struct IntersectInfo { pub intersecting: bool, pub ratio: f32 }
pub fn DomRef.observe_intersect(r: DomRef, root_margin: str, reply: Handler) -> Hole
pub fn decode_intersect(data: [u8]) -> Option<IntersectInfo>

pub fn Cx.dom_call(mut ctx: Cx, r: DomRef, method: str, arg: str)
```

## Batched Canvas 2D (`CanvasCmds`)

Build an entire frame of draw operations in Blood and flush it across the JS boundary in one buffer:

```blood
pub struct CanvasCmds

pub fn CanvasCmds.new() -> CanvasCmds
pub fn CanvasCmds.resize(mut c: CanvasCmds, w: f32, h: f32)
pub fn CanvasCmds.clear(mut c: CanvasCmds, x: f32, y: f32, w: f32, h: f32)
pub fn CanvasCmds.fill_style(mut c: CanvasCmds, color: str)
pub fn CanvasCmds.stroke_style(mut c: CanvasCmds, color: str)
pub fn CanvasCmds.line_width(mut c: CanvasCmds, width: f32)
pub fn CanvasCmds.fill_rect(mut c: CanvasCmds, x: f32, y: f32, w: f32, h: f32)
pub fn CanvasCmds.stroke_rect(mut c: CanvasCmds, x: f32, y: f32, w: f32, h: f32)
pub fn CanvasCmds.line(mut c: CanvasCmds, x1: f32, y1: f32, x2: f32, y2: f32)
pub fn CanvasCmds.circle(mut c: CanvasCmds, cx_p: f32, cy_p: f32, radius: f32, fill: bool)
pub fn CanvasCmds.text(mut c: CanvasCmds, x: f32, y: f32, font: str, text: str)
pub fn CanvasCmds.save(mut c: CanvasCmds)
pub fn CanvasCmds.restore(mut c: CanvasCmds)
pub fn CanvasCmds.translate(mut c: CanvasCmds, x: f32, y: f32)
pub fn CanvasCmds.scale(mut c: CanvasCmds, sx: f32, sy: f32)
pub fn Cx.canvas_draw(mut ctx: Cx, r: DomRef, cmds: CanvasCmds)
```

## Example

```blood
let cmds = bite.CanvasCmds.new()
cmds.clear(0.0f32, 0.0f32, 400.0f32, 240.0f32)
cmds.fill_style("#2563eb")
cmds.circle(200.0f32, 120.0f32, 48.0f32, true)
ctx.canvas_draw(app.canvas_ref, cmds)
```

## Related

- `DomRef`, `Cx`, `Event`
