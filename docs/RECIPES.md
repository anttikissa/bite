# Bite Recipes (Framework DNA)

Reusable patterns shipped with Bite so apps and agents get multiplayer sync, clean component CSS, viewport-safe popovers, and agent-friendly APIs out of the box.

## 1. Colocated, Tree-Shaken Component CSS

Put every UI component in its own `.blood` file with a matching `.css` file beside it:

```text
client/
  main.blood
  styles.css              # base tokens & shell rules
  components/
    Avatar.blood
    Avatar.css            # scoped under .Avatar { ... }
    MessageRow.blood
    MessageRow.css        # scoped under .MessageRow { ... }
```

When `bite.server` builds or serves `/styles.css`, it traces the reachable module graph starting from `client/main.blood` (across `client/`, `routes/`, and `common/`) and concatenates only the `.css` files colocated next to reachable `.blood` modules. Unused components add zero bytes to `/styles.css`. In dev mode, editing any component `.css` hot-reloads styles immediately without reloading WASM state.

## 2. Canonical Inline Markdown (`bite.toggle_inline_style`, `bite.render_markdown_inline_html`)

Avoid naive string wrapping (`**` + selection + `**`) which produces crossed or fragmented tags like `**foo *bar** baz*`. Use `bite.toggle_inline_style(text, sel_start_u16, sel_end_u16, style_bit)`:

- Parses inline Markdown into per-character style bitmasks (`STYLE_BOLD`, `STYLE_ITALIC`, `STYLE_STRIKE`, `STYLE_CODE`).
- Toggles the requested bit across the UTF-16 selection.
- Coalesces adjacent runs with identical style masks.
- Re-emits canonical, properly nested Markdown and updates the UTF-16 selection.

Render safely with `bite.render_markdown_inline_html(text)` which guarantees properly nested HTML tags (`<strong>`, `<em>`, `<del>`, `<code>`, safe links) with no unclosed or crossed elements.

## 3. Real-Time Multiplayer Text OT (`bite.ot_*`)

Bite ships pure-Blood text Operational Transform (`OtOp`, `ot_diff`, `ot_apply`, `ot_compose`, `ot_transform`, `ot_encode`, `ot_decode`) usable on both client WASM and native server:

1. Client computes `op = bite.ot_diff(prev_text, next_text)` and sends `(base_rev, op)` to the server.
2. Server transforms incoming `op` against any committed ops since `base_rev` via `bite.ot_transform(client_op, committed_op)`.
3. Server applies the transformed op to the canonical draft, increments `rev`, persists, and broadcasts `draft_op(rev, client_id, transformed_op)` over SSE.
4. Peer clients transform their in-flight/buffered ops against the incoming server op and splice their textarea while preserving caret position.

## 4. SSE Connect / Disconnect / Sync / Replay (`bite.SseSyncState`)

Every real-time Bite server maintains an append-only `changes(seq INTEGER PRIMARY KEY AUTOINCREMENT, kind, channel_id, payload)` table:

- Every SSE event emits `id: <seq>`.
- On reconnect, the client passes `Last-Event-ID` (or `?since=<seq>`). The server replays missed events in order before subscribing to live fanout.
- Short-lived clients and external agents poll `GET /api/<app>/changes?since=<seq>` until `more == false`, storing the new cursor only after applying the page.
- On disconnect, `bite.SseSyncState` backs off exponentially (`1s -> 2s -> 4s -> 8s -> 15s` cap) and resets to `0` on a healthy frame.

## 5. Viewport-Aware Popovers & Tooltips (`bite.compute_popover_pos`)

Never pin popovers to a fixed screen corner or rely on native `title` tooltips for interactive menus:

1. Stamp the trigger with a `DomRef` or `data-anchor` ID and query its bounding rect + viewport rect (`cx.query_rect` / `cx.query_viewport`).
2. In `Event.Measure`, call `bite.compute_popover_pos(anchor, popup_w, popup_h, viewport_w, viewport_h, prefer_above)`.
3. It flips above/below when the preferred side overflows and clamps horizontally with a safe edge margin.

## 6. Agent-Friendly Discovery (`/llms.txt` & `/api.md`)

Every full-stack Bite app should expose:

- `GET /llms.txt` (and `GET /` when `Accept: text/markdown`, with `Vary: Accept` and `Link: </llms.txt>; rel="service-doc"`): one-sentence app summary plus a copyable end-to-end HTTP walkthrough (authenticate, read, act, confirm).
- `GET /api.md`: complete contract for every shipped HTTP/SSE endpoint, error codes, pagination cursors, and rate limits.
- 4-character Crockford base32 single-use pairing codes generated in Settings so users can grant an external agent a scoped, revocable bearer token without sharing their password.
