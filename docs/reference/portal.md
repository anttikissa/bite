# bite.portal

Mounts a child component into another DOM container identified by a CSS selector (such as `"body"` or `"#modal-root"`), while keeping its logical parent for disposal and `Loading` and `Errored` coordination.

> **Compared to Solid 2, React, and Vue:**
> - [Solid `<Portal>`](https://docs.solidjs.com/reference/solid-web/components/portal), [React `createPortal`](https://react.dev/reference/react-dom/createPortal), and [Vue `<Teleport>`](https://vuejs.org/guide/built-ins/teleport.html): exact equivalent for modals, popovers, dropdown menus, and toasts that must escape `overflow: hidden` or stacking contexts.

## Type signature

```blood
pub fn portal<A: bind.Pack>(target: str, call: ComponentCall<A>) -> Hole
```

## Parameters

- `target: str` — CSS selector resolved via `document.querySelector(target)` (commonly `"body"`).
- `call` — the component to show inside `target`, such as `view_menu.with(id)`.

## Example

```blood
let menu_portal = if menu_open {
    bite.portal("body", view_popover_menu.with(card_id))
} else {
    bite.empty()
}
bite.html"""
<article class="Card">
  <button on:click=${ctx.on(toggle_menu.with())}>Options</button>
  ${menu_portal}
</article>
"""
```

## Caveats

- When the parent component unmounts or switches to `bite.empty()`, Bite automatically removes the portaled DOM from `target` and disposes its owner.
- During native SSR (`bite.render_app`), visible portals return an explicit `RenderError` because target containers outside `#root` are not present in a single-fragment render. Render SSR pages with modals closed (`bite.empty()`).

## Related

- `bite.child`, `DomRef`, `compute_popover_pos`, `bite.render_app`
