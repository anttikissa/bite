# Components & `bite.html`

A Bite component is a function that returns a `View`. An event handler is a function that handles an event. You mark both with `@derive` and refer to them by name.

> **Compared to Solid 2, React, and Svelte:**
> - Components are functions, as in Solid and React. A Bite component is also an independent reactive owner: when data changes, only the components that read it run again.
> - `bite.html` uses [Blood's `@interpolator`](https://blood-lang.org) — no JSX transpiler or build plugin is required.
> - `bite.for_each` corresponds to [Solid `<For>`](https://docs.solidjs.com/reference/solid-js/components-jsx/for) (or React `.map` with `key`).

## Components and event handlers

```blood
@derive(bite.EventHandler)
fn toggle(mut app: TodoApp, mut ctx: bite.Cx, id: u64) { app.items.modify(mut ctx, id, { mut it => it.done = !it.done }) }

@derive(bite.EventHandler)
fn remove(mut app: TodoApp, mut ctx: bite.Cx, id: u64) { app.items.remove(mut ctx, id) }

@derive(bite.Component)
fn view_row(app: TodoApp, mut ctx: bite.Cx, id: u64) -> bite.View {
    let .Some(it) = app.items.get(mut ctx, id) else { return bite.none() }
    bite.html"""
    <li class="TodoRow" class:done=${it.done}>
      <input type="checkbox" prop:checked=${it.done} on:change=${ctx.on(toggle.with(id))}>
      <span on:click=${ctx.on(toggle.with(id))}>${it.text.clone()}</span>
      <button type="button" on:click=${ctx.on(remove.with(id))}>x</button>
    </li>
    """
}
```

- The first parameter is your app. Write `mut app` in an event handler.
- Add `mut ctx: bite.Cx` when the function reads state, changes state or asks the browser for something.
- Add `ev: bite.Event` to an event handler that needs the typed text, the key or the server's reply.
- Every other parameter is an argument. Pass the arguments with `with`, in the same order: `remove.with(id)`.

Use a component with `${bite.child(view_row.with(id))}`. Connect an event handler with `on:click=${ctx.on(remove.with(id))}`. Blood checks the arguments, and refuses an event handler where a component belongs.

A small piece of HTML that does not need its own updates can be a plain function that returns `View`. Call it directly: `${view_badge(count)}`.

## Where the app starts

`App.parts()` names the first state and the outermost component:

```blood
pub fn TodoApp.parts() -> bite.Program<TodoApp> {
    bite.Program {
        init: TodoApp.new
        view: view.with()
    }
}
```

Two more fields are optional. `boot` names an event handler that runs once when the app opens. `url_changed` names an event handler that runs when the app opens and each time its URL changes: links inside the app, Back and Forward, `ctx.navigate()`, and `ctx.replace_url()`. See [Program, components & event handlers](/docs/reference/ui).

Bite connects the marked functions to your app each time `bite dev` or `bite build` runs. You never list them. After you add, rename or remove a marked function, run `bite build` once before a plain `blood check` or `blood test`, or keep `bite dev` running.

## Template syntax and directives

`bite.html"""..."""` compiles static HTML once into a cloneable browser template and patches only dynamic `${...}` holes:

| Syntax | Purpose | Example |
|---|---|---|
| `${text}` | Escaped text content | `<span>${title}</span>` |
| `attr=${val}` | Dynamic attribute (`bool` toggles presence) | `href=${url}`, `disabled=${busy}` |
| `class:name=${bool}` | Toggle one CSS class | `class:active=${selected}` |
| `style:prop=${val}` | Set or remove one CSS property | `style:width=${"${pct}%"}` |
| `prop:name=${val}` | Set live DOM property (`value`, `checked`, `disabled`) | `prop:value=${draft}` |
| `on:event=${handler}` | Delegated browser event listener | `on:click=${ctx.on(save.with())}` |
| `${dom_ref}` | Bind a `DomRef` or `DomRef.attach(...)` on an element | `<input ${app.input_ref}>` |
| `${bite.raw_html(s)}` | Insert trusted pre-sanitized HTML | `${bite.raw_html(rendered)}` |

> **Important:** Interpolate the entire attribute value (`href=${"/item/${id}"}`), never part of a quoted string (`href="/item/${id}"`). Both `host/bite.js` and `bite.render_html` reject partial attribute interpolations.

## Rendering lists

Bite gives you two list primitives so you can pick the ownership model you need:

- `bite.for_each` — **Keyed child owners** (best for dynamic lists, tables, and reorderable boards). Uses a Longest Increasing Subsequence (LIS) algorithm to perform the minimum number of DOM moves.
- `bite.for_each_view` — **Inline `ViewList`** without child owners (best for small static or SSR lists where parent-level updates are cheaper than per-item owners).

## Mounting single children and portals

- Use `bite.child` to show one component with its own reactive tracking and `Local<T>` state.
- Use `bite.portal` to show a component in another DOM container (such as `"body"` for modals, popovers, and tooltips) while keeping logical parent disposal and `Loading` and `Errored` coordination.
- Return `bite.none()` for an empty `View`, and `bite.empty()` for an empty `Hole` inside an interpolation.
