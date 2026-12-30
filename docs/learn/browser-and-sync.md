# Browser APIs, Editing & Sync

Because Bite WASM modules have **zero WASM imports**, your Blood code never touches JS globals directly. Instead, `Cx` and `DomRef` queue typed binary commands executed by `host/bite.js` and `host/bite-web.js`.

> **Compared to React, Solid, and Svelte:**
> - `DomRef` corresponds to React `useRef` or Solid `ref`, except commands like `cx.focus(r)`, `cx.set_scroll(r, ...)`, and `cx.query_rect(...)` run automatically **after** Bite finishes updating the DOM.
> - `Behavior` (`ux_scroll_anchor`, `ux_drag`, `ux_flip`, `ux_editor_caret`) works like [Svelte actions (`use:`)](https://svelte.dev/docs/svelte/use) or [Solid directives (`use:`)](https://docs.solidjs.com/reference/jsx-attributes/use) — small declarative browser behaviors attached directly in `bite.html`.

## Element references (`DomRef`) and commands

Allocate a `DomRef` from `Cells` and place `${a.input_ref}` inside an opening tag:

```blood
<input type="text" ${a.input_ref} prop:value=${draft} on:input=${cx.on(Msg.Draft)}>
```

In `on()`, queue imperative commands that execute after the DOM flush:

- `cx.focus(r)` / `cx.focus_no_scroll(r)` — move focus safely.
- `cx.set_selection(r, start_u16, end_u16)` — set input/textarea selection in UTF-16 code units.
- `cx.splice_value(r, at_u16, del_u16, ins)` — splice text in place while preserving browser undo stack and caret.
- `cx.set_scroll(r, top_px, left_px)` — set scroll position without `scrollIntoView()`.
- `cx.query_rect(id, r)` / `cx.query_caret_rect(id, r)` / `cx.query_viewport(id)` / `cx.query_target_rect(id)` — measure geometry synchronously in a two-beat layout pass, delivered back as `Event.Measure { rects }`.

## Declarative `Behavior` helpers

Attach built-in behaviors directly inside opening tags:

- `bite.ux_scroll_anchor()` — keeps chat feeds anchored to the bottom when new messages arrive, without moving scroll once the user scrolls up.
- `bite.ux_drag(id)` — enables pointer drag-and-drop for an item ID.
- `bite.ux_flip(ms)` — smoothly FLIP-animates an element when it moves to a new position or container.
- `bite.ux_editor_caret()` — tracks caret/selection geometry for rich editors.

## Browser Web APIs (`bite-web.js`)

`pkg/bite/web.blood` provides typed Blood wrappers over `host/bite-web.js`:

- **Storage & IndexedDB:** `storage_get`, `storage_set`, `storage_remove`, `idb_get`, `idb_set`, `idb_delete`, `idb_keys`.
- **Observers:** `DomRef.observe_resize`, `DomRef.observe_intersect`, and `DomRef.observe_feed` (automatically cleaned up when the element unmounts).
- **Geolocation:** `geo_current`, `geo_watch`, `decode_geo_pos`.
- **Batched Canvas 2D:** build a binary draw buffer with `CanvasCmds` (`fill_rect`, `stroke_rect`, `line`, `polyline`, `circle`, `text`, `translate`, `scale`, `save`, `restore`) and submit in one call with `cx.canvas_draw`.
- **Web Audio worklets:** `audio_start`, `audio_param`, `DomRef.attach_audio`, and `audio_wave` (live output samples).
- **Instrument input:** `DomRef.observe_drag`, `DomRef.observe_keys`, `DomRef.attach_midi`, and `midi_open`.

## Text editing, Markdown, and Operational Transformation (OT)

Bite ships pure-Blood text utilities shared by both client WASM and native servers:

- **UTF-16 / UTF-8 translation:** `utf16_to_utf8`, `utf8_to_utf16`, `diff_utf16_edit`, `apply_utf16_splice` (matching browser DOM selection offsets cleanly even with multi-byte text and emoji).
- **Inline Markdown:** `toggle_inline_style`, `toggle_slack_inline_style`, `render_markdown_inline_html`, `render_slack_inline_html`.
- **Operational Transformation (`OtOp`):** `ot_diff`, `ot_apply`, `ot_transform`, `ot_transform_cursor`, `ot_encode`, `ot_decode` for real-time collaborative editing.
- **Popover placement:** `compute_popover_pos` calculates viewport-clamped coordinates from `Rect` measurements.
