// Streaming HTTP + Brotli + parallel chunked data + live Blood WASM HMR server.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { spawn } from "node:child_process";

const ROOT = path.resolve(import.meta.dirname, "..");
const PORT = Number(process.env.PORT || 4177);
const hmrClients = new Set();

function sendStatic(req, res, filePath, contentType) {
  const raw = fs.readFileSync(filePath);
  const ae = req.headers["accept-encoding"] || "";
  if (ae.includes("br") && fs.existsSync(filePath + ".br")) {
    const br = fs.readFileSync(filePath + ".br");
    res.writeHead(200, {
      "Content-Type": contentType,
      "Content-Encoding": "br",
      "Cache-Control": "no-store",
      "Content-Length": br.length,
    });
    res.end(br);
    return;
  }
  if (ae.includes("br")) {
    const br = zlib.brotliCompressSync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } });
    res.writeHead(200, {
      "Content-Type": contentType,
      "Content-Encoding": "br",
      "Cache-Control": "no-store",
      "Content-Length": br.length,
    });
    res.end(br);
    return;
  }
  res.writeHead(200, { "Content-Type": contentType, "Cache-Control": "no-store", "Content-Length": raw.length });
  res.end(raw);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  if (url.pathname === "/") {
    return sendStatic(req, res, path.join(ROOT, "host/index.html"), "text/html; charset=utf-8");
  }
  if (url.pathname === "/bs-host.js") {
    const minPath = path.join(ROOT, "dist/bs-host.min.js");
    const target = fs.existsSync(minPath) ? minPath : path.join(ROOT, "host/bs-host.js");
    return sendStatic(req, res, target, "text/javascript; charset=utf-8");
  }
  if (url.pathname === "/wasm/app.wasm") {
    return sendStatic(req, res, path.join(ROOT, "dist/app.wasm"), "application/wasm");
  }
  if (url.pathname === "/wasm/extra.wasm") {
    return sendStatic(req, res, path.join(ROOT, "dist/extra.wasm"), "application/wasm");
  }
  if (url.pathname === "/api/stream") {
    res.writeHead(200, {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      "Transfer-Encoding": "chunked",
    });
    const chunks = [
      "[chunk 1] Parallel HTTP stream opened\n",
      "[chunk 2] Fed straight into Blood Resource signal\n",
      "[chunk 3] Zero VDOM diff, surgical text node patch\n",
      "[chunk 4] Stream complete.\n",
    ];
    let i = 0;
    const delay = url.searchParams.get("fast") === "1" ? 15 : 60;
    const timer = setInterval(() => {
      if (res.writableEnded || res.destroyed) { clearInterval(timer); return; }
      res.write(chunks[i++]);
      if (i >= chunks.length) { clearInterval(timer); res.end(); }
    }, delay);
    req.on("close", () => clearInterval(timer));
    return;
  }
  if (url.pathname === "/__hmr") {
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-store",
      "Connection": "keep-alive",
    });
    res.write(": connected\n\n");
    hmrClients.add(res);
    req.on("close", () => hmrClients.delete(res));
    return;
  }
  if (url.pathname === "/__trigger_hmr" && req.method === "POST") {
    const mod = url.searchParams.get("module") || "app";
    const msg = `data: ${JSON.stringify({ module: mod, ts: Date.now() })}\n\n`;
    for (const c of hmrClients) c.write(msg);
    res.writeHead(200, { "Content-Type": "text/plain" });
    res.end("ok");
    return;
  }
  res.writeHead(404);
  res.end("not found");
});

// Watch app/ and extra/ for live Blood WASM HMR rebuilds.
let building = false;
function rebuild(mod) {
  if (building) return;
  building = true;
  const t0 = Date.now();
  const p = spawn("sh", [path.join(ROOT, "build.sh")], { cwd: ROOT, stdio: "inherit" });
  p.on("exit", (code) => {
    building = false;
    if (code === 0) {
      console.log(`[hmr] rebuilt ${mod}.wasm in ${Date.now() - t0} ms`);
      const msg = `data: ${JSON.stringify({ module: mod, ts: Date.now() })}\n\n`;
      for (const c of hmrClients) c.write(msg);
    }
  });
}

for (const dir of ["pkg/bloodstream", "app", "extra"]) {
  fs.watch(path.join(ROOT, dir), (_, fname) => {
    if (fname && fname.endsWith(".blood")) rebuild(dir === "extra" ? "extra" : "app");
  });
}

server.listen(PORT, "127.0.0.1", () => {
  console.log(`bloodstream listening on http://127.0.0.1:${PORT}`);
});
