// Streaming HTTP + Brotli + parallel chunked data + paginated 5k-msg Slack API + SSE + WASM HMR server.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { spawn } from "node:child_process";
import { handleExampleApis } from "./apis.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const PROD = process.argv.includes("--prod");
const portIdx = process.argv.indexOf("--port");
const PORT = Number(
  (portIdx !== -1 && process.argv[portIdx + 1]) || process.env.PORT || 4177
);
const hmrClients = new Set();

// ── Server-side Slack store: 5,200 generated messages per channel (20,800 total) ──
const SLACK_CHANNELS = [
  {
    id: 0,
    name: "general",
    topic: "Company updates, architecture notes, and release reviews",
    authors: ["Maya", "Ada", "Sami", "Olli", "Linnea", "Mikko"],
    snippets: [
      "Bloodstream zero-VDOM binary flush keeps frame times under 1 ms on 1k rows.",
      "Reminder: keep every UI rule shared across web and mobile with 44 px touch targets.",
      "Pushed the latest compiler version sync check so package.json always matches blood.",
      "Anyone tried scrolling back 1,500 messages yet? DOM stays capped at 200 nodes.",
      "Weekly architecture note: all history lives on the server, loaded lazily via HTTP GET.",
      "Zero npm dependencies and zero experimental browser APIs — standard fetch, SSE, and WASM.",
      "Design review passed: uniform 1 px borders on rounded cards, high contrast across panels.",
      "Live SSE updates patch edited past messages in place without shifting your scroll anchor.",
    ],
  },
  {
    id: 1,
    name: "engineering",
    topic: "WASM runtime, BSOP binary opcodes, and memory profiling",
    authors: ["Ada", "Sami", "Mikko", "Katri", "Linnea"],
    snippets: [
      "Swap #1 and #998 executes in 0.1 ms with a single OP_SWAP opcode — zero diffing.",
      "OP_MOUNT_BEFORE prepends older history pages directly before the current top anchor node.",
      "Evicting messages 200+ away from both DOM and client WASM memory keeps heap flat.",
      "Checked wasm-opt -Oz output: all examples sit around 18-24 KB Brotli over the wire.",
      "Fixed u32 PRNG wrapping by masking in u64 since Blood traps on unsigned overflow.",
      "Added OP_SCROLL_CTRL anchor save/restore so prepends and edits move viewport by 0.0 px.",
      "EventSource SSE stream stays open per client and pushes NEW, EDIT, and REACT deltas.",
      "HMR snapshot serializes signal arenas plus structured app state in one binary pass.",
    ],
  },
  {
    id: 2,
    name: "deploys",
    topic: "Production rollouts, canary telemetry, and health checks",
    authors: ["DeployBot", "Sami", "Katri", "Olli"],
    snippets: [
      "canary-eu-2 passed smoke checks (p99 = 11 ms, error rate 0.00%).",
      "Traffic shifted 100% to release build — Brotli WASM cache hit ratio 99.4%.",
      "Edge worker pool scaled cleanly: 0 dropped SSE connections across reload.",
      "Latency alert cleared on worker-search after index compaction finished.",
      "Rolling restart completed in 1.2 s with zero 5xx responses.",
      "TLS 1.3 handshake p50 steady at 6 ms across Helsinki and Frankfurt PoPs.",
      "Memory watchdog check: RSS steady at 48 MB after 20k server-side messages.",
      "Production health probe green on all 6 regions.",
    ],
  },
  {
    id: 3,
    name: "random",
    topic: "Coffee, weekend builds, and off-topic chatter",
    authors: ["Olli", "Maya", "Linnea", "Mikko", "Katri"],
    snippets: [
      "Coffee machine is back online with fresh dark roast.",
      "Who else is testing the mobile layout with a 375 px viewport?",
      "Tried pressing Cmd+F and it jumped straight into channel search.",
      "Fun fact: 5,200 messages per channel is 20,800 rows sitting comfortably on the server.",
      "Friday demo: scroll up 1,000 messages and watch an older message get edited live via SSE.",
      "Nothing beats a 3 KB micro-host with zero build bundlers.",
      "Lunch poll: salmon soup or ramen?",
      "Weekend project idea: live collaborative whiteboard on top of BSOP opcodes.",
    ],
  },
];

const INITIAL_MSGS_PER_CHANNEL = 5200;

function sanitizePipe(s) {
  return String(s ?? "").replace(/[\r\n|]+/g, " ").trim();
}

function formatTimeFromOffset(minsAgo) {
  const base = Date.UTC(2026, 11, 28, 14, 0) - minsAgo * 60_000;
  const d = new Date(base);
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  if (minsAgo < 24 * 60) return `${hh}:${mm}`;
  const mo = String(d.getUTCMonth() + 1).padStart(2, "0");
  const da = String(d.getUTCDate()).padStart(2, "0");
  return `${mo}-${da} ${hh}:${mm}`;
}

function nowTimeStr() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function initSlackStore() {
  return SLACK_CHANNELS.map((ch) => {
    const msgs = new Array(INITIAL_MSGS_PER_CHANNEL);
    for (let i = 1; i <= INITIAL_MSGS_PER_CHANNEL; i++) {
      const seed = (i * 2654435761 + ch.id * 97) >>> 0;
      const author = ch.authors[seed % ch.authors.length];
      const baseText = ch.snippets[(seed >>> 4) % ch.snippets.length];
      const minsAgo = (INITIAL_MSGS_PER_CHANNEL - i) * 3;
      const likes = (seed % 11 === 0) ? ((seed >>> 8) % 5) + 1 : 0;
      msgs[i - 1] = {
        id: i,
        author,
        time: formatTimeFromOffset(minsAgo),
        likes,
        edited: 0,
        text: `[#${i}] ${baseText}`,
      };
    }
    return {
      ...ch,
      nextId: INITIAL_MSGS_PER_CHANNEL + 1,
      msgs,
      byId: new Map(msgs.map((m) => [m.id, m])),
    };
  });
}

const slackStore = initSlackStore();
const slackSseClients = new Set();

function broadcastSlack(line) {
  const frame = `data: ${line}\n\n`;
  for (const c of slackSseClients) {
    if (!c.res.writableEnded && !c.res.destroyed) {
      c.res.write(frame);
    }
  }
}

function formatMsgLine(prefix, chId, m) {
  if (prefix === "NEW") {
    return `NEW|${chId}|${m.id}|${m.author}|${m.time}|${m.likes}|${m.edited}|${m.text}`;
  }
  return `MSG|${m.id}|${m.author}|${m.time}|${m.likes}|${m.edited}|${m.text}`;
}

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    let total = 0;
    req.on("data", (c) => {
      total += c.length;
      if (total <= 16384) chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", () => resolve(""));
  });
}

// Simulated live teammate traffic (runs only when at least one SSE client has sim=1)
let simTick = 0;
setInterval(() => {
  let anySim = false;
  for (const c of slackSseClients) { if (c.sim) { anySim = true; break; } }
  if (!anySim) return;
  simTick++;
  const chId = simTick % slackStore.length;
  const ch = slackStore[chId];
  if (simTick % 3 === 0 && ch.msgs.length > 5) {
    // Live-edit a recent past message to verify SSE updates past messages in place!
    const target = ch.msgs[ch.msgs.length - 4];
    target.edited = 1;
    if (!target.text.includes("(live SSE edit")) {
      target.text = `${target.text} (live SSE edit #${simTick})`;
    } else {
      target.text = target.text.replace(/\(live SSE edit #\d+\)/, `(live SSE edit #${simTick})`);
    }
    broadcastSlack(`EDIT|${chId}|${target.id}|1|${target.text}`);
  } else if (simTick % 4 === 0 && ch.msgs.length > 2) {
    const target = ch.msgs[ch.msgs.length - 2];
    target.likes += 1;
    broadcastSlack(`REACT|${chId}|${target.id}|${target.likes}`);
  } else {
    const author = ch.authors[simTick % ch.authors.length];
    const snippet = ch.snippets[simTick % ch.snippets.length];
    const id = ch.nextId++;
    const msg = {
      id,
      author,
      time: nowTimeStr(),
      likes: 0,
      edited: 0,
      text: `[#${id}] ${snippet}`,
    };
    ch.msgs.push(msg);
    ch.byId.set(id, msg);
    broadcastSlack(formatMsgLine("NEW", chId, msg));
  }
}, 1400);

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
  "/wasm/examples/collab.wasm": "dist/examples/collab.wasm",
  "/wasm/examples/sheet.wasm": "dist/examples/sheet.wasm",
  "/wasm/examples/logs.wasm": "dist/examples/logs.wasm",
  "/wasm/examples/kanban.wasm": "dist/examples/kanban.wasm",
  "/wasm/examples/kanban_stats.wasm": "dist/examples/kanban_stats.wasm",
  "/wasm/examples/outline.wasm": "dist/examples/outline.wasm",
  "/wasm/examples/datagrid.wasm": "dist/examples/datagrid.wasm",
  "/wasm/examples/orderbook.wasm": "dist/examples/orderbook.wasm",
  "/wasm/examples/apilab.wasm": "dist/examples/apilab.wasm",
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  if (url.pathname === "/") {
    return sendStatic(req, res, path.join(ROOT, "host/index.html"), "text/html; charset=utf-8");
  }
  if (url.pathname === "/bs-host.js") {
    const minPath = path.join(ROOT, "dist/bs-host.min.js");
    const target = fs.existsSync(minPath) ? minPath : path.join(ROOT, "host/bs-host.js");
    return sendStatic(req, res, target, "text/javascript; charset=utf-8");
  }
  if (url.pathname.startsWith("/styles/") && url.pathname.endsWith(".css")) {
    const base = path.basename(url.pathname);
    return sendStatic(req, res, path.join(ROOT, "host/styles", base), "text/css; charset=utf-8");
  }
  if (WASM_ROUTES[url.pathname]) {
    return sendStatic(req, res, path.join(ROOT, WASM_ROUTES[url.pathname]), "application/wasm");
  }

  if (await handleExampleApis(req, res, url)) return;

  // ── Slack paginated HTTP GET API (5,200+ messages/channel on server, never all in browser) ──
  if (url.pathname === "/api/slack/messages" && req.method === "GET") {
    const chanId = Math.max(0, Math.min(slackStore.length - 1, Number(url.searchParams.get("chan") || 0) | 0));
    const before = Number(url.searchParams.get("before") || 0) | 0;
    const after = Number(url.searchParams.get("after") || 0) | 0;
    const limit = Math.max(1, Math.min(100, Number(url.searchParams.get("limit") || 50) | 0));
    const q = (url.searchParams.get("q") || "").trim().toLowerCase();

    const ch = slackStore[chanId];
    const source = q
      ? ch.msgs.filter((m) => m.text.toLowerCase().includes(q) || m.author.toLowerCase().includes(q))
      : ch.msgs;
    const total = source.length;
    const latestId = total ? source[total - 1].id : 0;

    let slice = [];
    let hasOlder = 0;
    let hasNewer = 0;

    if (before > 0) {
      // Find index of first message with id >= before
      let hi = source.length;
      while (hi > 0 && source[hi - 1].id >= before) hi--;
      const lo = Math.max(0, hi - limit);
      slice = source.slice(lo, hi);
      hasOlder = lo > 0 ? 1 : 0;
      hasNewer = hi < source.length ? 1 : 0;
    } else if (after > 0) {
      let lo = 0;
      while (lo < source.length && source[lo].id <= after) lo++;
      const hi = Math.min(source.length, lo + limit);
      slice = source.slice(lo, hi);
      hasOlder = lo > 0 ? 1 : 0;
      hasNewer = hi < source.length ? 1 : 0;
    } else {
      const lo = Math.max(0, source.length - limit);
      slice = source.slice(lo);
      hasOlder = lo > 0 ? 1 : 0;
      hasNewer = 0;
    }

    const lines = [`META|${chanId}|${total}|${hasOlder}|${hasNewer}|${latestId}`];
    for (const m of slice) lines.push(formatMsgLine("MSG", chanId, m));
    const body = lines.join("\n") + "\n";
    res.writeHead(200, {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
    });
    res.end(body);
    return;
  }

  // Slack POST send message -> persists on server + broadcasts SSE NEW
  if (url.pathname === "/api/slack/send" && req.method === "POST") {
    const raw = await readBody(req);
    const p1 = raw.indexOf("|");
    const p2 = p1 >= 0 ? raw.indexOf("|", p1 + 1) : -1;
    if (p1 < 0 || p2 < 0) {
      res.writeHead(400);
      res.end("bad body");
      return;
    }
    const chId = Math.max(0, Math.min(slackStore.length - 1, Number(raw.slice(0, p1)) | 0));
    const author = sanitizePipe(raw.slice(p1 + 1, p2)) || "You";
    const text = sanitizePipe(raw.slice(p2 + 1));
    if (!text) {
      res.writeHead(400);
      res.end("empty text");
      return;
    }
    const ch = slackStore[chId];
    const id = ch.nextId++;
    const msg = { id, author, time: nowTimeStr(), likes: 0, edited: 0, text };
    ch.msgs.push(msg);
    ch.byId.set(id, msg);
    broadcastSlack(formatMsgLine("NEW", chId, msg));
    res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
    res.end(formatMsgLine("MSG", chId, msg) + "\n");
    return;
  }

  // Slack POST toggle reaction -> persists on server + broadcasts SSE REACT
  if (url.pathname === "/api/slack/react" && req.method === "POST") {
    const raw = await readBody(req);
    const parts = raw.trim().split("|");
    const chId = Math.max(0, Math.min(slackStore.length - 1, Number(parts[0]) | 0));
    const msgId = Number(parts[1]) | 0;
    const delta = Number(parts[2]) < 0 ? -1 : 1;
    const ch = slackStore[chId];
    const msg = ch.byId.get(msgId);
    if (!msg) {
      res.writeHead(404);
      res.end("not found");
      return;
    }
    msg.likes = Math.max(0, msg.likes + delta);
    broadcastSlack(`REACT|${chId}|${msg.id}|${msg.likes}`);
    res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
    res.end(`OK|${msg.id}|${msg.likes}\n`);
    return;
  }

  // Slack POST edit past message -> updates server store + broadcasts SSE EDIT
  if (url.pathname === "/api/slack/edit" && req.method === "POST") {
    const raw = await readBody(req);
    const p1 = raw.indexOf("|");
    const p2 = p1 >= 0 ? raw.indexOf("|", p1 + 1) : -1;
    if (p1 < 0 || p2 < 0) {
      res.writeHead(400);
      res.end("bad body");
      return;
    }
    const chId = Math.max(0, Math.min(slackStore.length - 1, Number(raw.slice(0, p1)) | 0));
    const msgId = Number(raw.slice(p1 + 1, p2)) | 0;
    const nextText = sanitizePipe(raw.slice(p2 + 1));
    const ch = slackStore[chId];
    const msg = ch.byId.get(msgId);
    if (!msg || !nextText) {
      res.writeHead(404);
      res.end("not found");
      return;
    }
    msg.text = nextText;
    msg.edited = 1;
    broadcastSlack(`EDIT|${chId}|${msg.id}|1|${msg.text}`);
    res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
    res.end(`OK|${msg.id}\n`);
    return;
  }

  // Slack live SSE event stream (NEW, EDIT, REACT)
  if (url.pathname === "/api/slack/events" && req.method === "GET") {
    const sim = url.searchParams.get("sim") === "1";
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-store",
      "Connection": "keep-alive",
    });
    res.write(": connected\n\n");
    const client = { res, sim };
    slackSseClients.add(client);
    req.on("close", () => slackSseClients.delete(client));
    return;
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

  // Fleet monitor live telemetry stream (120 nodes, 10 surgical updates per 220 ms tick)
  if (url.pathname === "/api/metrics-stream") {
    res.writeHead(200, {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      "Transfer-Encoding": "chunked",
    });
    const NODE_COUNT = 120;
    let tick = 0;
    const timer = setInterval(() => {
      if (res.writableEnded || res.destroyed) { clearInterval(timer); return; }
      let chunk = "";
      for (let k = 0; k < 10; k++) {
        const idx = (tick * 10 + k * 7) % NODE_COUNT;
        const seed = ((idx + 1) * 2654435761 + tick * 97) >>> 0;
        const hot = idx % 13 === 2;
        const baseCpu = hot ? 76 + (idx % 16) : 14 + (idx % 48);
        const baseP99 = hot ? 115 + (idx % 60) : 6 + (idx % 38);
        const baseRps = 900 + ((idx * 173) % 7200);
        const wave = ((seed >>> 4) % 21) - 10;
        const cpu = Math.max(4, Math.min(99, baseCpu + wave));
        const p99 = Math.max(2, baseP99 + wave * 2);
        const rps = Math.max(120, baseRps + wave * 35);
        chunk += `${idx}|${cpu}|${p99}|${rps}\n`;
      }
      res.write(chunk);
      tick++;
    }, 220);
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
  for (const dir of [
    "pkg/bloodstream", "app", "extra",
    "examples/todo", "examples/bench", "examples/slack", "examples/monitor",
    "examples/collab", "examples/sheet", "examples/logs", "examples/kanban", "examples/kanban_stats",
    "examples/outline", "examples/datagrid", "examples/orderbook", "examples/apilab",
  ]) {
    const full = path.join(ROOT, dir);
    if (fs.existsSync(full)) {
      fs.watch(full, (_, fname) => {
        if (fname && fname.endsWith(".blood")) {
          const mod = dir === "extra" ? "extra" : dir === "examples/kanban_stats" ? "kanban_stats" : "app";
          rebuild(mod);
        }
      });
    }
  }
}

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Bloodstream streaming server listening at http://127.0.0.1:${PORT}`);
});
