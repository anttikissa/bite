# Browser APIs, Editing & Sync

Your Blood code never touches JS globals directly. Instead, `Cx` and `DomRef` queue typed binary commands executed by `host/bite.js` and `host/bite-web.js`.

> **Compared to React, Solid, and Svelte:**
> - `DomRef` corresponds to React `useRef` or Solid `ref`, except commands like `ctx.focus(r)`, `ctx.set_scroll(r, ...)`, and `ctx.query_rect(...)` run automatically **after** Bite finishes updating the DOM.
> - `DomRef.attach` works like [Svelte actions (`use:`)](https://svelte.dev/docs/svelte/use) or Solid 2 `ref={directive(options)}` factories — attaching a custom JS bridge observer or adapter with automatic unmount cleanup.

## Element references (`DomRef`) and commands

In `App.new()`, create `input_ref` with `ids.dom_ref()`. In `.blh`, bind it to the input with `ref`. The `draft` signal holds the text:

```html
<input type="text" ref={app.input_ref} value={app.draft.get()} on:input={edit_draft}>
```

The [input handler](/docs/concepts/components) saves the text with `app.draft.set(text.clone())`. To focus the input after a submit, declare `mut ctx: bite.Cx` in the submit handler and call `ctx.focus(app.input_ref)`. Bite runs these commands after updating the page:

- `ctx.focus(r)` / `ctx.focus_no_scroll(r)` — move focus safely.
- `ctx.set_selection(r, start_u16, end_u16)` — set input/textarea selection in UTF-16 code units.
- `ctx.splice_value(r, at_u16, del_u16, ins)` — splice text in place while preserving browser undo stack and caret.
- `ctx.set_scroll(r, top_px, left_px)` — set scroll position without `scrollIntoView()`.
- `ctx.query_rect(id, r, reply)` / `ctx.query_caret_rect(id, r, reply)` / `ctx.query_viewport(id, reply)` / `ctx.query_target_rect(id, reply)` — measure geometry. Bite runs the event handler in `reply` with `Event.Measure { rects }`.

## Browser Web APIs (`bite-web.js`)

`pkg/bite/web.blood` provides typed Blood wrappers over `host/bite-web.js`:

- **Storage & IndexedDB:** `storage_get`, `storage_set`, `storage_remove`, `idb_get`, `idb_set`, `idb_delete`, `idb_keys`.
- **Observers:** `DomRef.observe_resize` and `DomRef.observe_intersect` (automatically cleaned up when the element unmounts).
- **Batched Canvas 2D:** build a binary draw buffer with `CanvasCmds` (`fill_rect`, `stroke_rect`, `line`, `circle`, `text`, `translate`, `scale`, `save`, `restore`) and submit in one call with `ctx.canvas_draw`.

For any other browser feature, such as location or the camera, [write a bridge](/docs/write-a-bridge).

## Text editing and Operational Transformation (OT)

Bite ships pure-Blood text utilities shared by both client WASM and native servers:

- **UTF-16 / UTF-8 translation:** `utf16_to_utf8`, `utf8_to_utf16`, `diff_utf16_edit`, `apply_utf16_splice` (matching browser DOM selection offsets cleanly even with multi-byte text and emoji).
- **Operational Transformation (`OtOp`):** `ot_diff`, `ot_apply`, `ot_transform`, `ot_transform_cursor`, `ot_encode`, `ot_decode` for real-time collaborative editing.
- **Popover placement:** `compute_popover_pos` calculates viewport-clamped coordinates from `Rect` measurements.
