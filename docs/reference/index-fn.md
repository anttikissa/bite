# bite.index

Renders a positional (unkeyed) list of child component owners keyed by array index (`0, 1, 2, ...`). Existing owners stay fixed in place while their props update when values change at each index.

> **Compared to Solid 2:**
> - [Solid `<Index>`](https://docs.solidjs.com/reference/solid-js/components-jsx/index): exact equivalent. Use `bite.index` when items are primitive values (like editable strings in an array) without stable record IDs, and use `bite.each` when rows have stable `u64` IDs or can reorder.

## Type signature

```blood
pub fn index<T, N: bind.Pack>(xs: [T], item: (u64, T) -> N) -> Hole
```

## Parameters

- `xs: [T]` — slice or `Vec<T>` of items.
- `item: (u64, T) -> N` — receives `(idx, value)` and returns the child `Node` to mount at slot `idx`.

## Return value

Returns a `Hole` (`Hole.Kids` with `keyed: false`) for interpolation inside `bite.html`.

## Example

```blood
let tags: Vec<str> = a.tags.get(mut cx)
bite.html"""
<div class="tags">
  ${bite.index(tags, { idx, label => Node.TagInput { idx, label: label.clone() } })}
</div>
"""
```

## When to use `bite.index` vs `bite.each`

| Situation | Use |
|---|---|
| Items have stable `u64` IDs (records, rows, cards, messages) | `bite.each` |
| Items are primitives edited in place by slot index | `bite.index` |
| You only have a count `n` and no slice | `bite.repeat` |
| Small inline fragments or stateless SSR (`bite.render_html`) | `bite.each_view` |

## Related

- `bite.each`, `bite.repeat`, `bite.each_view`, `bite.child`
