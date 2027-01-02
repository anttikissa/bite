# Components & Blood HTML (`.blh`)

A Bite component is a Blood function that returns a `View`. An event handler is a function that updates state or runs browser commands. You mark both with `@derive` and write markup in **Blood HTML (`.blh`)**: real HTML tags and PascalCase components directly inside ordinary Blood code.

> **Coming from JSX? Blood + HTML > JS + XML.**
> Blood HTML is Bite's answer to JSX, built on HTML instead of XML. You still write markup inside ordinary functions and pass props and `children` to PascalCase component tags. Unlike JSX, void elements (`<input>`, `<br>`, `<img>`) need no `/>`, HTML comments (`<!-- ... -->`) work, whitespace stays HTML-faithful without `{" "}` hacks, and `<if>`, `<match>`, and `<for>` replace nested ternaries and `.map()` chains. Unlike React JSX, standard HTML attributes (`class`, `for`, `autocomplete`, `tabindex`) work as written. See the [Blood HTML Reference](/docs/reference/blh) for a side-by-side comparison and the full rule set.

## Components and event handlers

```html
// client/components/TodoRow.blh
namespace todo

@derive(bite.EventHandler)
fn toggle(mut app: TodoApp, mut ctx: bite.Cx, id: u64) {
    app.items.modify(mut ctx, id, { mut it => it.done = !it.done })
}

@derive(bite.EventHandler)
fn remove(mut app: TodoApp, mut ctx: bite.Cx, id: u64) {
    app.items.remove(mut ctx, id)
}

@derive(bite.Component)
fn TodoRow(app: TodoApp, mut ctx: bite.Cx, id: u64) -> bite.View {
    let .Some(it) = app.items.get(mut ctx, id) else { return bite.none() }

    <li class="TodoRow" class:done={it.done}>
      <input type="checkbox" checked={it.done} on:change={toggle.with(id)}>
      <span on:click={toggle.with(id)}>{it.text.clone()}</span>
      <button type="button" on:click={remove.with(id)}>x</button>
    </li>
}
```

- The first parameter is your app. Write `mut app` in an event handler.
- Add `mut ctx: bite.Cx` when the function reads state, changes state, or asks the browser for something.
- Add `ev: bite.Event` to an event handler that needs typed text, keys, pointer coordinates, or server replies.
- Every other parameter is a typed prop. Mount a PascalCase component with `<TodoRow {id} />` (shorthand for `<TodoRow id={id} />`).
- Use `on:click={reset}` or pass arguments with `on:click={remove.with(id)}`. Bite uses the component's `bite.Cx` parameter. The handler can omit `ctx` and `ev` if it does not use them.

A small piece of markup that does not need its own reactive owner can be a plain Blood function returning `bite.View`. Call it explicitly inside braces: `{view_header(rem, total)}`.

**A helper shares its caller's subscriptions; a component owns its own.** If a helper reads a signal, a change to that signal reruns the whole caller. The Todo form reads the draft, so it is a component, `<TodoForm />`. As a helper, it would rerun the list on every keystroke.

## Component `children`

Declare `children: bite.View` on any `@derive(bite.Component)` function to accept body markup:

```html
@derive(bite.Component)
fn Dialog(app: App, mut ctx: bite.Cx, title: str, children: bite.View) -> bite.View {
    <section class="Dialog">
      <h2>{title}</h2>
      <div class="body">{children}</div>
    </section>
}
```

Pass children naturally inside a paired tag:

```html
<Dialog title="Deployment Check">
  <p>Ready to publish?</p>
  <ActionButton label="Deploy" active />
</Dialog>
```

`@derive(bite.Component)` generates `{Name}Props` and `{Name}.tag(...)` automatically. Blood rejects missing props, unknown props, and wrong types at compile time.

## Control flow in markup

Use HTML control-flow tags directly inside `.blh` markup:

```html
<h1>
  <match count>
    <case 0>No apples</case>
    <case 1>One apple</case>
    <case n if (n > 99)>99+ apples</case>
    <case n>{n} apples</case>
  </match>
</h1>

<if (count > 0)>
  <button type="button" on:click={reset}>Eat them all</button>
</if>
```

- Single-atom expressions (`enabled`, `!empty`, `ids.is_empty()`) need no parentheses.
- Wrap compound expressions and comparisons in parentheses (`(count > 0)`, `(x is .Some(v))`) so `>` never collides with closing the tag.
- Omitting `<else>` renders nothing (`bite.none()`).

## Conditional attributes and directives inside opening tags

Use `<if>` and `<match>` inside opening tags to toggle attributes, classes, and event handlers without remounting the element:

```html
<button
  type="button"
  class="Action"
  <if busy>disabled aria-busy={true}</if>
  <if active>on:click={run}</if>
  <match tone>
    <case .Calm>data-tone="calm"</case>
    <case .Alert>data-tone="alert" class:urgent={true}</case>
  </match>
>
  {label}
</button>
```

Every branch shares one fixed static template layout. When `active` is false, Bite unbinds the `on:click` slot explicitly so clicks bubble cleanly to parent elements.

## Rendering lists with `<for>`

Bite supports both keyed and inline loops:

- **Keyed component owners** (`<for id in ids key id><TodoRow {id} /></for>`): Best for dynamic lists, tables, and reorderable boards. Uses prefix/suffix trimming, O(1) swap detection, Longest Increasing Subsequence (LIS) minimal DOM moves, and cross-container adoption.
- **Inline markup lists** (`<for p in prios><option value={p.val}>{p.label}</option></for>`): Best for small static lists, options, and inline fragments that do not need per-item owners.

## Template syntax and directives

`.blh` compiles static HTML once at build time into a precomputed template string and hash (`bite.static_builder`), then patches only dynamic holes:

| Syntax | Purpose | Example |
|---|---|---|
| `{text}` | Escaped text or child `View` / `Hole` | `<span>{title}</span>` |
| `{@html s}` | Insert trusted pre-sanitized HTML | `{@html rendered}` |
| `attr={val}` | Dynamic attribute (`bool` toggles presence) | `href={url}`, `disabled={busy}` |
| `attr="...${x}..."` | Interpolated quoted attribute | `href="/users/${id}"` |
| `aria-*={bool}` | Serializes booleans as `"true"` / `"false"` | `aria-expanded={open}` |
| `value={v}`, `checked={b}` | Auto-sets live DOM property on `<input>`, `<textarea>`, `<select>` | `<input value={draft}>` |
| `class:name={bool}` | Toggle one CSS class | `class:active={selected}` |
| `style:prop={val}` | Set or remove one CSS property | `style:width="${pct}%"` |
| `prop:name={val}` | Explicitly set any live DOM property | `prop:indeterminate={mixed}` |
| `on:event={handler}` | Delegated browser event listener | `on:click={save}` |
| `ref={dom_ref}` | Bind a `DomRef` (or `attach={r.attach(...)}`) | `<input ref={app.input_ref}>` |

Plain `.blood` files can still use `bite.html"""..."""` whenever you prefer an inline Blood string interpolator without `.blh`. See [bite.html & Directives](/docs/reference/html).

## Where the app starts

`App.parts()` names the initial state and outermost component:

```blood
pub fn TodoApp.parts() -> bite.Program<TodoApp> {
    bite.Program {
        init: TodoApp.new
        view: view.with()
    }
}
```

Two more fields are optional: `boot` names an event handler that runs once when the app opens, and `url_changed` runs on open and whenever the URL changes. See [Program, components & event handlers](/docs/reference/ui).

`bite dev`, `bite check`, and `bite build` compile `.blh` files and connect all marked functions automatically. Run `bite check` to typecheck your app and `.blh` templates without building binaries, or run it before a plain `blood test` after adding, renaming, or removing a marked function or `.blh` file.

## Mounting portals

Use `{bite.portal("body", Menu.with(id))}` to render a child component into another DOM container (such as `"body"` for modals, popovers, and tooltips) while keeping logical parent disposal and `Loading` / `Errored` coordination.
