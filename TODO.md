# TODO

## Catch up with the speed and size of 0.0.30.4

Version 0.0.30.5 made components and actions plain functions. Compared with the old style, CPU time grew by 1-3% in total in Kanban, Sheet, Sigma and Bite-106, and their WASM downloads grew by 1.5-3.0%.

- [ ] Kanban's "Move to top" takes 7.1% more CPU time (44.6 us instead of 41.8 us). It is the only measured action above our 5% limit.
- [ ] Cart's total download grew by 4.8%, close to our 5% limit. Every app contains the code for layout measurements, network replies and URL changes, even when it does not use them.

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
