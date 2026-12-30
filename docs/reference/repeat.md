# bite.repeat

Mounts `n` positional child component owners indexed from `0u64` to `n - 1` without allocating an intermediate `Vec`.

> **Compared to Solid 2:**
> - [Solid `<Repeat>`](https://docs.solidjs.com/reference/solid-js/components-jsx/repeat): direct equivalent for count-driven repetition such as spreadsheet rows, pagination buttons, loading skeletons, and fixed grids.

## Type signature

```blood
pub fn repeat<N: bind.Pack>(n: u64, item: u64 -> N) -> Hole
```

## Parameters

- `n: u64` — number of child owners to mount (`0..n`).
- `item: u64 -> N` — receives the 0-based index `i` and returns the child `Node` to mount.

## Example

```blood
// Render a 20-row spreadsheet body without allocating a temporary index Vec:
bite.html"""
<tbody>
  ${bite.repeat(20u64, { row => Node.GridRow { row } })}
</tbody>
"""
```

## Caveats

- Owners are positional (`keyed: false`): growing `n` appends new owners, and shrinking `n` disposes trailing owners.
- Requires `bite.render_app` for server-side rendering (not stateless `bite.render_html`).

## Related

- `bite.each`, `bite.index`, `bite.each_view`, `bite.child`
