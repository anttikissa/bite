# Components & `bite.html`

In Bite, an app's component tree is defined by a typed `Node` enum and an `impl bite.Ui<Node> for App` block. Every component returns a flat `View` built with Blood's native `bite.html"""..."""` template interpolator.

> **Compared to Solid 2, React, and Svelte:**
> - Instead of JS function components with closure trees, Bite uses one typed `Node` enum (packed with `bind.Pack`). Each mounted `Node` is an independent reactive owner.
> - `bite.html` uses [Blood's `@interpolator`](https://blood-lang.org) — no JSX transpiler or build plugin is required.
> - `bite.each` corresponds to [Solid `<For>`](https://docs.solidjs.com/reference/solid-js/components-jsx/for) (or React `.map` with `key`). `bite.index` corresponds to [Solid `<Index>`](https://docs.solidjs.com/reference/solid-js/components-jsx/index). `bite.repeat` corresponds to [Solid `<Repeat>`](https://docs.solidjs.com/reference/solid-js/components-jsx/repeat).

## Defining components with `Ui<Node>`

Split your UI into variants of a `Node` enum for pieces that should update independently, and plain Blood helper functions returning `View` for pure sub-fragments:

```blood
@derive(Copy, Eq, bind.Pack, bite.Schema)
pub enum Node {
    Root
    Row { id: u64 }
}

impl bite.Ui<Node> for TodoApp {
    fn view(a: Self, node: Node, mut cx: bite.Cx) -> bite.View {
        match node {
            .Root => view_root(a, mut cx)
            .Row { id } => view_row(a, id, mut cx)
        }
    }

    fn on(mut a: Self, node: Node, msg: [u8], ev: bite.Event, mut cx: bite.Cx) {
        // Handle messages dispatched by cx.on(...)
    }
}
```

## Template syntax and directives

`bite.html"""..."""` compiles static HTML once into a cloneable browser template and patches only dynamic `${...}` holes:

| Syntax | Purpose | Example |
|---|---|---|
| `${text}` | Escaped text content | `<span>${title}</span>` |
| `attr=${val}` | Dynamic attribute (`bool` toggles presence) | `href=${url}`, `disabled=${busy}` |
| `class:name=${bool}` | Toggle one CSS class | `class:active=${selected}` |
| `style:prop=${val}` | Set or remove one CSS property | `style:width=${"${pct}%"}` |
| `prop:name=${val}` | Set live DOM property (`value`, `checked`, `disabled`) | `prop:value=${draft}` |
| `on:event=${handler}` | Delegated browser event listener | `on:click=${cx.on(Msg.Save)}` |
| `${dom_ref}` | Bind a `DomRef` or `DomRef.attach(...)` on an element | `<input ${a.input_ref}>` |
| `${bite.raw_html(s)}` | Insert trusted pre-sanitized HTML | `${bite.raw_html(rendered)}` |

> **Important:** Interpolate the entire attribute value (`href=${"/item/${id}"}`), never part of a quoted string (`href="/item/${id}"`). Both `host/bite.js` and `bite.render_html` reject partial attribute interpolations.

## Rendering lists

Bite gives you four list primitives so you can pick the exact ownership model you need:

- `bite.each` — **Keyed child owners** (best for dynamic lists, tables, and reorderable boards). Uses a Longest Increasing Subsequence (LIS) algorithm to perform the minimum number of DOM moves.
- `bite.index` — **Positional child owners** (best for lists of primitive strings or inputs where slot position stays fixed while values change).
- `bite.repeat` — **Counted child owners** (`0..n`, best for skeletons, pagination buttons, or fixed grids).
- `bite.each_view` — **Inline `ViewList`** without child owners (best for small static or SSR lists where parent-level updates are cheaper than per-item owners).

## Mounting single children and portals

- Use `bite.child` to mount a single child `Node` owner with its own reactive tracking and `Local<T>` state.
- Use `bite.portal` to render a child `Node` into another DOM container (such as `"body"` for modals, popovers, and tooltips) while keeping logical parent disposal and `Boundary` coordination.
- Return `bite.none()` for an empty `View`, and `bite.empty()` for an empty `Hole` inside an interpolation.
