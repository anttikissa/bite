// Zero-dependency Bite HTTP + Brotli + fast single-target Blood & CSS HMR dev server.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { spawn } from "node:child_process";

const ROOT = path.resolve(import.meta.dirname, "..");
const PROD = process.argv.includes("--prod");
const portIdx = process.argv.indexOf("--port");
const PORT = portIdx >= 0 ? Number(process.argv[portIdx + 1]) : 4177;

const WASM_ROUTES = {
  "/wasm/examples/todo.wasm": { file: "dist/examples/todo.wasm", entry: "ex_todo.root:dist/examples/todo", dir: "examples/todo" },
  "/wasm/examples/kanban.wasm": { file: "dist/examples/kanban.wasm", entry: "ex_kanban.root:dist/examples/kanban", dir: "examples/kanban" },
  "/wasm/examples/editor.wasm": { file: "dist/examples/editor.wasm", entry: "ex_editor.root:dist/examples/editor", dir: "examples/editor" },
};

const hmrClients = new Set();
let hmrVersion = 1;
let building = false;
let pendingTargets = new Set();

function broadcastHmr(payload) {
  const line = `data: ${JSON.stringify(payload)}\n\n`;
  for (const res of hmrClients) {
    try { res.write(line); } catch {}
  }
}

function runDevRebuild(targets) {
  if (building) {
    for (const t of targets) pendingTargets.add(t);
    return;
  }
  building = true;
  const list = Array.from(targets);
  const t0 = Date.now();
  const buildOne = (idx) => {
    if (idx >= list.length) {
      building = false;
      hmrVersion++;
      broadcastHmr({ type: "wasm", version: hmrVersion, targets: list, ms: Date.now() - t0 });
      if (pendingTargets.size) {
        const next = pendingTargets;
        pendingTargets = new Set();
        runDevRebuild(next);
      }
      return;
    }
    const route = list[idx];
    const spec = WASM_ROUTES[route];
    const child = spawn(path.join(ROOT, "build.sh"), ["--dev", spec.entry], { cwd: ROOT });
    let stderr = "";
    child.stderr.on("data", (d) => { stderr += d.toString(); });
    child.stdout.on("data", (d) => { stderr += d.toString(); });
    child.on("close", (code) => {
      if (code !== 0) {
        building = false;
        broadcastHmr({ type: "error", message: stderr.trim() || `Build failed (exit ${code})` });
        if (pendingTargets.size) {
          const next = pendingTargets;
          pendingTargets = new Set();
          runDevRebuild(next);
        }
        return;
      }
      buildOne(idx + 1);
    });
  };
  buildOne(0);
}

function sendStatic(req, res, filePath, contentType) {
  if (!fs.existsSync(filePath)) {
    res.writeHead(404);
    res.end("Not found");
    return;
  }
  const accept = String(req.headers["accept-encoding"] || "");
  const brPath = filePath + ".br";
  if (PROD && accept.includes("br") && fs.existsSync(brPath)) {
    const br = fs.readFileSync(brPath);
    res.writeHead(200, {
      "Content-Type": contentType,
      "Content-Encoding": "br",
      "Cache-Control": "no-store",
      "Content-Length": br.length,
    });
    res.end(br);
    return;
  }
  const raw = fs.readFileSync(filePath);
  if (PROD && accept.includes("br") && raw.length > 512) {
    const br = zlib.brotliCompressSync(raw);
    res.writeHead(200, {
      "Content-Type": contentType,
      "Content-Encoding": "br",
      "Cache-Control": "no-store",
      "Content-Length": br.length,
    });
    res.end(br);
    return;
  }
  res.writeHead(200, {
    "Content-Type": contentType,
    "Cache-Control": "no-store",
    "Content-Length": raw.length,
  });
  res.end(raw);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  if (url.pathname === "/") {
    return sendStatic(req, res, path.join(ROOT, "host/index.html"), "text/html; charset=utf-8");
  }
  if (url.pathname === "/bite.js") {
    const minPath = path.join(ROOT, "dist/bite.min.js");
    const target = PROD && fs.existsSync(minPath) ? minPath : path.join(ROOT, "host/bite.js");
    return sendStatic(req, res, target, "text/javascript; charset=utf-8");
  }
  if (url.pathname.startsWith("/styles/") && url.pathname.endsWith(".css")) {
    const base = path.basename(url.pathname);
    return sendStatic(req, res, path.join(ROOT, "host/styles", base), "text/css; charset=utf-8");
  }
  if (WASM_ROUTES[url.pathname]) {
    return sendStatic(req, res, path.join(ROOT, WASM_ROUTES[url.pathname].file), "application/wasm");
  }
  if (url.pathname === "/__hmr") {
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-store",
      "Connection": "keep-alive",
    });
    res.write(`data: ${JSON.stringify({ type: "hello", version: hmrVersion })}\n\n`);
    hmrClients.add(res);
    req.on("close", () => hmrClients.delete(res));
    return;
  }
  res.writeHead(404);
  res.end("Not found");
});

if (!PROD) {
  let cssTimer = null;
  const changedCss = new Set();
  const watchCssDir = path.join(ROOT, "host/styles");
  if (fs.existsSync(watchCssDir)) {
    fs.watch(watchCssDir, (_ev, fname) => {
      if (!fname || !fname.endsWith(".css")) return;
      changedCss.add(`/styles/${fname}`);
      clearTimeout(cssTimer);
      cssTimer = setTimeout(() => {
        const files = Array.from(changedCss);
        changedCss.clear();
        broadcastHmr({ type: "css", files, ts: Date.now() });
      }, 20);
    });
  }

  let bloodTimer = null;
  const dirtyTargets = new Set();
  const scheduleBlood = (routes) => {
    for (const r of routes) dirtyTargets.add(r);
    clearTimeout(bloodTimer);
    bloodTimer = setTimeout(() => {
      const batch = new Set(dirtyTargets);
      dirtyTargets.clear();
      runDevRebuild(batch);
    }, 40);
  };

  // Core runtime changes rebuild all active targets; example changes rebuild only that target.
  const coreDir = path.join(ROOT, "pkg/bite");
  if (fs.existsSync(coreDir)) {
    fs.watch(coreDir, (_ev, fname) => {
      if (fname && fname.endsWith(".blood")) scheduleBlood(Object.keys(WASM_ROUTES));
    });
  }
  for (const [route, spec] of Object.entries(WASM_ROUTES)) {
    const dir = path.join(ROOT, spec.dir);
    if (fs.existsSync(dir)) {
      fs.watch(dir, (_ev, fname) => {
        if (fname && fname.endsWith(".blood")) scheduleBlood([route]);
      });
    }
  }
}

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Bite ${PROD ? "prod" : "dev"} server listening on http://127.0.0.1:${PORT}`);
});
