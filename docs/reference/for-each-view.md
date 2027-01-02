# bite.for_each_view

Maps a slice of items into a flat `ViewList` of inline `View` fragments without creating separate child component owners.

> **Compared to Solid 2 and React:**
> - Useful for lightweight inline markup (badges, `<option>` elements, static lists, and pure SSR pages rendered with `bite.render_html`).
> - Unlike `bite.for_each`, `bite.for_each_view` does not create independent reactive owners or `Local<T>` scopes; updates rerun the enclosing owner.

## Type signature

```blood
pub struct ViewList { pub items: Vec<View> }

pub fn for_each_view<T>(xs: [T], item: T -> View) -> ViewList
```

## Parameters

- `xs: [T]` — slice or `Vec<T>` of values to render.
- `item: T -> View` — returns a `View` (from `bite.html` or `bite.none()`) for each item.

## Return value

Returns a `ViewList` that implements `IntoHole` and flattens directly into sibling DOM nodes with no wrapper element.

## Example

In `.blh`, write an inline `<for>` loop. If the component reads the list from a signal, Bite updates the list when that signal changes:

```html
<nav class="tabs">
  <for name in app.tabs.get()>
    <button class="tab">{name}</button>
  </for>
</nav>
```

In plain `.blood`, pass the list to `bite.for_each_view`:

```blood
let tabs = app.tabs.get(mut ctx)
bite.html"""
<nav class="tabs">
  ${bite.for_each_view(tabs, { name =>
      bite.html"<button class='tab'>${name}</button>"
  })}
</nav>
"""
```

## When to prefer `bite.for_each_view` vs `bite.for_each`

- Use `bite.for_each_view` for small lists (< ~30 items), `<select>` options, and all stateless SSR views rendered by `bite.render_html`.
- Use `bite.for_each` for dynamic, filterable, reorderable, or large interactive lists backed by `Collection<T>`.

## Related

- `bite.for_each`, `bite.html`, `bite.render_html`
