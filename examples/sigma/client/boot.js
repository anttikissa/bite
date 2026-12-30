import { mountModule } from "./bite.js";
import { bridge } from "./bridge.js";

const root = document.getElementById("root");
await Promise.all(["500 14px Inter", "500 18px Inter", "500 172px Fraunces"].map((f) => document.fonts.load(f)));
await mountModule("./sigma.wasm", root, { bridge });
