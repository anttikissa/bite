// The browser side of this example. Blood calls each exported function by name:
//   ctx.js("location", "", reply)  ->  export function location({ emit, fail })
// emit(text) sends an update. A returned value is the final answer. A returned
// function keeps the call open, and Bite runs it when Blood calls ctx.abort(id).
// A thrown error or fail(message) ends the call with an error.

const text = (data) => new TextDecoder().decode(data);

export function location({ emit, fail }) {
  if (!navigator.geolocation) throw new Error("This browser has no location service.");
  let found = false;
  const id = navigator.geolocation.watchPosition(
    ({ coords }) => {
      found = true;
      emit(JSON.stringify({
        latitude: coords.latitude.toFixed(5),
        longitude: coords.longitude.toFixed(5),
        accuracy: String(Math.round(coords.accuracy)),
      }));
    },
    (error) => {
      if (error.code === 1) fail("Location is blocked. Allow it in the browser settings.");
      // After the first position, a short signal loss does not end the call.
      else if (!found) fail("Your location is not available now.");
    },
    { enableHighAccuracy: true },
  );
  return () => navigator.geolocation.clearWatch(id);
}

export async function compass({ emit, fail, signal }) {
  // An iPhone shows its question only right after a tap.
  const ask = globalThis.DeviceOrientationEvent?.requestPermission;
  if (ask && await ask.call(DeviceOrientationEvent) !== "granted") throw new Error("The compass is blocked. Allow motion sensors in the browser settings, then reload the page.");
  const type = "ondeviceorientationabsolute" in window ? "deviceorientationabsolute" : "deviceorientation";
  let last;
  window.addEventListener(type, (event) => {
    const device = event.webkitCompassHeading ?? (event.absolute && event.alpha !== null ? 360 - event.alpha : null);
    if (device === null) return;
    const heading = Math.round(device + (screen.orientation?.angle ?? 0)) % 360;
    if (heading !== last) emit(String(last = heading));
  }, { signal });
  const timer = setTimeout(() => { if (last === undefined) fail("This device has no compass."); }, 3000);
  return () => clearTimeout(timer);
}

// Opens the camera or the microphone. Tracks stop when Blood aborts the call.
async function openMedia(constraints, signal) {
  if (!navigator.mediaDevices) throw new Error("This browser cannot use the camera or the microphone here.");
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia(constraints);
  } catch (error) {
    const device = constraints.video ? "camera" : "microphone";
    throw new Error(error.name === "NotAllowedError" ? `The ${device} is blocked. Allow it in the browser settings.`
      : error.name === "NotFoundError" ? `No ${device} was found.` : `The ${device} did not start.`);
  }
  const close = () => stream.getTracks().forEach((track) => track.stop());
  if (signal.aborted) close();
  else signal.addEventListener("abort", close, { once: true });
  return { stream, close };
}

const BACK_CAMERA = { facingMode: "environment" };

// Blood keeps the address and shows the file. The file stays in this page's memory.
function clip(blob, name) {
  const type = blob.type.split(";")[0];
  const ending = { "audio/mp4": "m4a", "image/jpeg": "jpg" }[type] ?? type.split("/")[1];
  return JSON.stringify({ url: URL.createObjectURL(blob), file: `${name}.${ending}` });
}

const recorders = {};

// Records until stopRecording runs, then answers with the clip. Sends the seconds while it records.
export async function record({ data, el, emit, signal }) {
  const kind = text(data);
  if (!globalThis.MediaRecorder) throw new Error("This browser cannot record.");
  const { stream, close } = await openMedia({ audio: true, video: kind === "video" && BACK_CAMERA }, signal);
  if (el) el.srcObject = stream;
  const recorder = recorders[kind] = new MediaRecorder(stream);
  const parts = [];
  let seconds = 0;
  emit("0");
  const clock = setInterval(() => emit(String(++seconds)), 1000);
  try {
    await new Promise((resolve, reject) => {
      recorder.ondataavailable = (event) => parts.push(event.data);
      recorder.onstop = resolve;
      recorder.onerror = () => reject(new Error("The recording stopped because of an error."));
      recorder.start();
    });
  } finally {
    clearInterval(clock);
    close();
    if (el) el.srcObject = null;
  }
  return clip(new Blob(parts, { type: recorder.mimeType }), kind);
}

export function stopRecording({ data }) {
  recorders[text(data)]?.stop();
}

// Shows the camera in a <video> element until Blood aborts the call.
export async function camera({ el, emit, signal }) {
  const { stream } = await openMedia({ video: BACK_CAMERA }, signal);
  el.srcObject = stream;
  await el.play();
  emit("");
  return () => { el.srcObject = null; };
}

export async function takePhoto({ el }) {
  const canvas = document.createElement("canvas");
  canvas.width = el.videoWidth;
  canvas.height = el.videoHeight;
  canvas.getContext("2d").drawImage(el, 0, 0);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
  if (!blob) throw new Error("The photo could not be saved.");
  return clip(blob, "photo");
}

// Frees the memory of a deleted clip.
export function forget({ data }) {
  URL.revokeObjectURL(text(data));
}
