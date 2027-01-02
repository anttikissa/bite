# bite.html & Directives

`bite.html"""..."""` is Bite's inline [Blood `@interpolator`](https://blood-lang.org) for building HTML views inside plain `.blood` files. For most UI components, prefer [Blood HTML (`.blh`)](/docs/reference/blh), which adds HTML syntax, `<if>`/`<match>`/`<for>`, PascalCase component tags, live `children`, conditional attributes, and compile-time static template hashing (`bite.static_builder`).

> **Compared to Solid 2, React, Svelte, and Vue:**
> - Like [Solid JSX](https://docs.solidjs.com/concepts/components-and-jsx) or [lit-html](https://lit.dev/docs/templates/overview/), static HTML is cloned from a `<template>` element once and never re-parsed.
> - Directives (`class:`, `style:`, `prop:`, `on:`) mirror [Svelte](https://svelte.dev/docs/svelte/class) directives. In Solid 2, `class={{ active: on }}` does the same as `class:active`. They work identically in browser WASM and native SSR (`bite.render_html`).

## Type signature

```blood
pub struct View
pub struct ViewList
pub enum Hole { Empty, Text { s: str }, Int { n: i64 }, Flag { on: bool }, RawHtml { html: str }, ... }

pub trait IntoHole { fn push(x: Self, mut b: Builder) }

pub fn none() -> View
pub fn empty() -> Hole
pub fn raw_html(html: str) -> Hole
```

In a plain `.blood` component, declare `mut ctx: bite.Cx` and pass it to signal methods, for example `let count = app.count.get(mut ctx)`. In a `.blh` component, write `let count = app.count.get()`.

## Supported interpolation types (`IntoHole`)

You can place any of these directly inside `${...}`:
- `str`, `bool`, and integers (`u8`, `u16`, `u32`, `u64`, `i8`, `i16`, `i32`, `i64`)
- `View` (nested `bite.html` fragment) and `ViewList` (from `bite.for_each_view`)
- `Handler` (from `ctx.on(...)` inside `on:*=`)
- `DomRef` (inside an opening tag)
- `Hole` (`bite.empty()`, `bite.raw_html(...)`, `bite.child(...)`, `bite.for_each(...)`, `bite.portal(...)`, `DomRef.attach(...)`, `bite.attach(...)`)

## Directives

| Directive | Slot value | Behavior |
|---|---|---|
| `attr=${val}` | `str`, any integer type, `bool`, `empty()` | Sets attribute; `bool` toggles attribute presence (`true` adds, `false` removes); `empty()` removes attribute. |
| `class:foo=${on}` | `bool` | Adds or removes token `foo` on `classList` (merged cleanly with static `class="..."`). |
| `style:color=${val}` | `str`, `empty()` | Sets or removes one CSS property (merged with static `style="..."`). |
| `prop:value=${val}` | `str` | Sets live DOM `.value` on `<input>`, `<textarea>`, or `<select>` (and reflects cleanly in SSR). |
| `prop:checked=${on}` | `bool` | Sets live `.checked` property on checkboxes/radios (and `checked` attribute in SSR). |
| `prop:disabled=${on}` | `bool` | Sets `.disabled` property (and `disabled` attribute in SSR). |
| `on:click=${h}` | `Handler` | Registers delegated event listener (`click`, `input`, `change`, `keydown`, `submit`, `pointerdown`, `scroll`, etc.). |
| `${dom_ref}` | `DomRef`, `DomRef.attach(...)`, `bite.attach(...)` | Attaches an element reference or JS bridge observer. |

## Example

```blood
bite.html"""
<li class="Row" class:done=${done} style:opacity=${if muted { "0.5" } else { "" }}>
  <input type="checkbox" prop:checked=${done} on:change=${ctx.on(toggle.with(id))}>
  <span class="label">${text}</span>
  ${if note_html.is_empty() { bite.none() } else { bite.html"<div class='note'>${bite.raw_html(note_html)}</div>" }}
</li>
"""
```

## Caveats & common problems

- **No partial attribute interpolations:** Write `href=${"/users/${id}"}`, never `href="/users/${id}"`.
- **Boolean ARIA attributes:** Passing `bool` to `aria-expanded=${open}` toggles attribute presence (`aria-expanded` present vs absent). When ARIA requires the literal string `"true"` or `"false"`, pass `aria-expanded=${if open { "true" } else { "false" }}`.
- **Only pass trusted HTML to `bite.raw_html`:** Never pass unsanitized user text to `bite.raw_html`; sanitize or escape user content first.
- **Attribute and URL safety guards:** Dynamic inline event attributes (`on*=${...}`), `srcdoc=${...}`, and unsafe property targets (`prop:innerHTML`, `prop:outerHTML`, `prop:srcdoc`, `prop:on*`) are rejected in both browser templates and SSR. Dynamic URL attributes (`href`, `xlink:href`, `src`, `action`, `formaction`, `data`, `poster`, `cite`) allow relative URLs and `http:`, `https:`, `mailto:`, `tel:`, and `blob:`; unsafe schemes such as `javascript:` or `data:` remove the attribute instead of writing it.
- **Returning `none()` vs `empty()`:** Use `bite.none()` where a `View` is expected (for example, an `if/else` returning `bite.html"..."`). Use `bite.empty()` where a `Hole` is expected (such as optional attributes or `bite.child` / `bite.portal` branches).

## Related

- [Blood HTML (`.blh`)](/docs/reference/blh), `Program<S>`, `bite.for_each`, `bite.for_each_view`, `bite.child`, `bite.portal`, `bite.render_html`
