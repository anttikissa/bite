# Blood HTML (`.blh`) - Specification 0.1

A Blood HTML (`.blh`) file is ordinary Blood code that lets you write real HTML directly as a `bite.View` expression. The Bite compiler lowers each `.blh` file into standard `.blood` code using precomputed `bite.static_builder(...)` calls, with zero JavaScript toolchain and full parity between browser WebAssembly and server-side rendering.

## 1. Goals

- **HTML, not XML.** Void elements (`<input>`, `<br>`, `<img>`, `<hr>`, etc.) need no `/>`. Non-void self-closing HTML tags (`<div/>`) are a compile error. Foreign content (`<svg>`, `<math>`) preserves exact casing and allows self-closing elements (`<path ... />`).
- **Standard HTML/DOM names.** Write `class`, `for`, `autocomplete`, `tabindex`, `aria-*`, `data-*`, `popovertarget`, and `viewBox`. React renames (`className`, `htmlFor`, `onClick`) are rejected with a clear hint.
- **Native Blood expressions and tag control flow.** Use `<if>`, `<else if>`, `<else>`, `<match>`/`<case>`, and `<for>` in markup, with `(...)` for grouping compound expressions and `{...}` for interpolating values.
- **Real components with children.** Write `<TodoRow {id} />` and `<Dialog title="Confirm">...</Dialog>` without `.with(...)` boilerplate.
- **Precomputed static templates.** Static HTML chunks and their 64-bit FNV-1a template IDs are computed at compile time, removing per-render string assembly and runtime byte hashing.
- **Exact 1-to-1 line numbers.** Generated `.blood` files keep every source token on its original line number, and Bite rewrites generated paths back to `.blh` in build diagnostics.

## 2. Disambiguating `<` from Blood

A `<` begins markup only when:

1. The preceding Blood token leaves the parser in expression-start position (`=`, `(`, `[`, `{`, `,`, `;`, `:`, `=>`, `??`, `return`, `else`, `break`, `yield`, `in`, `move`, `mut`) OR at the start of a new line directly inside a `{ ... }` block, **and**
2. `<` is immediately followed (with no space) by `>` (fragment `<>`) or an ASCII tag name (`[a-zA-Z][a-zA-Z0-9_.-]*`) followed by whitespace, `>`, or `/`.

Ordinary Blood generics and comparisons stay untouched: `Vec<u64>`, `a < b`, `a <= b`, `a << 1`.

## 3. Values and Attributes

- **Text and unquoted attributes:** `{expr}` interpolates a Blood expression (`<span>{title}</span>`, `data-id={id}`). Escape literal braces with `\{` and `\}`.
- **Raw HTML:** `{@html expr}` inserts trusted pre-sanitized HTML (lowers to `bite.raw_html(expr)`).
- **Quoted attributes:** `"..."` and `'...'` stay literal HTML (safe for JSON like `data-cfg='{"a":1}'`). Use Blood's `"${expr}"` interpolation inside quotes (`href="/users/${id}"`, `value="${prio}"`); escape a literal `$` with `$$`.
- **HTML comments:** `<!-- ... -->` is stripped at compile time while preserving newlines.
- **Auto-properties:** Dynamic `value` on `<input>`, `<textarea>`, and `<select>`, and dynamic `checked` / `indeterminate` on `<input>`, automatically bind the live DOM property (`prop:*`). Use `attr:value={...}` to force an HTML attribute, and `prop:name={...}` for any other property.
- **Enumerated booleans:** Dynamic `aria-*`, `draggable`, `spellcheck`, and `contenteditable` use `bite.enum_attr(...)`, serializing `bool` as `"true"` / `"false"` instead of toggling attribute presence.
- **Directives and refs:** Keep `class:name={cond}`, `style:prop={val}`, `on:event={handler}`, `ref={dom_ref}`, and `attach={dom_ref.attach(...)}`.
- **Signals:** On a typed parameter's direct `bite.Signal<T>` field declared in the same package, `app.count.get()` reads the value and `app.count.set(value)` updates it. A component or memo tracks its reads. A handler reads the current value. Bite supplies the context in marked components and event handlers. In helpers, declare a `mut ctx: bite.Cx` parameter. Explicit calls with `mut ctx` remain valid.
- **Events:** `on:click={save}` and `on:click={remove.with(id)}` bind marked event handlers to the component's context. A helper must have one `bite.Cx` parameter. Explicit bindings and expressions that return a handler keep their meaning. Every `on:*` value goes through `bite.event_hole`, so other types are compile errors.
- **Fragments:** Use `<>...</>` when returning multiple root siblings from a value expression. Adjacent root elements in a block tail merge automatically.

## 4. Control-Flow Tags

Inside control tags, you are already writing Blood. Single unspaced expressions (`enabled`, `!done`, `xs.is_empty()`) work bare; compound expressions use normal `(...)` grouping so spaces and `>` never clash with tag syntax.

### 4.1 `<if>`, `<else if>`, `<else>`

```html
<if editing>
  <form class="edit" on:submit={save_title.with(id)}>
    <input type="text" value={draft}>
  </form>
</if>
<else if (col > 0u32)>
  <button type="button">{title}</button>
</else>
<else>
  <span>{title}</span>
</else>
```

- An omitted `<else>` lowers to `else { bite.none() }`.
- Unparenthesized multi-token conditions or comparisons (`<if a > b>`, `<if a == b>`) are rejected with the corrected tag in the message, such as `<if (a > b)>`. A `>` in the body text is allowed.
- HTML nesting checks continue through `<if>`, `<case>`, and inline `<for>`.

### 4.2 `<match>` and `<case>`

```html
<match result>
  <case .Ok(v)><span>{v}</span></case>
  <case .Err(msg)><span class="err">{msg}</span></case>
  <case x if (x > 0)><span>positive</span></case>
  <case _><span>other</span></case>
</match>
```

`<case ...>` reads a Blood pattern directly (supporting `.Variant(...)`, struct patterns, `|`, `_`, and guards with parenthesized `>`). An unparenthesized `<case n if n > 99>` is rejected with the corrected tag in the message.

### 4.3 `<for>` (Inline and Keyed)

- **Inline list (`bite.view_list`):** compiles to a direct Blood `for` loop, so the body can read signals, bind handlers, and call methods such as `app.menu.of(mut ctx)`:
  ```html
  <for p in prios>
    <option value={p.0}>{p.1}</option>
  </for>
  ```
- **Keyed component list (`bite.keyed_list`):** mounts one independent `@derive(bite.Component)` owner per `u64` key with LIS DOM moves, supporting both leaf and slotted components:
  ```html
  <for id in sum.visible key id>
    <TodoRow {id} />
  </for>
  ```
  The body is one component tag or one component call in braces, such as `{TodoRow.with(id)}`. Writing plain HTML inside a keyed `<for ... key ...>` is a compile error.

## 5. Conditional Attributes and Directives Inside Opening Tags

`<if>`, `<else if>`, `<else>`, and `<match>`/`<case>` work directly inside HTML and SVG opening tags:

```html
<button type="button" class="Action"
  <if busy>
    disabled aria-busy="true" class:loading
  </if>
  <else if active>
    aria-busy="false" class:active on:click={run}
  </else>
  <else>
    aria-busy="false" class:inactive
  </else>
>{label}</button>
```

- Every distinct target allocates one fixed static hole on the element; mutually exclusive branches share the same slot.
- Absent branch defaults: `bite.empty()` for ordinary attributes, `data-*`, `aria-*`, `style:*`, `ref`, and `attach`; `false` for `class:*`; `bite.event_off()` for `on:*` (which explicitly deactivates the slot on first mount so inactive elements never swallow ancestor clicks or routing).
- Conditional `prop:*` must be assigned on every branch.
- Duplicate targets on one execution path, mixing dynamic `class`/`style` with `class:*`/`style:*`, and `<for>` inside opening tags are compile errors.

## 6. Component Tags and Live Children

Any `@derive(bite.Component)` function gets a generated `<Name>Props` struct and `<Name>.tag(...)` adapter. PascalCase tags invoke it directly:

- **Leaf component:** `<TodoRow {id} />` lowers to `TodoRow.tag(TodoRowProps { id })`.
- **Component with children:** declare `children: bite.View` on the component function:
  ```blood
  @derive(bite.Component)
  fn Dialog(app: App, title: str, children: bite.View) -> bite.View {
      <section class="Dialog">
        <h2>{title}</h2>
        <div class="body">{children}</div>
      </section>
  }
  ```
  Call it as:
  ```html
  <Dialog title="Confirm">
    <h1>Delete item?</h1>
    <CustomButton label="Delete" active busy={false} />
  </Dialog>
  ```
- Props support `name={expr}`, `{name}` shorthand, `name="str"`, `name="hi ${x}"`, bare boolean `active` (`true`), and conditional `<if>`/`<match>` props (setting the same prop names on every branch).
- **Flat view invariant:** `children: bite.View` is kept out of packed `ComponentCall` bytes and stored contiguously inside the enclosing flat `View` buffer until mounted onto the child owner. Parent event handlers, reactive reads, and `Loading`/`Errored` boundaries inside `children` retain their originating parent owner while the wrapper component keeps its own `Local<T>` state.

## 7. Direct-to-Bytes SSR (`bite.HtmlOut`) and `@blh_stream`

- **Signature-driven SSR:** Any `.blh` function declaring a `mut <name>: bite.HtmlOut` parameter compiles markup directly to coalesced `bite.HtmlOut.lit`, `HtmlOut.text`, `HtmlOut.attr`, `HtmlOut.url_attr`, `HtmlOut.enum_attr`, `HtmlOut.raw`, and native Blood `for`/`if`/`match` control flow, with zero `View` or `Hole` allocations.
- **Helper calls:** Child `{expr}` expressions that pass `mut <out>` or call `<out>.<method>(...)` emit directly as statements rather than `HtmlOut.text`.
- **Shared templates:** `@blh_stream(stream_name)` above a stateless `-> bite.View` function keeps the `View` function unchanged in `dist/blh/<stem>.blood` (+0 B client WASM) and emits a 1-to-1 line-aligned `stream_name(mut _blh_out: bite.HtmlOut, ...)` companion in `dist/blh/<stem>__ssr.blood`. Same-file calls to other `@blh_stream` helpers rewrite to direct `HtmlOut` calls, and `bite.none()` lowers to `{}` in SSR mode.
- **Compile-time parity & safety:** Direct SSR enforces the exact same escaping, URL validation, blocked dynamic attributes (`on*`, `srcdoc`), ARIA boolean rules, class/style merging, and form-control rules as `bite.render_html`, while rejecting interactive constructs (`on:*`, `ref`, `attach`, keyed `<for>`, stateful `<Component />`) at compile time.

## 8. Build Integration

- Bite compiles `<pkg>/.../*.blh` into `<pkg>/dist/blh/<encoded>.blood` (and `<encoded>__ssr.blood` when `@blh_stream` is present, both gitignored) before dispatch generation and Blood builds. `<encoded>` replaces `/` with `__`. Two files with the same generated name stop the build.
- Diagnostics from generated `dist/blh/*.blood` and `dist/blh/*__ssr.blood` files rewrite back to the original `.blh` file and line number.
- Entry tracing discovers `.blh` files and pairs `<Name>.blh` with `<Name>.css` automatically.
- Dev mode watches `.blh` files and sibling `.css` files for hot reload.
