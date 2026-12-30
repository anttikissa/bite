# bite.each_view

Maps a slice of items into a flat `ViewList` of inline `View` fragments without creating separate child component owners.

> **Compared to Solid 2 and React:**
> - Useful for lightweight inline markup (badges, `<option>` elements, static lists, and pure SSR pages rendered with `bite.render_html`).
> - Unlike `bite.each`, `bite.each_view` does not create independent reactive owners or `Local<T>` scopes; updates rerun the enclosing owner.

## Type signature

```blood
pub struct ViewList { pub items: Vec<View> }

pub fn each_view<T>(xs: [T], item: T -> View) -> ViewList
```

## Parameters

- `xs: [T]` — slice or `Vec<T>` of values to render.
- `item: T -> View` — returns a `View` (from `bite.html` or `bite.none()`) for each item.

## Return value

Returns a `ViewList` that implements `IntoHole` and flattens directly into sibling DOM nodes with no wrapper element.

## Example

```blood
let tabs: Vec<str> = ["All", "Active", "Done"]
bite.html"""
<nav class="tabs">
  ${bite.each_view(tabs, { name =>
      bite.html"<button class='tab'>${name}</button>"
  })}
</nav>
"""
```

## When to prefer `bite.each_view` vs `bite.each`

- Use `bite.each_view` for small lists (< ~30 items), `<select>` options, and all stateless SSR views rendered by `bite.render_html`.
- Use `bite.each` for dynamic, filterable, reorderable, or large interactive lists backed by `Store<T>`.

## Related

- `bite.each`, `bite.index`, `bite.repeat`, `bite.html`, `bite.render_html`
