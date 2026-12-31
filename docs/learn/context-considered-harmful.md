# Context considered harmful

Developers coming from React, Solid, Vue, or Svelte often look for `createContext` and `useContext`. Bite implemented `Context<T>`, shipped it across several examples, measured the results, and deleted it.

## Why JS frameworks need Context

In React, Solid, Vue, and Svelte, state lives inside individual component functions (`useState`, `createSignal`). A deep child component cannot see state created higher up in the tree.

Without `Context`, JS frameworks leave two bad options:

1. **Prop drilling:** pass the value manually through every middle component that does not use it.
2. **Module globals:** store the state at the top of a file, which collides across server-side rendering (SSR) requests and breaks mounting two copies of an app on one page.

`Context` is the workaround for that gap. It attaches a hidden lookup table to the component tree so deep children can read shared values without threading props through every layer and without using module globals.

```text
JS frameworks:  App (owns state) -> Layout -> Feed -> Message (needs Context)
Bite:           Runtime passes `a` directly to App, Layout, Feed, and Message
```

## Why Bite does not need Context

Bite passes your app struct `a` into every `Ui.view(a, node, cx)` call automatically. That single design choice removes the problem `Context` exists to solve:

1. **Zero prop drilling.** Any deep component (including portals and adopted list items) already holds `a` and reads any `Signal<T>` or `Collection<T>` directly: `a.pref_compact.get(mut cx)`.
2. **No global-state hazard.** `a` belongs to one running app instance, not a module global. Server renders (`bite.render_app`), unit tests, and multiple mounted apps stay isolated.
3. **Fine-grained by default.** Reading individual signals on `a` subscribes a component only to the fields it actually uses.
4. **Explicit per-subtree data.** When two parts of one page need different local values (such as four Kanban columns or two editor panes), the `Node` variant carries its own ID (`Node.Column { col }`, `Node.Panel { id }`) or an inline helper takes a normal argument.

Even for reusable UI helpers that do not know your `App` type, `Context<T>` did not help in Bite. Because Bite allocates reactive handles on `App` (`cs.context()`), a helper still needed `a` or the `Context<T>` handle passed as a parameter just to read it. Passing a plain value or `Signal<T>` directly is simpler and avoids the extra indirection.

## What happened when we shipped Context

We added `Context<T>` in `v0.0.28.3` and adopted it across our examples. When we audited every call site across 18 apps, only 3 used it -- and none of them improved:

- **Auth (`me_ctx`):** Replaced `a.me.get(mut cx)` with `a.me_ctx.get_or(...)` inside functions that already received `a`. It added a second field and a provider wrapper for no gain.
- **Kanban (`col_ctx`):** Every card already stored `c.col` in `a.cards`. Context only avoided one lookup.
- **Snack (`ws_ctx`):** Actively hurt performance. It bundled 7 unrelated signals (display name, presence, status emoji, status text, guest flag, compact mode, theme) into one `WorkspaceCtx` struct. Updating a user's status emoji or presence invalidated `ws_ctx` and re-rendered every `Message` in the feed, even though messages only cared about compact mode and author ownership.

On top of encouraging coarse context structs that defeat fine-grained reactivity, wiring context inheritance, provider tracking, and cross-container adoption into `Runtime` added roughly 0.7 KB Brotli to every Bite WebAssembly binary -- including Hello World.

## Coming from React or Solid

| React / Solid pattern | Bite equivalent |
|---|---|
| `ThemeContext` / `AuthContext` | Put `theme: Signal<str>` or `me: Signal<User>` on `App` and read `a.theme.get(mut cx)` directly. |
| Derived shared value in a provider | Put a `Memo<T>` on `App` and read `a.summary.get(mut cx, ...)` anywhere. |
| Subtree-scoped ID (column, tab, pane) | Carry the ID on `Node` (`Node.Card { id }`) or pass it to the inline view function. |
| Visual theme override for a subtree | Set a `data-theme` attribute and let native CSS custom properties cascade. |
| Isolated state for SSR and tests | Construct a fresh `App.new()` per request or test -- no provider wrappers needed. |

## Related

- `Signal<T>`, `Collection<T>`, `Memo<T>`, `Local<T>`, `Ui<N>`
