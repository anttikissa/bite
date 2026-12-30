# Bite Snack — Design System (`STYLE.md`)

All visual tokens live in one place: `client/styles.css` on `.Snack` (dark default) and `.Snack[data-theme="light"]` (light theme). Component stylesheets (`client/components/<Name>.css`) consume only these semantic tokens — never hardcoded hover borders, one-off greys, or per-component focus rules. Changing a single token in `styles.css` updates the entire workspace.

## Architecture & Naming

- Every UI unit is a colocated `<Name>.blood` + `<Name>.css` with root class `.Name` (PascalCase for components only).
- Parts and modifiers are lowercase (`.head`, `.row`, `.active`, `.selected`, `.dragging`), scoped with native CSS nesting inside `.Name { ... }`.
- No BEM/app/Tailwind prefixes (`sl-`, `av-`, `mob-`) and no utility classes.

## Color & Surface Tokens

| Token | Role |
|---|---|
| `--bg` | Primary reading canvas (channel feed, active DM, lightbox sheet) |
| `--bg-elev` | Secondary canvas behind cards and split lists (Threads, DMs list, Activity list) |
| `--bg-card` / `--bg-card-hover` | Card and search-hit surfaces at rest and on hover |
| `--bg-surface` / `--bg-surface-2` | Elevated surfaces (modals, popovers, composer box, toolbars) |
| `--bg-control` / `--bg-control-hover` | Interactive pills, secondary buttons, icon buttons |
| `--bg-hover` / `--bg-active` | Subtle row hover and pressed feedback |
| `--bg-rail` / `--bg-rail-hover` / `--bg-rail-active` | Aubergine workspace sidebar |
| `--border` / `--border-hover` / `--border-strong` | Hairline dividers, hover borders (never electric blue), input borders |
| `--border-focus` | Keyboard `:focus-visible` 1px border color |
| `--text` / `--text-muted` / `--text-faint` | Primary copy, metadata, timestamps |
| `--accent` / `--accent-fg` / `--accent-soft` | Primary actions, active selections, mentions |
| `--highlight` / `--highlight-text` | `<mark>` search match highlight |
| `--tip-bg` / `--tip-fg` / `--tip-border` / `--tip-kbd-bg` | Dark floating tooltips and lightbox zoom pill |

`color-scheme: dark` is set on `.Snack` and `color-scheme: light` on `.Snack[data-theme="light"]` so native checkboxes, scrollbars, and form controls always match the active theme.

## Interaction, Focus & Motion Rules

- **Single focus style (keyboard only):** `:focus-visible` turns the control's 1px border to `--border-focus` with `outline: none` (plus `forced-colors: active` outline fallback). Never draw an offset `outline` outside a bordered control, and never use blurred glow shadows. On touch (`@media (hover: none)`), only text inputs show focus.
- **Hover states:** Calm, low-chroma surface and border shifts (`--bg-card-hover`, `--bg-control-hover`, `--border-hover`) over `var(--t-fast) var(--ease)` (`120ms ease-out`). Never use harsh electric-blue hover borders on cards or pills.
- **No layout jumps:**
  - Modal dialogs with tabs (`Settings`) use a fixed height (`min(640px, calc(100dvh - 40px))`) and an independently scrolling body (`min-height: 0; overflow-y: auto`) so switching tabs never changes height and content is never clipped.
  - Quick Search (`Search`) uses a top-anchored fixed-height results area, 80ms debounce, stale-while-revalidate results, and a 300ms delayed busy label so typing never flickers or jumps height.
- **Scroll anchoring:** Message feeds set `overflow-anchor: none` and restore `scrollTop += newScrollHeight - oldScrollHeight` on prepend for 0px jump during seamless scroll-up autoload.
- **Tooltips:** Dark Slack-style pill with directional caret aimed at trigger center, optional `<kbd>` chip, 140ms open delay, 280ms warm sibling instant switch, viewport clamping, and automatic dismissal on scroll/modal open.
- **Attachments:** Clean rounded thumbnails (`68px`) with top-right `×` remove badge, pointer drag-to-reorder, insert-between drop/pick slots, and click-to-preview in the full Lightbox with arrow navigation, mobile swipe, and zoom controls.
- **Touch baseline:** `:where(*) { touch-action: manipulation; }` prevents Safari double-tap zoom everywhere while keeping scroll and swipe intact.
