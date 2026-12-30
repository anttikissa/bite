# bite.child

Mounts a single child component owner (`Node`) at the interpolation position, giving it its own reactive subscription scope and `Local<T>` state.

> **Compared to Solid 2 and React:**
> - Equivalent to rendering `<Sidebar />` as an independent component boundary in Solid or React, rather than inlining a helper function's markup into the parent's tracking scope.

## Type signature

```blood
pub fn child<N: bind.Pack>(n: N) -> Hole
```

## Parameters

- `n: N` — the `Node` variant to mount as a child owner.

## Example

```blood
.Root => {
    bite.html"""
    <div class="Shell">
      ${bite.child(Node.Sidebar)}
      ${bite.child(Node.Feed)}
      ${bite.child(Node.Composer)}
    </div>
    """
}
```

In this example, typing in `Node.Composer` updates only `Composer` — `Root`, `Sidebar`, and `Feed` never rerun.

## Caveats

- If `n`'s packed bytes change (for example `Node.Panel { id: 1 }` -> `Node.Panel { id: 2 }`), the child owner updates in place with the new props.
- Use plain functions returning `View` when you do not need an isolated reactive boundary or `Local<T>` state, and especially inside stateless `bite.render_html` views.

## Related

- `Ui<N>`, `bite.each`, `bite.portal`, `Local<T>`, `Context<T>`
