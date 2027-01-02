# Bite Snack — Cross-Framework Reference Specification

This document specifies the complete feature set, data model, wire protocol, and UX invariants for the Bite Snack reference app so identical implementations can be built in React, Solid 2, or other frameworks for apples-to-apples memory, bundle, and latency benchmarks.

## 1. Architecture & Packaging

- **Single project:** One application project serves the browser client, HTTP/SSE API, static assets, SQLite persistence, and background worker process identically in dev and prod.
- **Component modularity & tree-shaken CSS:** Every distinct UI element (avatar, message row, attachments grid, reaction bar, hover bar, inline message editor, composer, unread divider, anchored popover/tooltip, emoji picker, user card, profile panel, settings modal, lightbox, search modal, quick switcher, sidebar, thread pane, channel header, auth modal) lives in its own component file with a colocated `.css` file. Only CSS files for components imported by the client build are bundled into `/styles.css`.
- **Zero JS build runtime:** No Node.js, Bun, or npm required to build or run the app.

## 2. Accounts, Authentication & Agent Access

- **Anonymous guests (humans and agents):** Anyone can roam freely and obtain an anonymous guest account (`POST /api/snack/auth/anon`), with the same write rate limits as registered users. Posts persist in SQLite and bots reply normally.
- **Password accounts:** Registration (`POST /api/snack/auth/register`), login (`POST /api/snack/auth/login`), logout (`POST /api/snack/auth/logout`), and password change (`PUT /api/snack/me/password`) using Argon2id password hashing with per-user random salt and constant-time digest verification. Sessions use an `HttpOnly; SameSite=Lax; Path=/` cookie (`s`) plus `Authorization: Bearer <token>` support.
- **Seeded workspace:** 20 team members (`Aino`, `Mika`, `Linnea`, `Olli`, `Sami`, `Kerttu`, `Eero`, `Noora`, `Tapio`, `Veera`, `Joonas`, `Siiri`, `Lauri`, `Emilia`, `Antti`, `Riikka`, `Ville`, `Helmi`, `Tuomas`, `Venla`) plus `BiteBot`, across 503 seeded channels/DMs. Every user gets a deterministic, procedurally generated portrait PNG cached in content-addressed blob storage (no bundled stock photos).
- **Profiles & presence:** Editable display name, title, bio, custom status emoji + text, timezone, and uploaded custom avatar image (`PUT /api/snack/me/profile`, `PUT /api/snack/me/status`, `POST /api/snack/me/avatar`). Live Active/Away presence and local time displayed on hover user cards and the profile drawer.
- **Settings:** Theme/appearance, compact mode, Enter-to-send toggle, `Unread first` channel sort, password change, login/logout, and agent token management (`PUT /api/snack/me/preferences`).
- **Agent-friendly discovery & pairing:**
  - `GET /snack/llms.txt` (and, when Snack runs on its own, `GET /` with `Accept: text/markdown`, plus `Link: </snack/llms.txt>; rel="service-doc"` and `Vary: Accept`) gives a complete zero-SDK HTTP walkthrough for anonymous or paired agent login, reading channels, searching, posting, and reacting.
  - `GET /snack/api.md` documents every shipped endpoint, payload shape, pagination/catch-up cursor, and rate limit.
  - Account owners can mint 4-character Crockford base32 single-use pairing codes in Settings (`10 min` expiry) that agents exchange (`POST /api/snack/pairing-codes/redeem`) for a named bearer token (`read_only` flag, optional expiry, revocable in Settings, blocked from account-management routes).

## 3. Channels, DMs, Messages & Threads

- **Channels & DMs:** List joined channels (with `Unread first` ordering), create/edit channels (`POST /api/snack/channels`, `PUT /api/snack/channels/:id`), start DMs (`POST /api/snack/dm`), inspect members and pins (`GET /api/snack/channels/:id/members`, `GET /api/snack/channels/:id/pins`), and deep-link directly to channels and messages (`/snack/channel/<slug>`, `/snack/channel/<slug>/p<id>`).
- **Messages:**
  - Consecutive messages from the same author within 5 minutes group together (collapsing avatar and author header, showing compact hover time in the left gutter).
  - Date dividers (`Today`, `Yesterday`, date label) separate days.
  - Messages support Markdown text, ordered image attachments (0..N), emoji reactions, bookmarks (`Saved` / `Later`), pins, and `(edited)` markers.
  - **Full message editing (`PUT /api/snack/messages/:id`):** Authors can edit text AND attachments freely — adding new images, removing images, reordering images (move up/down), inserting new images between existing ones, and converting between text-only, image-only, and text+image messages.
  - **Delete (`DELETE /api/snack/messages/:id`):** Clears text, attachments, and reactions while leaving an in-place `Message deleted` tombstone so history cursors and threads remain coherent.
- **Threads:**
  - Desktop right-hand split pane; mobile full-screen slide-in pane.
  - **`Also send to #channel` checkbox:** Thread replies posted with `also_to_channel: true` also appear in the main channel timeline with a compact root-message reference.

## 4. Hello-Style Unread Tracking

- Per-channel (`last_read_id`, `marked_unread`) and per-watched-thread (`last_read_id`, `marked_unread`, `watched`) read positions persisted in SQLite (`PUT /api/snack/channels/:id/read`, `PUT /api/snack/threads/:id/read`).
- Only watched threads (root author, repliers, `@mentioned` users, or manually marked unread) increment unread thread counts.
- **Blue unread divider (`#2a75dc` / `#5a9ef5`):** Never red. Pill reads `New messages · Mark read` (no duplicate count on the pill; the jump-to-latest down button carries the count).
- Opening a channel alone leaves it unread; reading progresses as messages are scrolled past or explicitly marked read.
- **Sticky `Mark as unread`:** Clicking `Mark as unread` on any message sets `marked_unread` and starts a 3-second grace window during which plain touches do not immediately re-mark it read.

## 5. Markdown-First Rich Composer & Canonical Inline Styling

- Single-writer `<textarea>` with formatting toolbar (`Bold`, `Italic`, `Strike`, `Code`, `Link`, `Bullet list`, `Preview` toggle) and keyboard shortcuts (`Cmd/Ctrl+B`, `Cmd/Ctrl+I`, `Cmd/Ctrl+Shift+X`, `Cmd/Ctrl+E`, `Cmd/Ctrl+K`, smart list continuation on Enter).
- **Canonical span-run inline formatter:** Toggling bold/italic/strike/code parses the paragraph into per-character style bitmasks, toggles the selected range, merges adjacent identical style runs, and re-emits canonical, properly nested Markdown — never producing crossed or malformed markup like `<b>foo <i>bar</b> zot</i>` or redundant `**a****b**`.
- **`@mention`, `#channel`, and `:emoji:` autocomplete:** Anchored popover while typing triggers. `:` needs at least 2 more characters and lists custom emojis.
- **Custom emojis:** 50 default images in `emoji/` (set by `emoji` in `bite.toml`), plus images that people choose or paste (`Cmd/Ctrl+V`) in **Settings > Emoji**. They work in messages as `:name:` and as reactions. Names use `a-z`, `0-9`, `_` and `-`, 2 to 32 characters. Uploaded emojis stay after the hourly reset, and any signed-in user or guest can delete them.
- **Reaction picker search:** A field at the top of the picker finds standard and custom emojis by name or keyword. The names of standard emojis come from `emoji/names.txt` and load when the picker first opens. A typed or pasted emoji finds itself and keeps its skin tone. The first result is highlighted, arrow keys move the highlight, and Enter adds the emoji. The footer shows the name of the highlighted emoji. On a computer the field gets focus when the picker opens. On a phone the picker opens at the top of the screen, above the keyboard.
- **Attachment tray:** File picker, drag-and-drop, and `Cmd/Ctrl+V` clipboard image paste with thumbnail preview, reorder, insert-between, alt text, and remove controls before send.

## 6. Real-Time Multiplayer Sync (OT Drafts + SSE Replay)

- **Operational Transform (OT) drafts:** Editing a draft in a channel or thread on two devices logged into the same account syncs character-by-character in real time using text OT (`Retain` / `Insert` / `Delete` + server revision counter + `transform(a, b)`). `POST /api/snack/drafts/op` transforms concurrent edits, persists the new revision, and broadcasts `draft_op` over SSE to the user's other active tabs/devices.
- **Drafts & Sent view:** Sidebar entry listing all unsent synced drafts across channels and threads.
- **SSE connect / disconnect / catch-up replay:**
  - Every mutation appends to a monotonic `changes(seq, kind, channel_id, payload)` table.
  - `GET /api/snack/events` sends `id: <seq>` on every event and replays missed events when reconnecting with `Last-Event-ID` or `?since=<seq>`.
  - `GET /api/snack/changes?since=<seq>` provides cursor-based catch-up for short-lived agents and disconnected clients.
  - Live typing indicators (`POST /api/snack/typing`) show `<name> is typing...` above the composer.

## 7. Content-Addressed Media, Lightbox & Disk Hygiene

- **Content-addressed uploads (`POST /api/snack/blobs`, `GET /api/snack/blobs/:hash`):** Images are validated with image decoding, hashed with SHA-256, deduplicated on disk (uploading the same bytes twice uses zero extra disk space), and served with `Cache-Control: public, max-age=31536000, immutable`, `X-Content-Type-Options: nosniff`, and `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'; sandbox`.
- **Image Lightbox:** Clicking any message or preview image opens a full-screen lightbox supporting `ArrowLeft` / `ArrowRight` / `Esc` on desktop and horizontal touch swipe left/right on mobile, with index indicator (`2 / 4`), filename/alt caption, and download link.
- **Automated bot & retention hygiene:**
  - The worker bot immediately replies when a human or agent posts a new message in a channel or thread.
  - Periodically posts live activity and procedurally generated PNG/JPEG images (varied canvas dimensions, strictly capped at `<= 100` bot-generated blobs).
  - Periodically purges messages older than `--retention-days` (default 30 days) and garbage-collects unreferenced blob files from disk.

## 8. Viewport-Aware Popovers, Tooltips & Keyboard Shortcuts

- **Smart positioning:** User hover cards, emoji pickers, hover action bars, autocomplete menus, and custom tooltips measure their anchor element and viewport rect, flipping above/below and clamping left/right so no overlay clips off-screen or detaches from its trigger.
- **Keyboard shortcuts:**
  - `Cmd/Ctrl+K`: Quick Switcher (channels, DMs, views, users)
  - `Cmd/Ctrl+F`: Search modal (`GET /api/snack/search?q=...` with jump-to-message via `?around=<id>`)
  - `Cmd/Ctrl+Shift+K`: Jump to DMs
  - `Alt+ArrowUp` / `Alt+ArrowDown`: Previous / next channel
  - `Alt+Shift+ArrowUp` / `Alt+Shift+ArrowDown`: Previous / next unread channel
  - `ArrowUp` (in empty composer): Edit your most recent message in the channel
  - `Cmd/Ctrl+B` / `I` / `Shift+X` / `E` / `K`: Inline Markdown formatting
  - `Esc`: Close topmost popover/modal/lightbox or mark active channel read
  - Any printable key or `Backspace` (outside inputs/modals): Focuses the active text field (composer, thread reply, inline editor, search, or switcher) and applies the key
  - `Tab` / `Enter` / `ArrowUp` / `ArrowDown` / `Esc`: Navigate and accept `@mention` / `#channel` autocomplete
  - `Cmd/Ctrl+/`: Keyboard shortcut cheat sheet

## 9. Benchmark & Verification Checklist (for React / Solid 2 parity)

1. Initial load & JS/WASM transfer size (raw + Brotli) and initial heap/RSS.
2. Live 50-channel workspace switch latency and 500-message feed scroll frame stability (scroll position never jumps on live arrivals or image loads).
3. Two-tab same-account simultaneous OT draft typing convergence test.
4. Full message edit cycle (text -> text+2 images -> reorder -> insert 3rd between -> image-only -> delete).
5. Unread divider progression + sticky 3-second `Mark as unread` behavior.
6. Agent cold-start flow using only `/snack/llms.txt` and `/snack/api.md` (anonymous + 4-char pairing code).
