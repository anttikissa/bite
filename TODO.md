# TODO

## Make downloads smaller

Version 0.0.30.5 made components and actions plain functions. Compared with 0.0.30.4, the WASM downloads of Kanban, Sheet, Sigma and Bite-106 are 1.4-3.8% larger in 0.0.30.6, and their total CPU time is 0.4-2.2% higher.

- [ ] Cart's total download is 4.95% larger, just below our 5% limit. Every app contains the code for layout measurements, network replies and URL changes, even when it does not use them. Leaving it out made Cart's WASM 4.7% smaller in a test. The build must know for certain that an app does not use a feature before it leaves the code out.

## Code splitting

Today a site can be split into separate apps with `[apps.<name>]` in `bite.toml`. `examples/conduit` shows how. The next step is to split one app into parts that share memory.

What we know:

- Each app contains its own copy of Bite and has its own memory. Apps can share state only through the URL, browser storage or a server.
- Brotli sizes of Conduit's WASM files on Blood `0.0.28`:

  | Build | Size |
  |---|---|
  | Home | 59 KB |
  | Article | 62 KB |
  | Editor | 63 KB |
  | All three pages in one app | 71 KB |

  One app is smaller as soon as a visitor opens a second page.
- [Leptos](https://book.leptos.dev/deployment/binary_size.html) and [Dioxus](https://dioxuslabs.com/blog/release-070/) cut one compiled app into several WASM files.

To do:

- [ ] Test whether Binaryen's `wasm-split` can cut a Blood build, and whether signals and collections stay shared between the parts.
- [ ] If it works, allow imports in the extra parts. The build check rejects all WASM imports today.
- [ ] Download a part before Bite opens the page that needs it. `wasm-split` cannot wait for a download in the middle of a call.

## Cross-package hot reload

Today `bite dev` watches only the `.blood` files inside the current package's own source folder. Editing `pkg/bite` or shared code in a sibling package while running `bite dev` on the main site (`bite.kissa.dev`) or inside an example such as `examples/snack` does not trigger a rebuild or reload.

- [ ] Read local path and workspace dependencies from `package.blood` and `workspace.blood` in Bite's file watcher, and include their reachable source files in the watch set.
- [ ] Remove the main site server's manual `shared_watch_dirs` workaround for `pkg/bite` in `server/main.blood` once automatic watching covers it.

## Real-world app benchmarks

- [ ] Build matching React and Solid 2 ports of Snack (`examples/snack`) and compare real-world transfer size, browser tab RAM, startup/interaction speed, and developer/agent ergonomics against Bite.
