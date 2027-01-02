# Write a bridge

A bridge is a JavaScript file in your app. Use it when you need a browser feature that Bite has no call for, such as the camera, the compass, Bluetooth, or a JavaScript library.

You export a function from the file. Your Blood code calls it by name and gets the answers as events.

This guide adds two features: one that answers once, and one that sends updates until you stop it. Most bridges are one of these two.

## 1. Name the file in `bite.toml`

```toml
[app]
entry = "myapp.root"
js = "client/bridge.js"
```

The file can have any name and be in any folder of your project.

## 2. Export the functions

```js
const text = (data) => new TextDecoder().decode(data);

// Answers once.
export async function copy({ data }) {
  await navigator.clipboard.writeText(text(data));
  return "Copied";
}

// Sends updates until Blood stops it.
export function online({ emit }) {
  const send = () => emit(navigator.onLine ? "Online" : "Offline");
  window.addEventListener("online", send);
  window.addEventListener("offline", send);
  send();
  return () => {
    window.removeEventListener("online", send);
    window.removeEventListener("offline", send);
  };
}
```

What the function does decides what Blood gets:

| In JavaScript | In Blood | Is the call still open? |
|---|---|---|
| `emit(value)` | `Event.Js` with kind `.Data` | Yes |
| `return value`, also from an `async` function | kind `.Done` | No |
| `throw new Error("...")` or `fail("...")` | kind `.Error` with the message | No |
| `return () => { ... }` | Nothing | Yes. Bite runs the returned function when the call stops. |

Bite passes one object to the function. Take the fields you need:

- `data`: the bytes from Blood. Copy them with `data.slice()` if you use them after an `await` or send them to a worker.
- `emit` and `fail`: see the table.
- `signal`: an `AbortSignal` that fires when the call is cancelled or fails. Pass it to `fetch` or `addEventListener`.
- `el`: the element, if you called with `ctx.js_at`.

## 3. Call them from `.blh`

Write one event handler for each thing the user does, and one for each answer. Here `status` is a `Signal<str>` and `watch` is a `u32` field:

```blood
@derive(bite.EventHandler)
fn copy(mut app: App, mut ctx: bite.Cx) { let _ = ctx.js("copy", "https://bite.kissa.dev", ctx.on(copied.with())) }

@derive(bite.EventHandler)
fn copied(mut app: App, ev: bite.Event) {
    let .Js { kind, data, .. } = ev else { return }
    match kind {
        .Done => app.status.set(bite.bytes_to_str(data))
        .Error => app.status.set("Not copied: ${bite.bytes_to_str(data)}")
        .Data => {}
    }
}

@derive(bite.EventHandler)
fn watch(mut app: App, mut ctx: bite.Cx) {
    ctx.abort(app.watch)
    app.watch = ctx.js("online", "", ctx.on(online_changed.with()))
}

@derive(bite.EventHandler)
fn online_changed(mut app: App, ev: bite.Event) { if ev is .Js { data, .. } { app.status.set(bite.bytes_to_str(data)) } }

@derive(bite.EventHandler)
fn stop_watching(mut app: App, mut ctx: bite.Cx) { ctx.abort(app.watch) }
```

Show the result with `<p>{app.status.get()}</p>`. When a reply changes `status`, Bite updates the paragraph.

`ctx.js` returns the number of the call. Keep it if you want to stop the call. After `ctx.abort`, no more answers arrive.

Choose the call that fits:

| Call | Use it when |
|---|---|
| `ctx.js(name, data, reply)` | You want an answer. |
| `ctx.js_at(ref, name, data, reply)` | The function also needs an element, such as a `<video>`. |
| `ctx.post_js(.None, name, data)` | You do not need an answer. |
| `attach={ref.attach(name, data, reply)}` in `.blh` | The function must run for as long as the element is on the page. |

To send several values, use JSON: `JSON.stringify` in JavaScript, and a struct with `@derive(std.Json)` and `std.json.decode` in Blood.

## 4. Before you finish

- **Ask for permission after a tap.** Start the call from a click. Some browsers refuse to ask at any other time. If the function needs permission, ask before the first `await`.
- **Release what you open.** Remove listeners and stop camera and microphone tracks when the call stops.
- **Show every error.** The user can say no, and the device can lack the feature. Throw an `Error` with a text the user can understand, and show it.
- **Keep large files in the browser.** For a photo or a recording, send Blood the address from `URL.createObjectURL`, not the bytes. Call `URL.revokeObjectURL` when you delete it.
- **Use HTTPS.** Browsers allow the camera, microphone, and location only on HTTPS and `localhost`.
- **Test yes, no, and missing.** Chromium has a fake camera and microphone for tests: `--use-fake-device-for-media-stream --use-fake-ui-for-media-stream`.

## A full example to copy

[Device Features](/examples/device) uses this pattern for location, compass, voice, video, and photos. Start from its [`bridge.js`](https://github.com/anttikissa/bite/blob/main/examples/device/client/bridge.js) and [`Device.blh`](https://github.com/anttikissa/bite/blob/main/examples/device/client/components/Device.blh).

For Web Workers, see [Recipes](/recipes). For sound processing, see [Bite-106](/examples/bite-106).
