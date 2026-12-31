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
    Avatar.css            # scoped under .Avatar { > .img { ... } > .dot { ... } }
    Message.blood
    Message.css           # scoped under .Message { > .head { ... } > .body { ... } }
```

Use PascalCase **only** for components (`.Avatar`, `.Message`, `.Composer`) and lowercase for inner parts and modifiers (`.head`, `.body`, `.active`, `.grouped`). Never add app prefixes (`sl-msg`), BEM prefixes (`Message-head`), or Tailwind-style utility prefixes. Scope every rule with native CSS nesting inside `.Component { ... }`.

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

Bite answers `Accept: text/markdown` for every page listed in `bite.server.Config.pages`, and serves the home page at `/llms.txt`. Set `markdown` on a page to write its text yourself. An app with an HTTP API should also expose:

- `GET /llms.txt` (and `GET /` when `Accept: text/markdown`, with `Vary: Accept` and `Link: </llms.txt>; rel="service-doc"`): one-sentence app summary plus a copyable end-to-end HTTP walkthrough (authenticate, read, act, confirm).
- `GET /api.md`: complete contract for every shipped HTTP/SSE endpoint, error codes, pagination cursors, and rate limits.
- 4-character Crockford base32 single-use pairing codes generated in Settings so users can grant an external agent a scoped, revocable bearer token without sharing their password.

## 7. Coordinated Suspense & Error Boundaries (`bite.Boundary`, `bite.await_view`)

Allocate `boundary: cs.boundary()` on your `App` and wrap any subtree without adding wrapper DOM elements (safe inside `<table>` / `<tbody>` / flex / grid):

```blood
a.boundary.show(mut cx, body, loading_view, { err, mut cx =>
    bite.html"<div class='error'>${err} <button on:click=${cx.on(Msg.Retry)}>Retry</button></div>"
})
```

- Descendants render `bite.await_view(query.state(mut cx), { data => ... })` or `bite.failed(msg)`.
- While any descendant is `Pending`, `body` stays live in a parked `DocumentFragment` (`OP_PARK`) and `loading_view` displays until **all** descendants settle, then reveals atomically in one frame.
- `Async.Refreshing(old)` keeps existing DOM visible without triggering Suspense.
- Any `Failed { old: .None }` latches the nearest boundary to error state, disposes failed child owners, and renders `failed(err, mut cx)` until `a.boundary.reset(mut cx)` is called.

## 8. Zero-Bundler JS / Web API Interop & DOM Ref Lifecycle

Bite keeps `host/bite.js` lean with a single binary `OP_JS` opcode and zero WASM imports:

- **Bring a piece of JS:** drop `client/bridge.js` into your project (`bite.server` auto-serves `/bridge.js`, wires `{ bridge }` into `mountModule`, and serves safe `/client/*.js` siblings for `AudioWorklet`s or helper modules).
- **Declarative DOM ref lifecycle:** `<canvas ${a.canvas.attach("my.canvas", cfg, cx.on(Msg.CanvasEv))}>` binds the `DomRef`, calls `bridge["my.canvas"]({ el, data, signal, emit, fail, wasm })` after mount, and automatically runs its returned cleanup function on config change, unmount, bulk clear, or HMR.
- **Zero-JS optional Web APIs (`pkg/bite/web.blood` + lazy `host/bite-web.js`):** `bite.storage_get`/`storage_set`, `bite.idb_get`/`idb_set`, `bite.geo_current`/`geo_watch`, `r.observe_resize`, `r.observe_intersect`, `cx.dom_call`, binary `bite.CanvasCmds` (`cx.canvas_draw`), and low-latency `bite.audio_start` / `bite.audio_param` (`AudioWorklet` + optional freestanding Blood DSP `.wasm`). Minimal apps never download `bite-web.js`.

### Run Blood in a Web Worker

Add a `compute` package to your workspace. Set `entry: "compute.root"` and `ffi: Ffi { symbols: ["twice"] }` in its `package.blood`. Put this code in `compute/main.blood`:

```blood
namespace compute
@export("twice") pub fn twice(x: u32) -> u32 { x * 2u32 }
pub fn root(x: u32) -> u32 { twice(x) }
```

Build the worker code separately. In [AppRoutes](reference/server-routes.md), register `GET /wasm/compute.wasm`. Check any required permissions before you call `bite.server.serve_file_response(req, "dist/compute.wasm", "application/wasm", "no-store", true)`.

```sh
blood build compute.root --emit cdylib --target wasm32-unknown-unknown -o dist/compute.wasm
bite --check-wasm dist/compute.wasm
```

In a Blood handler, call `cx.js("compute", [3u8, 5u8, 7u8], cx.on(Msg.Response))`. Keep the request ID so you can cancel with `cx.abort(id)`.

`client/bridge.js` starts the workers on demand. Copy the input before transferring it because `data` can point into the app's WASM memory.

```js
export function compute({ data, signal }) {
  const workers = [];
  return new Promise((resolve, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    const start = url => {
      const worker = new Worker(url);
      workers.push(worker);
      worker.onerror = event => reject(event.message || `Cannot run ${url}`);
      return worker;
    };
    const first = start("/client/compute.js");
    const last = start("/client/sum.js");
    const { port1, port2 } = new MessageChannel();
    const bytes = data.slice();
    first.onmessage = event => reject(event.data);
    last.onmessage = event => resolve(event.data);
    first.postMessage({ bytes, port: port1 }, [bytes.buffer, port1]);
    last.postMessage(port2, [port2]);
  }).finally(() => workers.forEach(worker => worker.terminate()));
}
```

`client/compute.js` calls the Blood export `twice(u32) -> u32` and sends the result directly to the second worker.

```js
onmessage = async ({ data: { bytes, port } }) => {
  try {
    const { instance } = await WebAssembly.instantiateStreaming(fetch("/wasm/compute.wasm"));
    const result = bytes.map(instance.exports.twice);
    port.postMessage(result, [result.buffer]);
  } catch (error) {
    postMessage(error.message);
  }
};
```

`client/sum.js` sends one byte back to Blood. The handler receives `30` in `Event.Js` with kind `.Done`, or an error message with kind `.Error`.

```js
onmessage = ({ data: port }) => {
  port.onmessage = ({ data }) => postMessage(Uint8Array.of(data.reduce((a, b) => a + b)));
};
```

For a stream, call `emit(bytes)` for each result and return a cleanup function instead of a promise for one result. Bite calls the function on cancellation or `fail(error)`. Use `DomRef.attach` to stop the stream when its element disappears.

For an AudioWorklet, see the [app bridge](../examples/kr106/client/bridge.js) and [processor](../examples/kr106/client/worklet.js). They exchange messages through the audio node's port.

## 9. Cached Derived Computations (`bite.Memo<T>`)

Allocate `summary: cs.memo<Summary>()` on `App` (a small copyable ID, zero closures on `App`, full HMR compatibility) and evaluate with `get` or `get_key`:

```blood
let sum = a.summary.get(mut cx, { mut cx =>
    let flt = a.filter.get(mut cx)
    let ids = a.items.ids(mut cx)
    // Only reruns when `filter` or `items` change.
    compute_summary(a, flt, ids, mut cx)
})
```

- Automatically tracks every `Cell`, `Store`, `Selector`, `Url`, `Context`, and nested `Memo` read inside the closure.
- Compares packed output bytes on recomputation; unchanged outputs skip downstream memos and soft-dirty owners.
- Immediately invalidates on writes during `Ui.on`, so reading a memo right after `Cell.set` or `Store.put` always returns the updated value.
- Use `get_key(mut cx, key, ...)` for per-entity caches (such as filtered Kanban columns) and `evict_key(mut cx, key)` when dropping keys.

## 10. Scoped Dependency Injection (`bite.Context<T>`)

Allocate `theme_ctx: cs.context<Theme>()` on `App` and wrap any subtree without adding extra DOM elements:

```blood
a.theme_ctx.provide(mut cx, current_theme, { mut cx =>
    bite.html"${bite.child(Node.Workspace)}"
})
```

- Descendants read the nearest provider with `a.theme_ctx.get(mut cx)` (`Option<T>`), `get_or(mut cx, fallback)`, or `peek(cx)`.
- Values inherit across inline subviews, deep child `Node` owners, and `bite.portal` overlays.
- Updating a provided value wakes only descendants that read that context key, skipping intermediate owners.
- Cross-container DOM adoption automatically re-resolves context from the destination parent.

## 11. Route Transitions (`data-transition`, `cx.navigate_transition`)

Bite integrates directly with the browser View Transitions API while respecting `prefers-reduced-motion` and native swipe-back (`ev.hasUAVisualTransition`):

- **Declarative links:** add `data-transition="fade"` (or `data-transition=""` for the default crossfade, or `data-transition="none"` to opt out) to any `<a href="...">`.
- **Imperative navigation:** call `cx.navigate_transition("/next", "slide-in")` or `cx.replace_url_transition("/done", "fade")` inside `Ui.on`, or `cx.view_transition("panel")` on any state update.
- While active, Bite sets `html[data-transition="<name>"]` so CSS can style `::view-transition-old(root)` and `::view-transition-new(root)`, then clears the attribute when the transition finishes.
