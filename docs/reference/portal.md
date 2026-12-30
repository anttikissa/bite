# bite.portal

Mounts a child component owner (`Node`) into another DOM container identified by a CSS selector (such as `"body"` or `"#modal-root"`), while keeping its logical parent for disposal, `Context<T>` inheritance, and `Boundary` coordination.

> **Compared to Solid 2, React, and Vue:**
> - [Solid `<Portal>`](https://docs.solidjs.com/reference/solid-js/components-jsx/portal), [React `createPortal`](https://react.dev/reference/react-dom/createPortal), and [Vue `<Teleport>`](https://vuejs.org/guide/built-ins/teleport.html): exact equivalent for modals, popovers, dropdown menus, and toasts that must escape `overflow: hidden` or stacking contexts.

## Type signature

```blood
pub fn portal<N: bind.Pack>(target: str, n: N) -> Hole
```

## Parameters

- `target: str` — CSS selector resolved via `document.querySelector(target)` (commonly `"body"`).
- `n: N` — child `Node` variant to mount inside `target`.

## Example

```blood
let menu_portal = if menu_open {
    bite.portal("body", Node.PopoverMenu { card_id })
} else {
    bite.empty()
}
bite.html"""
<article class="Card">
  <button on:click=${cx.on(Msg.ToggleMenu)}>Options</button>
  ${menu_portal}
</article>
"""
```

## Caveats

- When the parent component unmounts or switches to `bite.empty()`, Bite automatically removes the portaled DOM from `target` and disposes its owner.
- During native SSR (`bite.render_app`), visible portals return an explicit `RenderError` because target containers outside `#root` are not present in a single-fragment render. Render SSR pages with modals closed (`bite.empty()`).

## Related

- `bite.child`, `Context<T>`, `DomRef`, `compute_popover_pos`, `bite.render_app`
