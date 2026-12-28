// Streaming HTTP + Brotli + parallel chunked data + live Blood WASM HMR server.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { spawn } from "node:child_process";

const ROOT = path.resolve(import.meta.dirname, "..");
const PROD = process.argv.includes("--prod");
const portIdx = process.argv.indexOf("--port");
const PORT = Number(
  (portIdx !== -1 && process.argv[portIdx + 1]) || process.env.PORT || 4177
);
const hmrClients = new Set();

function sendStatic(req, res, filePath, contentType) {
  if (!fs.existsSync(filePath)) {
    res.writeHead(404);
    res.end("not found");
    return;
  }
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

const WASM_ROUTES = {
  "/wasm/app.wasm": "dist/app.wasm",
  "/wasm/extra.wasm": "dist/extra.wasm",
  "/wasm/examples/todo.wasm": "dist/examples/todo.wasm",
  "/wasm/examples/bench.wasm": "dist/examples/bench.wasm",
  "/wasm/examples/slack.wasm": "dist/examples/slack.wasm",
  "/wasm/examples/monitor.wasm": "dist/examples/monitor.wasm",
};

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
  if (WASM_ROUTES[url.pathname]) {
    return sendStatic(req, res, path.join(ROOT, WASM_ROUTES[url.pathname]), "application/wasm");
  }

  // Core showcase chunked stream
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

  // Slack clone live channel event stream
  if (url.pathname === "/api/slack-stream") {
    res.writeHead(200, {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      "Transfer-Encoding": "chunked",
    });
    const events = [
      "2|DeployBot|13:45|canary-eu-2 passed smoke checks (p99 = 11 ms)\n",
      "1|Ada|13:46|Swapping rows 1 and 998 took 0.1 ms in Chromium.\n",
      "0|Maya|13:47|New practical examples are live: TodoMVC, JS Bench, Slack, Fleet Monitor.\n",
      "3|Olli|13:48|Coffee machine is back online.\n",
      "2|DeployBot|13:49|Traffic shifted 100% to build #482.\n",
      "1|Sami|13:50|Zero npm deps and ~2 KB Brotli JS host.\n",
    ];
    let i = 0;
    const timer = setInterval(() => {
      if (res.writableEnded || res.destroyed) { clearInterval(timer); return; }
      res.write(events[i % events.length]);
      i++;
      if (i >= 18) { clearInterval(timer); res.end(); }
    }, 1100);
    req.on("close", () => clearInterval(timer));
    return;
  }

  // Fleet monitor live telemetry stream
  if (url.pathname === "/api/metrics-stream") {
    res.writeHead(200, {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      "Transfer-Encoding": "chunked",
    });
    let tick = 0;
    const baseRps = [4800, 5100, 2900, 1400, 1900, 9200];
    const baseCpu = [28, 34, 82, 19, 45, 12];
    const baseP99 = [14, 22, 145, 11, 31, 3];
    const timer = setInterval(() => {
      if (res.writableEnded || res.destroyed) { clearInterval(timer); return; }
      const idx = tick % 6;
      const wave = ((tick * 17) % 23) - 11;
      const cpu = Math.max(5, Math.min(98, baseCpu[idx] + wave));
      const p99 = Math.max(2, baseP99[idx] + wave * 2);
      const rps = Math.max(200, baseRps[idx] + wave * 40);
      res.write(`${idx}|${cpu}|${p99}|${rps}\n`);
      tick++;
    }, 650);
    req.on("close", () => clearInterval(timer));
    return;
  }

  // Fleet monitor service log tail stream
  if (url.pathname === "/api/logs") {
    const svc = (url.searchParams.get("svc") || "service").replace(/[^a-z0-9-]/gi, "");
    res.writeHead(200, {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      "Transfer-Encoding": "chunked",
    });
    const lines = [
      `[13:44:01] ${svc}: accepted TLS 1.3 connection pool (64 workers)\n`,
      `[13:44:02] ${svc}: GET /v1/health 200 1.4ms\n`,
      `[13:44:03] ${svc}: BSOP batch flushed (0 alloc spikes)\n`,
      `[13:44:04] ${svc}: checkpoint complete; 0 dropped requests\n`,
    ];
    let i = 0;
    const timer = setInterval(() => {
      if (res.writableEnded || res.destroyed) { clearInterval(timer); return; }
      res.write(lines[i++]);
      if (i >= lines.length) { clearInterval(timer); res.end(); }
    }, 320);
    req.on("close", () => clearInterval(timer));
    return;
  }

  if (!PROD && url.pathname === "/__hmr") {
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
  if (!PROD && url.pathname === "/__trigger_hmr" && req.method === "POST") {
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

if (!PROD) {
  for (const dir of ["pkg/bloodstream", "app", "extra", "examples/todo", "examples/bench", "examples/slack", "examples/monitor"]) {
    const full = path.join(ROOT, dir);
    if (fs.existsSync(full)) {
      fs.watch(full, (_, fname) => {
        if (fname && fname.endsWith(".blood")) rebuild(dir === "extra" ? "extra" : "app");
      });
    }
  }
}

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Bloodstream streaming server listening at http://127.0.0.1:${PORT}`);
});
