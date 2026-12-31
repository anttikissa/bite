# Conduit

A small blog that shows how to split a site into several Bite apps. It is a port of three pages of [Conduit for Solid](https://github.com/solidjs/solid-realworld) by Ryan Carniato (MIT). Login, profiles, comments and favorites are left out, and there is no server.

Run it with `bite dev` in this folder, or open the [live version](https://bite.kissa.dev/conduit).

## How the split works

`bite.toml` can declare more than one app. Each app has its own entry point, address, WASM file and CSS:

| App | Address | Contains |
|---|---|---|
| `home` | `/` | Article list and tag filter |
| `article` | `/article/<slug>` | Article page and Markdown renderer |
| `editor` | `/editor`, `/editor/<slug>` | Form that writes and edits articles |

A link inside one app does not reload the page. A link to another app loads a new page.

## Know the cost

These are separate apps, not parts of one app:

- **Each app has its own memory.** Signals and collections do not move from one app to another.
- **Each app contains everything it needs**, including its own copy of Bite. A visitor who opens several apps downloads that code again for each one.

Brotli sizes of the WASM files with Blood 0.0.28:

| Visitor opens | Three apps | One app |
|---|---|---|
| Home | **59 KB** | 71 KB |
| Home, then an article | 121 KB | **71 KB** |

For an app as small as this one, a single app is the better choice. Split when a part is large and most visitors never open it.

## How the apps share data

When a visitor goes from one app to another, the browser closes the first app before it starts the second. Pass data through something that stays:

- **The address**, for small values. Conduit puts the article's name there.
- **`localStorage`**, for data that belongs to this browser. Conduit keeps saved articles there. Use IndexedDB for large or binary data.
- **A server**, for data that belongs to a user or must be safe.

Another tab can change stored data at any time. The editor reads the saved articles again just before it saves.

Messages, such as `BroadcastChannel`, reach only apps that are open at the same time, for example in two tabs. They cannot carry data to the next page. Bite has no built-in call for them, so use your app's own JavaScript file.

## Put an admin app behind a login

This is where separate apps help most. Give the admin tool its own app at `/admin`, and let the server decide who can open it. Visitors who are not allowed cannot download its page or its WASM. See [Project shapes](https://bite.kissa.dev/docs/project-shapes).

## What comes next

We want to split one app into parts that load when needed and share memory. That is not simple with WebAssembly, and it can take a while. The work is listed in [TODO.md](../../TODO.md).
