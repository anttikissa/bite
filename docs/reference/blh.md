# Blood HTML (`.blh`) Reference

**Blood + HTML > JS + XML**

Blood HTML (`.blh`) is Bite's answer to JSX. A `.blh` file is ordinary Blood code that lets you write real HTML markup and PascalCase components directly in expression position, compiled by `bite dev`, `bite check`, and `bite build` into precomputed `bite.static_builder(...)` calls with 1-to-1 line preservation.

If you know JSX, the mental model is the same: functions return UI, `{expr}` interpolates values, `<>...</>` groups siblings, and `<Dialog title="Hi">...</Dialog>` passes typed props and `children`. The difference is that `.blh` builds on HTML and Blood instead of XML and JavaScript. You can mix `.blh` and plain `.blood` files freely in the same package.

## JSX vs Blood HTML

| Feature | JSX | Blood HTML (`.blh`) |
|---|---|---|
| Base grammar | XML inside JavaScript/TypeScript | HTML inside Blood |
| Void elements | Must self-close (`<input />`, `<br />`) | Need no `/>` (`<input>`, `<br>`) |
| Non-void self-closing | Allowed (`<div />`) | Compile error (write `<div></div>`; SVG/MathML allow `/>`) |
| Attribute names | React uses `className` and `htmlFor` | Standard HTML (`class`, `for`, `tabindex`); `className` and `htmlFor` fail at compile time |
| Attribute interpolation | JS expression in braces (`href={"/users/" + id}`) | Direct interpolation in quotes (`href="/users/${id}"`) |
| Event handlers | React uses `onClick={fn}` | `on:click={save}` or `on:click={remove.with(id)}` (`onClick` fails at compile time) |
| Conditionals & lists | Ternaries, `&&`, `.map()`, or wrapper components | `<if>` / `<else>`, exhaustive `<match>` / `<case>`, and `<for>` |
| Conditional attributes | Per-attribute ternaries or `{...props}` spreads | `<if>` and `<match>` inside opening tags |
| Components & props | `<TodoRow id={id} />`, `<Dialog>...</Dialog>` | `<TodoRow {id} />` shorthand, `<Dialog>...</Dialog>` with typed `children: bite.View` |
| Comments & whitespace | `{/* comment */}`; line breaks need `{" "}` | `<!-- comment -->`; HTML whitespace preserved |
| Invalid HTML nesting | Not checked by JSX syntax | Caught at compile time |
| Raw HTML | `dangerouslySetInnerHTML` in React | `{@html expr}` |

## HTML rules (not XML)

- **Void elements** need no self-closing slash: `<input type="text">`, `<br>`, `<hr>`, `<img src={url} alt={alt}>`.
- **Non-void elements** must have a closing tag (`<div></div>`). Self-closing `<div />` is a compile error.
- **Foreign elements** (`<svg>`, `<math>`) preserve exact attribute casing (`viewBox`, `preserveAspectRatio`) and allow self-closing tags like `<path d="..." />`.
- **Real HTML/DOM attribute names:** Use `class`, `for`, `tabindex`, `autocomplete`, `readonly`, `stroke-width`. React renames (`className`, `htmlFor`, `onClick`) are rejected at compile time with a helpful correction.
- **Comments:** Standard HTML comments `<!-- ... -->` are stripped at compile time while preserving line numbers.
- **Whitespace:** Preserved verbatim like HTML — no `{" "}` hacks.
- **Invalid nesting caught early:** Nested `<button>`, nested `<a>`, block elements inside `<p>`, and duplicate attributes fail at compile time instead of letting the browser silently repair the DOM. The nesting checks also look through `<if>`, `<case>`, and `<for>`.

## Expressions and interpolation

| Syntax | Meaning | Example |
|---|---|---|
| `{expr}` | Escaped text or child `View` / `Hole` | `<span>{app.count.get()}</span>` |
| `{@html expr}` | Trusted raw HTML (`bite.raw_html(expr)`) | `<div class="md">{@html rendered}</div>` |
| `attr={expr}` | Dynamic HTML attribute | `<a href={url}>Open</a>` |
| `attr="...${expr}..."` | Partial string interpolation inside a quoted attribute | `<a href="/users/${id}">Profile</a>` |
| `\{` / `\}` | Literal braces in HTML text | `<code>\{key\}</code>` |
| `<>...</>` | Explicit multi-root fragment (bare sibling tags also work at block tail) | `<><h1>A</h1><p>B</p></>` |

### Attribute and property semantics

| Syntax | Behavior |
|---|---|
| `disabled={flag}`, `hidden={flag}` | Boolean HTML attributes toggle presence. |
| `aria-*={flag}`, `draggable={flag}`, `spellcheck={flag}`, `contenteditable={flag}` | Enumerated attributes serialize `bool` as `"true"` / `"false"` (and still accept `str` or `Option<T>`). |
| `value={x}`, `checked={x}`, `indeterminate={x}` on `<input>`, `<textarea>`, `<select>` | Automatically sets the live DOM property (`prop:*`). Use `attr:value={x}` to write the raw HTML attribute instead. |
| `prop:name={expr}` | Explicitly sets a live DOM property. |
| `class:name={bool}` | Toggles one CSS class without clobbering static `class="..."`. |
| `style:prop={val}` | Sets or removes one CSS style property. |
| `on:event={handler}` | Attaches a delegated browser event handler. Other values, such as text or numbers, are compile errors. |
| `ref={dom_ref}` / `attach={dom_ref.attach(...)}` | Binds a `DomRef` or JS attachment. |

## Signals

Read a signal in a Blood expression or in markup. Both `let count = app.count.get()` and `<span>{app.count.get()}</span>` make the component update when the count changes.

In an event handler, `app.count.set(app.count.get() + 1)` reads the current value and adds one. Changes to the count do not run the handler again.

Use these calls on a direct `bite.Signal<T>` field of a typed parameter such as `app: App`. See [Signal](/docs/reference/signal) for helpers, nested fields, and plain `.blood` files.

## Event handlers

Use `on:click={reset}` for a function marked with `@derive(bite.EventHandler)`. Use `on:click={remove.with(item.id)}` to save the current ID when Bite renders the button. The click runs `remove` with that ID. If the handler declares `ev: bite.Event`, Bite also passes the event. Omit `ev` and `ctx` from the handler when you do not use them.

Bite supplies the context in a marked component. A plain helper that binds a marked handler needs one `bite.Cx` parameter. If you already have a `bite.Handler`, pass it directly. Ordinary function calls still run during rendering.

> **Watch out for nested callbacks.** If the enclosing function takes `ctx` and a callback receives `rctx`, `on:click={retry}` still uses `ctx`. To bind the button to the callback's context, name it explicitly:

```html
{errored.show(mut ctx, body, { msg, mut rctx =>
    <div>{msg}<button type="button" on:click={rctx.on(retry.with())}>Retry</button></div>
})}
```

## Control-flow tags

Control-flow tags work in markup body position and compile directly to native Blood control flow. Single-atom expressions (`enabled`, `!empty`, `user.active`, `xs.is_empty()`) need no parentheses; wrap compound expressions and comparisons in parentheses (`(count > 0)`, `(x is .Some(v))`). If you forget them, the error shows the corrected tag, such as `<if (count > 0)>`. Text inside the tag can contain `>`.

### `<if>`, `<else if>`, `<else>`

```html
<if loading>
  <p>Loading...</p>
</if>
<else if (count > 0)>
  <p>{count} items</p>
</else>
<else>
  <p>Empty</p>
</else>
```

When `<else>` is omitted, the false branch renders `bite.none()`.

### `<match>` and `<case>`

```html
<match count>
  <case 0>No apples</case>
  <case 1>One apple</case>
  <case n if (n > 99)>99+ apples</case>
  <case n>{n} apples</case>
</match>
```

Supports full Blood pattern matching, bindings, and `if (...)` guards with Blood's exhaustiveness checking. Put a guard that compares values in parentheses.

### `<for>` (inline and keyed)

**Inline list** (no per-item component owners; allows arbitrary markup and `mut ctx`):

```html
<for opt in options>
  <option value={opt.value}>{opt.label}</option>
</for>
```

**Keyed component list** (mounts keyed component owners with LIS minimal moves and cross-list adoption):

```html
<for id in ids key id>
  <TodoRow {id} />
</for>
```

Keyed `<for ... key k>` requires a `u64` key expression. Its direct body is one component tag (leaf or slotted), or one component call in braces. Use braces when Blood code must choose or build the call:

```html
<for id in ids key id>
  {TodoRow.with(id)}
</for>
```

### Local variables inside a body

To name a value inside `<for>`, `<if>`, `<else>`, or `<case>`, write a Blood block in double braces. Put the `let` lines first and the markup last:

```html
<for photo in photos> {{
  let url = "/thumb/${photo.id}"
  let caption = if photo.alt.is_empty() { photo.name } else { photo.alt }
  <figure>
    <img src={url} alt={caption}>
    <figcaption>{caption}</figcaption>
  </figure>
}} </for>
```

The outer braces insert a Blood expression. The inner braces make that expression a block. Each variable exists only inside its block, and each loop item gets its own copy. Double braces work the same way in `bite.View` and `bite.HtmlOut` functions.

A keyed `<for ... key k>` accepts only one component, so put its local variables inside that component.

## Component tags and `children`

Any `@derive(bite.Component)` function with a PascalCase name can be invoked as a tag. Bite's deriver automatically generates `{Name}Props` and `{Name}.tag(...)` so Blood checks prop names, types, and missing required props at compile time.

```html
// Self-closing leaf component with shorthand `{id}` (= `id={id}`)
<TodoRow {id} />

// Paired component passing live `children: bite.View`
<Dialog title="Confirm delete" open={show_modal}>
  <p>Delete {item_name}?</p>
  <CustomButton label="Confirm" active />
</Dialog>
```

Declare `children: bite.View` on any `@derive(bite.Component)` function to receive body markup:

```html
@derive(bite.Component)
fn Dialog(app: App, title: str, open: bool, children: bite.View) -> bite.View {
    <section class="Dialog" hidden={!open}>
      <h2>{title}</h2>
      <div class="body">{children}</div>
    </section>
}
```

- Bare prop names (`active`) pass `true`.
- Shorthand `{id}` passes `id: id`.
- Omitting `children` on a self-closing tag is only allowed when the component does not declare `children: bite.View`.
- Plain view helpers (functions without `@derive(bite.Component)`) stay explicit Blood calls: `{view_header(count)}`.

## Conditional attributes and directives inside opening tags

`<if>`, `<else if>`, `<else>`, and `<match>` / `<case>` also work directly inside HTML opening tags and component opening tags:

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

- Every opening tag keeps **one fixed static template** regardless of which branch executes — toggling attributes never remounts the element.
- Mutually exclusive branches share the same slot. Conflicting writers in the same path fail at compile time.
- Omitting `on:*` on the active branch emits an explicit inactive marker (`Hole.EventOff`), so clicks bubble cleanly to parent handlers and links.
- `<for>` is rejected inside opening tags because attribute slots must be statically bounded.
- On PascalCase component tags, conditional prop branches must assign the same prop names on every branch (use `Option<T>` for optional props).

## Direct-to-bytes SSR (`bite.HtmlOut`) and `@blh_stream`

`.blh` templates also compile directly to server-side HTML byte writers with zero `View` or `Hole` allocations. For HTML that only the server renders, write an `HtmlOut` function. Use `@blh_stream` only when the browser app and the server share the same template.

### Signature-driven `HtmlOut` functions

Any `.blh` function with a `mut <name>: bite.HtmlOut` parameter compiles markup straight into coalesced `bite.HtmlOut` byte writes and native Blood `for`/`if`/`match` loops:

```blood
pub fn write_page(mut out: bite.HtmlOut, title: str, items: [str], body_html: str) {
    out.doctype()
    <html lang="en">
    <head><title>{title}</title></head>
    <body>
      <h1>{title}</h1>
      <ul>
        <for item in items>
          <li>{item}</li>
        </for>
      </ul>
      <article>{@html body_html}</article>
    </body>
    </html>
}
```

- Call helper writers directly inside braces: `{write_header(mut out, title)}` or `{out.head(head)}`.
- Interactive constructs (`on:*`, `ref`, `attach`, keyed `<for ... key ...>`, stateful `<Component />`) are rejected at compile time in `HtmlOut` mode.
- Output is byte-for-byte identical to `bite.render_html` (escaping, URL validation, ARIA booleans, class/style merging, and `<select>`/`<textarea>`/`<input>` values).

### Shared client/server templates (`@blh_stream`)

Add `@blh_stream(stream_name)` above a stateless `-> bite.View` function to emit both:
- the original `-> bite.View` function for browser WASM (+0 B WASM overhead), and
- a 1-to-1 line-aligned `stream_name(mut _blh_out: bite.HtmlOut, ...)` companion in `dist/blh/<file>__ssr.blood`.

```blood
@blh_stream(write_row)
pub fn row_view(id: u64, name: str, active: bool) -> bite.View {
    <tr class:active={active}>
      <td>{id}</td>
      <td>{name}</td>
    </tr>
}
```

Same-file calls to other `@blh_stream` functions (`{row_view(r.id, r.name, r.active)}`) automatically rewrite to direct `write_row(mut _blh_out, ...)` calls in SSR mode. See [Native SSR](/docs/reference/ssr).

## Compilation and diagnostics

- `bite dev`, `bite check`, `bite build`, and `bite --write-dispatch` compile `.blh` files into `<package>/dist/blh/*.blood` (and `*__ssr.blood` for `@blh_stream` files, gitignored automatically). Compiler diagnostics rewrite paths and code excerpts back to the original `.blh` file and source line.
- Generated file names replace `/` with `__`. If two files get the same name, such as `a/b.blh` and `a__b.blh`, the build stops and names both files.
- Each client `.blh` template precomputes its static HTML string and FNV-1a template hash at compile time via `bite.static_builder(html, tid, holes)`.
- For the complete formal grammar and lowering rules, see `docs/BLH_SPEC.md`.
