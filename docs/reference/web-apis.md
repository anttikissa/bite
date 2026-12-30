# Browser APIs (bite-web)

Typed Blood wrappers in `pkg/bite/web.blood` for browser platform APIs executed by `host/bite-web.js`: localStorage, IndexedDB, Geolocation, ResizeObserver, IntersectionObserver, Feed scroll watch, batched Canvas 2D drawing, and Web Audio worklets.

> **Why a binary protocol?** Bite WASM modules have zero WASM imports. Every call encodes a compact binary payload via `cx.js` / `DomRef.attach`, so your Blood code stays pure, portable, and testable without JS glue.

## Storage & IndexedDB

```blood
pub fn storage_get(mut cx: Cx, key: str, reply: Handler) -> u32
pub fn storage_set(mut cx: Cx, key: str, val: str)
pub fn storage_remove(mut cx: Cx, key: str)

pub fn idb_get(mut cx: Cx, db: str, key: str, reply: Handler) -> u32
pub fn idb_set(mut cx: Cx, db: str, key: str, data: [u8], reply: Handler) -> u32
pub fn idb_delete(mut cx: Cx, db: str, key: str, reply: Handler) -> u32
pub fn idb_keys(mut cx: Cx, db: str, reply: Handler) -> u32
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

pub struct FeedWatchInfo { ... }
pub fn DomRef.observe_feed(r: DomRef, reply: Handler) -> Hole
pub fn decode_feed_watch(data: [u8]) -> Option<FeedWatchInfo>

pub fn Cx.dom_call(mut cx: Cx, r: DomRef, method: str, arg: str)
```

## Geolocation

```blood
pub struct GeoPos { pub lat: f64, pub lng: f64, pub accuracy_m: f32, pub heading: f32, pub speed: f32 }

pub fn geo_current(mut cx: Cx, high_accuracy: bool, reply: Handler) -> u32
pub fn geo_watch(mut cx: Cx, high_accuracy: bool, reply: Handler) -> u32
pub fn decode_geo_pos(data: [u8]) -> Option<GeoPos>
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
pub fn CanvasCmds.polyline(mut c: CanvasCmds, points: [f32])
pub fn CanvasCmds.translate(mut c: CanvasCmds, x: f32, y: f32)
pub fn CanvasCmds.scale(mut c: CanvasCmds, sx: f32, sy: f32)
pub fn Cx.canvas_draw(mut cx: Cx, r: DomRef, cmds: CanvasCmds)
```

## Web Audio worklets

```blood
pub fn audio_start(mut cx: Cx, worklet_url: str, processor_name: str, wasm_url: str, reply: Handler) -> u32
pub fn audio_param(mut cx: Cx, session_req_id: u32, param_name: str, value: f32)
pub fn DomRef.attach_audio(r: DomRef, worklet_url: str, processor_name: str, wasm_url: str, reply: Handler) -> Hole
pub fn audio_wave(mut cx: Cx, session_req_id: u32, samples: u32, reply: Handler) -> u32
pub fn decode_wave(data: [u8]) -> Vec<f32>
```

## Instrument input

```blood
pub fn DomRef.observe_drag(r: DomRef, reply: Handler) -> Hole
pub fn decode_drag(data: [u8]) -> Option<DragInfo>
pub fn DomRef.observe_keys(r: DomRef, codes: str, reply: Handler) -> Hole
pub fn DomRef.attach_midi(r: DomRef, reply: Handler) -> Hole
pub fn midi_open(mut cx: Cx, prompt: bool, reply: Handler) -> u32
pub fn decode_midi(data: [u8]) -> Option<MidiInput>
```

## Example

```blood
let cmds = bite.CanvasCmds.new()
cmds.clear(0.0f32, 0.0f32, 400.0f32, 240.0f32)
cmds.fill_style("#2563eb")
cmds.circle(200.0f32, 120.0f32, 48.0f32, true)
cx.canvas_draw(a.canvas_ref, cmds)
```

## Related

- `DomRef`, `Cx`, `Event`
