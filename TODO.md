# TODO

## Code splitting

Postponed on December 31, 2026. For now, use `[apps.<name>]` in `bite.toml` for parts of a site that share little state.

What we know:

- Each app contains its own copy of Bite and has its own memory. Apps can share state only through the URL, browser storage or a server.
- We ported three pages of [Conduit](https://github.com/solidjs/solid-realworld) as a test. Brotli sizes of the WASM files on Blood `0.0.28`:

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
- [ ] Add a code splitting example. Conduit fits as two apps: Home and Article for readers, Editor for writers. An app with a large, rarely used part would show a bigger saving.
