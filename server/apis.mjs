// Server-side data stores and streaming HTTP/SSE endpoints for Bloodstream practical examples:
// - Collaborative OT Editor (app-boilerplate OT algorithm + up to 100 concurrent server bots)
// - Reactive Spreadsheet streaming presets
// - 10,000-entry Live Log Explorer (paginated HTTP GET + SSE stream)
// - Kanban & Outline streaming imports
// - 10,000-row server-paginated SQL Data Grid (sort, filter, inline edit)
// - High-frequency Order Book & Trade Tape SSE stream

import crypto from "node:crypto";

const B32 = "0123456789abcdefghjkmnpqrstvwxyz";
function randomClientId() {
  const bytes = crypto.randomBytes(6);
  let s = "c";
  for (let i = 0; i < 6; i++) s += B32[bytes[i] & 31];
  return s;
}

function sanitizePipe(s) {
  return String(s ?? "").replace(/[\r\n|]+/g, " ").trim();
}

function nowTimeStr() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:${String(d.getSeconds()).padStart(2, "0")}`;
}

function readBody(req, maxBytes = 65536) {
  return new Promise((resolve) => {
    const chunks = [];
    let total = 0;
    let tooLarge = false;
    req.on("data", (c) => {
      total += c.length;
      if (total > maxBytes) tooLarge = true;
      else chunks.push(c);
    });
    req.on("end", () => resolve({ tooLarge, text: tooLarge ? "" : Buffer.concat(chunks).toString("utf8") }));
    req.on("error", () => resolve({ tooLarge: false, text: "" }));
  });
}

// ── 1. Collaborative OT Editor (exact app-boilerplate OT + up to 100 server bots) ──

function otApply(text, e) {
  return text.slice(0, e.at) + e.ins + text.slice(e.at + e.del);
}

function otDiff(from, to) {
  let at = 0;
  while (at < from.length && at < to.length && from[at] === to[at]) at++;
  let end = 0;
  const max = Math.min(from.length, to.length) - at;
  while (end < max && from[from.length - 1 - end] === to[to.length - 1 - end]) end++;
  const del = from.length - at - end;
  const ins = to.slice(at, to.length - end);
  return del || ins ? { at, del, ins } : null;
}

function otSwallows(a, b) {
  return b.ins.length > 0 && a.at < b.at && a.at + a.del > b.at + b.del;
}

function otConflicts(a, b) {
  return otSwallows(a, b) || otSwallows(b, a);
}

function otTransform(e, p, eFirst = false) {
  const pEnd = p.at + p.del;
  const eEnd = e.at + e.del;
  if (pEnd <= e.at && !(eFirst && p.at === e.at)) {
    return { at: e.at + p.ins.length - p.del, del: e.del, ins: e.ins };
  }
  if (p.at >= eEnd) return e;
  const before = Math.max(0, p.at - e.at);
  const after = Math.max(0, eEnd - pEnd);
  if (before && after) return { at: e.at, del: before + p.ins.length + after, ins: e.ins };
  if (p.at < e.at && pEnd > eEnd) return { at: p.at, del: 0, ins: "" };
  const first = e.at < p.at || (e.at === p.at && (eEnd < pEnd || (eEnd === pEnd && eFirst)));
  return { at: first ? e.at : p.at + p.ins.length, del: before + after, ins: e.ins };
}

function escapeLine(s) {
  return String(s ?? "").replace(/\\/g, "\\\\").replace(/\r/g, "").replace(/\n/g, "\\n");
}

const INITIAL_COLLAB_DOC = [
  "# Bloodstream Collaborative RFC (Live OT)",
  "",
  "Type anywhere in this document while up to 100 server bots edit concurrently.",
  "Every edit is transformed with Operational Transformation (OT) and spliced",
  "into your textarea via OP_SPLICE_VALUE with zero caret jump and zero scroll jump.",
  "",
  "## Live Bot Scratchpad (server bots update these lines via OT)",
  "- [region-eu] status=nominal p99=11ms throughput=4820rps",
  "- [region-us] status=nominal p99=14ms throughput=5310rps",
  "- [region-ap] status=nominal p99=19ms throughput=3940rps",
  "- [wasm-opt]  bundle=19.4kb frames=0.18ms dirty_ops=3",
  "- [ot-queue]  merges=0 conflicts=0 active_bots=0",
  "",
  "## Shared Human Notes (bots stay out of this section so you can type freely)",
  "1. Try typing a sentence here while toggling 100 bots on.",
  "2. Watch your cursor stay pinned even as lines above mutate rapidly.",
  "3. Click Hot Reload WASM to verify your connection and state survive HMR.",
].join("\n");

const MAX_COLLAB_LEN = 16000;
const MAX_COLLAB_LOG = 600;

const collab = {
  text: INITIAL_COLLAB_DOC,
  seq: 1,
  log: [],
  totalEdits: 0,
  botCount: 0,
  rateMs: 180,
  editTimes: [],
  botSeqs: new Array(100).fill(1),
  botCursor: 0,
  botTimer: null,
};

const collabClients = new Set();

function collabBroadcast(line) {
  const frame = `data: ${line}\n\n`;
  for (const res of collabClients) {
    if (!res.writableEnded && !res.destroyed) res.write(frame);
  }
}

function collabEditsPerSec() {
  const cutoff = Date.now() - 2000;
  while (collab.editTimes.length && collab.editTimes[0] < cutoff) collab.editTimes.shift();
  return Math.round((collab.editTimes.length / 2) * 10) / 10;
}

function collabSave(baseSeq, rawEdit, editId, author) {
  const dup = collab.log.find((x) => x.editId === editId);
  if (dup) return { ok: true, seq: dup.seq };

  if (baseSeq > collab.seq) return { ok: false, conflict: true };
  const oldestSeq = collab.log.length ? collab.log[0].seq - 1 : collab.seq;
  if (baseSeq < oldestSeq) return { ok: false, conflict: true };

  let e = { at: Math.max(0, rawEdit.at | 0), del: Math.max(0, rawEdit.del | 0), ins: String(rawEdit.ins ?? "") };
  const after = collab.log.filter((x) => x.seq > baseSeq);
  if (after.length !== collab.seq - baseSeq) return { ok: false, conflict: true };

  for (const p of after) {
    if (otConflicts(e, p)) return { ok: false, conflict: true };
    e = otTransform(e, p);
  }

  if (e.at > collab.text.length) e.at = collab.text.length;
  if (e.at + e.del > collab.text.length) e.del = collab.text.length - e.at;
  const next = otApply(collab.text, e);
  if (next.length > MAX_COLLAB_LEN) return { ok: false, conflict: true };

  const beforeText = collab.text;
  collab.text = next;
  collab.seq += 1;
  collab.totalEdits += 1;
  collab.editTimes.push(Date.now());
  const entry = { seq: collab.seq, at: e.at, del: e.del, ins: e.ins, editId, author, before: beforeText };
  collab.log.push(entry);
  if (collab.log.length > 10) collab.log[collab.log.length - 11].before = "";
  if (collab.log.length > MAX_COLLAB_LOG) collab.log.shift();

  collabBroadcast(`EDIT|${entry.seq}|${entry.editId}|${sanitizePipe(author)}|${entry.at}|${entry.del}|${escapeLine(entry.ins)}`);
  return { ok: true, seq: entry.seq };
}

const BOT_TAGS = ["[region-eu]", "[region-us]", "[region-ap]", "[wasm-opt]", "[ot-queue]"];
const BOT_STATES = ["nominal", "optimal", "warming", "canary", "synced"];

// Surgical token-level edit so bots mutate only one metric token on a line,
// never overwriting user text or resetting a user's caret on that same line.
function makeSurgicalTokenEdit(baseText, lineStart, end, tag, seed, botName) {
  const line = baseText.slice(lineStart, end);
  let pattern = null;
  let nextToken = null;
  const pick = (seed >>> 2) % 4;
  if (tag === "[wasm-opt]") {
    if (pick === 0) {
      pattern = /bundle=[\d.]+kb/;
      nextToken = `bundle=${(18.2 + (seed % 35) / 10).toFixed(1)}kb`;
    } else if (pick === 1) {
      pattern = /frames=[\d.]+ms/;
      nextToken = `frames=${(0.11 + (seed % 22) / 100).toFixed(2)}ms`;
    } else if (pick === 2) {
      pattern = /dirty_ops=\d+/;
      nextToken = `dirty_ops=${1 + (seed % 12)}`;
    } else {
      pattern = /\(bot-\d+\)/;
      nextToken = `(${botName})`;
    }
  } else if (tag === "[ot-queue]") {
    if (pick === 0) {
      pattern = /merges=\d+/;
      nextToken = `merges=${collab.totalEdits + 1}`;
    } else if (pick === 1) {
      pattern = /bots=\d+/;
      nextToken = `bots=${collab.botCount}`;
    } else if (pick === 2) {
      pattern = /rate=\d+ms/;
      nextToken = `rate=${collab.rateMs}ms`;
    } else {
      pattern = /\(bot-\d+\)/;
      nextToken = `(${botName})`;
    }
  } else {
    if (pick === 0) {
      pattern = /status=[a-z]+/;
      nextToken = `status=${BOT_STATES[seed % BOT_STATES.length]}`;
    } else if (pick === 1) {
      pattern = /p99=\d+ms/;
      nextToken = `p99=${8 + (seed % 28)}ms`;
    } else if (pick === 2) {
      pattern = /throughput=\d+rps/;
      nextToken = `throughput=${3200 + (seed % 3400)}rps`;
    } else {
      pattern = /\(bot-\d+\)/;
      nextToken = `(${botName})`;
    }
  }
  const m = pattern.exec(line);
  if (m) {
    const d = otDiff(m[0], nextToken);
    if (d) return { at: lineStart + m.index + d.at, del: d.del, ins: d.ins };
    return null;
  }
  // If user edited away that metric token, only update/append the trailing bot badge cleanly.
  const badge = /\(bot-\d+\)/.exec(line);
  if (badge) {
    const d = otDiff(badge[0], `(${botName})`);
    return d ? { at: lineStart + badge.index + d.at, del: d.del, ins: d.ins } : null;
  }
  return { at: end, del: 0, ins: ` (${botName})` };
}

function runCollabBotTick() {
  if (collabClients.size === 0 || collab.botCount <= 0) return;
  const batch = Math.max(1, Math.min(8, Math.ceil(collab.botCount / 14)));
  for (let b = 0; b < batch; b++) {
    const idx = collab.botCursor % collab.botCount;
    collab.botCursor = (collab.botCursor + 1) % Math.max(1, collab.botCount);
    const botName = `bot-${String(idx + 1).padStart(3, "0")}`;

    // Each bot computes its edit against the real historical text at baseSeq (lag 0..2) so OT transform is genuine.
    const lag = Math.min(idx % 3, collab.log.length);
    const baseSeq = collab.seq - lag;
    const baseText = lag > 0 ? collab.log[collab.log.length - lag].before : collab.text;
    const tag = BOT_TAGS[idx % BOT_TAGS.length];
    const lineStart = baseText.indexOf(`- ${tag}`);
    let edit = null;
    if (lineStart >= 0) {
      const lineEnd = baseText.indexOf("\n", lineStart);
      const end = lineEnd >= 0 ? lineEnd : baseText.length;
      const seed = (collab.seq * 31 + idx * 17) & 0xffff;
      edit = makeSurgicalTokenEdit(baseText, lineStart, end, tag, seed, botName);
      if (edit) collabSave(baseSeq, edit, `b${idx}_${collab.seq}_${b}`, botName);
    } else {
      // Fallback: update end of first line if user deleted the bot scratchpad
      const eol = baseText.indexOf("\n");
      const pos = eol >= 0 ? eol : baseText.length;
      const note = ` [${botName} @v${collab.seq}]`;
      const prevTag = baseText.slice(0, pos).indexOf(" [bot-");
      if (prevTag >= 0) {
        const d = otDiff(baseText.slice(prevTag, pos), note);
        if (d) edit = { at: prevTag + d.at, del: d.del, ins: d.ins };
      } else {
        edit = { at: pos, del: 0, ins: note };
      }
      if (edit) collabSave(baseSeq, edit, `bf${idx}_${collab.seq}_${b}`, botName);
    }
  }
}

function rescheduleCollabBots() {
  if (collab.botTimer) {
    clearInterval(collab.botTimer);
    collab.botTimer = null;
  }
  if (collab.botCount > 0) {
    collab.botTimer = setInterval(runCollabBotTick, collab.rateMs);
  }
}

setInterval(() => {
  if (collabClients.size === 0) return;
  collabBroadcast(`BOTS|${collab.botCount}|${collab.botCount}|${collabEditsPerSec()}|${collab.totalEdits}`);
}, 800);

// ── 2. 10,000-Entry Structured Log Store ────────────────────────────────────────

const LOG_SERVICES = ["api-gw", "auth", "billing", "search", "worker", "edge"];
const LOG_MSGS = [
  "accepted TLS 1.3 connection pool (64 workers)",
  "flushed BSOP binary batch with zero VDOM allocations",
  "cache miss on shard-04; fell back to replica read",
  "upstream latency spike exceeded p95 budget",
  "checkpoint synced cleanly; 0 dropped frames",
  "rebalanced partition ring after canary scale-up",
  "circuit breaker half-open probe succeeded",
  "rate limiter bucket throttled burst client",
  "compacted WAL segment in 4.2 ms",
  "SSE heartbeat acknowledged by edge pop",
];

function makeLogEntry(id, minsAgo) {
  const seed = (id * 2654435761) >>> 0;
  const r = seed % 20;
  const level = r === 0 ? "ERROR" : r <= 3 ? "WARN" : "INFO";
  const service = LOG_SERVICES[(seed >>> 4) % LOG_SERVICES.length];
  const ms = level === "ERROR" ? 180 + (seed % 620) : level === "WARN" ? 45 + (seed % 140) : 2 + (seed % 34);
  const msg = LOG_MSGS[(seed >>> 8) % LOG_MSGS.length];
  const base = Date.UTC(2026, 11, 28, 14, 30, 0) - minsAgo * 2000;
  const d = new Date(base);
  const time = `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}:${String(d.getUTCSeconds()).padStart(2, "0")}`;
  return { id, time, level, service, ms, msg: `[req-${id}] ${msg}` };
}

const logStore = {
  entries: Array.from({ length: 10000 }, (_, i) => makeLogEntry(i + 1, 10000 - i)),
  nextId: 10001,
};

const logClients = new Set();
let logStreamTimer = null;
let logStreamRate = 0;

function rescheduleLogStream() {
  if (logClients.size === 0) {
    if (logStreamTimer) { clearInterval(logStreamTimer); logStreamTimer = null; }
    logStreamRate = 0;
    return;
  }
  let fastest = 450;
  for (const c of logClients) {
    if (c.rate < fastest) fastest = c.rate;
  }
  if (logStreamTimer && logStreamRate === fastest) return;
  if (logStreamTimer) clearInterval(logStreamTimer);
  logStreamRate = fastest;
  logStreamTimer = setInterval(() => {
    if (logClients.size === 0) { rescheduleLogStream(); return; }
    const id = logStore.nextId++;
    const e = makeLogEntry(id, 0);
    e.time = nowTimeStr();
    logStore.entries.push(e);
    if (logStore.entries.length > 12000) logStore.entries.shift();
    const frame = `data: LOG|${e.id}|${e.time}|${e.level}|${e.service}|${e.ms}|${e.msg}\n\n`;
    for (const c of logClients) {
      if (c.res.writableEnded || c.res.destroyed) { logClients.delete(c); continue; }
      c.res.write(frame);
    }
    if (logClients.size === 0) rescheduleLogStream();
  }, fastest);
}

// ── 3. 10,000-Row SQL Data Grid Store ───────────────────────────────────────────

const DG_FIRST = ["Ada", "Maya", "Sami", "Olli", "Linnea", "Mikko", "Katri", "Nora", "Eero", "Aino", "Leo", "Sofia", "Hanna", "Juho", "Emil", "Veera"];
const DG_LAST = ["Korhonen", "Virtanen", "Maki", "Nieminen", "Laine", "Heikkinen", "Koskinen", "Jarvinen", "Lehtonen", "Salonen", "Rantanen", "Tuominen"];
const DG_DEPTS = ["eng", "design", "ops", "sales", "data"];
const DG_ROLES = {
  eng: ["Staff Eng", "Systems Eng", "WASM Eng", "Backend Eng"],
  design: ["Product Designer", "Design Systems", "UX Researcher", "Brand Lead"],
  ops: ["SRE Lead", "Infra Eng", "Security Eng", "Release Mgr"],
  sales: ["Account Exec", "Solutions Eng", "Enterprise Lead", "Partnerships"],
  data: ["ML Engineer", "Data Scientist", "Analytics Lead", "DBA"],
};
const DG_STATUS = ["active", "active", "active", "review", "remote", "leave"];

const dataGridRows = Array.from({ length: 10000 }, (_, i) => {
  const id = i + 1;
  const s = (id * 2654435761) >>> 0;
  const first = DG_FIRST[s % DG_FIRST.length];
  const last = DG_LAST[(s >>> 5) % DG_LAST.length];
  const dept = DG_DEPTS[(s >>> 10) % DG_DEPTS.length];
  const roles = DG_ROLES[dept];
  const role = roles[(s >>> 14) % roles.length];
  const salary = 72000 + ((s >>> 8) % 145) * 1000;
  const score = 55 + ((s >>> 18) % 46);
  const status = DG_STATUS[(s >>> 22) % DG_STATUS.length];
  return { id, name: `${first} ${last}`, dept, role, salary, score, status };
});
const dataGridById = new Map(dataGridRows.map((r) => [r.id, r]));

// ── 4. High-Frequency Order Book State ──────────────────────────────────────────

const BOOK_SYMBOLS = {
  "BTC-USD": { mid: 94250.5, tick: 0.5, baseQty: 0.45, dec: 2 },
  "ETH-USD": { mid: 3420.25, tick: 0.25, baseQty: 4.2, dec: 2 },
  "SOL-USD": { mid: 214.8, tick: 0.05, baseQty: 38.0, dec: 2 },
};

const orderBooks = {};
let nextOrderId = 1001;

for (const [sym, cfg] of Object.entries(BOOK_SYMBOLS)) {
  const bids = [];
  const asks = [];
  for (let i = 0; i < 16; i++) {
    bids.push({ price: cfg.mid - cfg.tick * (i + 1), size: +(cfg.baseQty * (0.6 + ((i * 7 + 3) % 11) * 0.25)).toFixed(3) });
    asks.push({ price: cfg.mid + cfg.tick * (i + 1), size: +(cfg.baseQty * (0.6 + ((i * 5 + 2) % 11) * 0.25)).toFixed(3) });
  }
  orderBooks[sym] = { sym, cfg, mid: cfg.mid, bids, asks, tickCount: 0, prevBidPct: new Array(16).fill(-1), prevAskPct: new Array(16).fill(-1) };
}

function buildBookLines(book, indicesOnly = null) {
  const lines = [];
  const spread = (book.asks[0].price - book.bids[0].price).toFixed(book.cfg.dec);
  lines.push(`SNAP|${book.sym}|${book.mid.toFixed(book.cfg.dec)}|${spread}`);

  let bidCum = 0;
  const bidTotals = book.bids.map((l) => (bidCum += l.size));
  let askCum = 0;
  const askTotals = book.asks.map((l) => (askCum += l.size));
  const maxTot = Math.max(bidCum, askCum, 0.001);

  for (let i = 0; i < 16; i++) {
    const bpct = Math.min(100, Math.round((bidTotals[i] / maxTot) * 100));
    if (!indicesOnly || indicesOnly.bids.has(i) || bpct !== book.prevBidPct[i]) {
      const l = book.bids[i];
      book.prevBidPct[i] = bpct;
      lines.push(`LVL|B|${i}|${l.price.toFixed(book.cfg.dec)}|${l.size.toFixed(3)}|${bidTotals[i].toFixed(2)}|${bpct}`);
    }
    const apct = Math.min(100, Math.round((askTotals[i] / maxTot) * 100));
    if (!indicesOnly || indicesOnly.asks.has(i) || apct !== book.prevAskPct[i]) {
      const l = book.asks[i];
      book.prevAskPct[i] = apct;
      lines.push(`LVL|A|${i}|${l.price.toFixed(book.cfg.dec)}|${l.size.toFixed(3)}|${askTotals[i].toFixed(2)}|${apct}`);
    }
  }
  return lines;
}

// ── Route Handler ───────────────────────────────────────────────────────────────

export async function handleExampleApis(req, res, url) {
  // ---- Collaborative OT Editor ----
  if (url.pathname === "/api/collab/state" && req.method === "GET") {
    const clientId = randomClientId();
    const header = `STATE|${collab.seq}|${collab.botCount}|${collab.rateMs}|${collab.totalEdits}|${clientId}\n`;
    res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
    res.end(header + collab.text);
    return true;
  }

  if (url.pathname === "/api/collab/patch" && req.method === "POST") {
    const body = await readBody(req);
    if (body.tooLarge) {
      res.writeHead(413, { "Content-Type": "text/plain" });
      res.end("payload too large");
      return true;
    }
    const raw = body.text.replace(/\r\n/g, "\n").replace(/\r/g, "");
    const p1 = raw.indexOf("|");
    const p2 = p1 >= 0 ? raw.indexOf("|", p1 + 1) : -1;
    const p3 = p2 >= 0 ? raw.indexOf("|", p2 + 1) : -1;
    const p4 = p3 >= 0 ? raw.indexOf("|", p3 + 1) : -1;
    if (p4 < 0) {
      res.writeHead(400, { "Content-Type": "text/plain" });
      res.end("bad patch body");
      return true;
    }
    const baseSeq = Number(raw.slice(0, p1)) | 0;
    const editId = sanitizePipe(raw.slice(p1 + 1, p2)) || `u_${Date.now()}`;
    const at = Number(raw.slice(p2 + 1, p3)) | 0;
    const del = Number(raw.slice(p3 + 1, p4)) | 0;
    const ins = raw.slice(p4 + 1);
    const r = collabSave(baseSeq, { at, del, ins }, editId, "You");
    if (!r.ok) {
      res.writeHead(409, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
      res.end(`CONFLICT|${collab.seq}|${escapeLine(collab.text)}\n`);
      return true;
    }
    res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
    res.end(`OK|${r.seq}|${editId}\n`);
    return true;
  }

  if (url.pathname === "/api/collab/bots" && req.method === "POST") {
    const body = await readBody(req);
    if (body.tooLarge) {
      res.writeHead(413, { "Content-Type": "text/plain" });
      res.end("payload too large");
      return true;
    }
    const raw = body.text.trim();
    const parts = raw.split("|");
    collab.botCount = Math.max(0, Math.min(100, Number(parts[0]) | 0));
    if (parts[1]) collab.rateMs = Math.max(40, Math.min(2000, Number(parts[1]) | 0));
    rescheduleCollabBots();
    collabBroadcast(`BOTS|${collab.botCount}|${collab.botCount}|${collabEditsPerSec()}|${collab.totalEdits}`);
    res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
    res.end(`OK|${collab.botCount}|${collab.rateMs}\n`);
    return true;
  }

  if (url.pathname === "/api/collab/reset" && req.method === "POST") {
    collab.text = INITIAL_COLLAB_DOC;
    collab.seq += 1;
    collab.log = [];
    collab.botCount = 0;
    rescheduleCollabBots();
    collabBroadcast(`RESET|${collab.seq}|${escapeLine(collab.text)}`);
    collabBroadcast(`BOTS|0|0|0|${collab.totalEdits}`);
    res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
    res.end(`OK|${collab.seq}\n`);
    return true;
  }

  if (url.pathname === "/api/collab/events" && req.method === "GET") {
    const since = Number(url.searchParams.get("since") || 0) | 0;
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-store",
      "Connection": "keep-alive",
    });
    res.write(": connected\n\n");
    if (since > collab.seq) {
      res.write(`data: RESET|${collab.seq}|${escapeLine(collab.text)}\n\n`);
    } else if (since > 0 && since < collab.seq) {
      const oldestSeq = collab.log.length ? collab.log[0].seq - 1 : collab.seq;
      if (since < oldestSeq) {
        res.write(`data: RESET|${collab.seq}|${escapeLine(collab.text)}\n\n`);
      } else {
        for (const e of collab.log) {
          if (e.seq > since) {
            res.write(`data: EDIT|${e.seq}|${e.editId}|${sanitizePipe(e.author)}|${e.at}|${e.del}|${escapeLine(e.ins)}\n\n`);
          }
        }
      }
    }
    res.write(`data: BOTS|${collab.botCount}|${collab.botCount}|${collabEditsPerSec()}|${collab.totalEdits}\n\n`);
    collabClients.add(res);
    req.on("close", () => collabClients.delete(res));
    return true;
  }

  // ---- Spreadsheet Streaming Presets ----
  if (url.pathname === "/api/sheet/stream" && req.method === "GET") {
    const preset = url.searchParams.get("preset") || "budget";
    const rows = [];
    if (preset === "metrics") {
      rows.push("0|0|Service", "0|1|RPS", "0|2|Errors", "0|3|p50ms", "0|4|p99ms", "0|5|Load", "0|6|Budget", "0|7|Headroom");
      for (let r = 1; r <= 30; r++) {
        const s = (r * 97 + 13) % 100;
        const rps = 1200 + s * 45;
        const err = 1 + (r % 9);
        const p50 = 4 + (r % 12);
        const p99 = p50 * 3 + (r % 15);
        rows.push(
          `${r}|0|svc-${String(r).padStart(2, "0")}`,
          `${r}|1|${rps}`,
          `${r}|2|${err}`,
          `${r}|3|${p50}`,
          `${r}|4|${p99}`,
          `${r}|5|=B${r + 1}*2+E${r + 1}`,
          `${r}|6|12000`,
          `${r}|7|=G${r + 1}-F${r + 1}`
        );
      }
      rows.push(
        "31|0|TOTAL",
        "31|1|=SUM(B2:B31)",
        "31|2|=SUM(C2:C31)",
        "31|3|=AVG(D2:D31)",
        "31|4|=AVG(E2:E31)",
        "31|5|=SUM(F2:F31)",
        "31|6|=SUM(G2:G31)",
        "31|7|=SUM(H2:H31)"
      );
    } else if (preset === "stress") {
      rows.push("0|0|Item", "0|1|Q1", "0|2|Q2", "0|3|Q3", "0|4|Q4", "0|5|Total", "0|6|Avg", "0|7|Target");
      for (let r = 1; r <= 90; r++) {
        const b = 100 + ((r * 37) % 400);
        rows.push(
          `${r}|0|SKU-${1000 + r}`,
          `${r}|1|${b}`,
          `${r}|2|${b + 25}`,
          `${r}|3|${b + 40}`,
          `${r}|4|${b + 70}`,
          `${r}|5|=SUM(B${r + 1}:E${r + 1})`,
          `${r}|6|=AVG(B${r + 1}:E${r + 1})`,
          `${r}|7|=F${r + 1}*2`
        );
      }
      rows.push(
        "91|0|GRAND",
        "91|1|=SUM(B2:B91)",
        "91|2|=SUM(C2:C91)",
        "91|3|=SUM(D2:D91)",
        "91|4|=SUM(E2:E91)",
        "91|5|=SUM(F2:F91)",
        "91|6|=AVG(G2:G91)",
        "91|7|=SUM(H2:H91)"
      );
    } else {
      rows.push(
        "0|0|Category", "0|1|Q1", "0|2|Q2", "0|3|Q3", "0|4|Q4", "0|5|Annual", "0|6|Avg/Q", "0|7|Delta",
        "1|0|Compute", "1|1|4200", "1|2|4600", "1|3|5100", "1|4|5400", "1|5|=SUM(B2:E2)", "1|6|=AVG(B2:E2)", "1|7|=E2-B2",
        "2|0|Storage", "2|1|1800", "2|2|1950", "2|3|2100", "2|4|2300", "2|5|=SUM(B3:E3)", "2|6|=AVG(B3:E3)", "2|7|=E3-B3",
        "3|0|Bandwidth", "3|1|950", "3|2|1100", "3|3|1250", "3|4|1400", "3|5|=SUM(B4:E4)", "3|6|=AVG(B4:E4)", "3|7|=E4-B4",
        "4|0|Edge CDN", "4|1|640", "4|2|710", "4|3|790", "4|4|880", "4|5|=SUM(B5:E5)", "4|6|=AVG(B5:E5)", "4|7|=E5-B5",
        "5|0|Observability", "5|1|520", "5|2|560", "5|3|610", "5|4|680", "5|5|=SUM(B6:E6)", "5|6|=AVG(B6:E6)", "5|7|=E6-B6",
        "6|0|Security", "6|1|800", "6|2|800", "6|3|850", "6|4|900", "6|5|=SUM(B7:E7)", "6|6|=AVG(B7:E7)", "6|7|=E7-B7",
        "7|0|TOTAL", "7|1|=SUM(B2:B7)", "7|2|=SUM(C2:C7)", "7|3|=SUM(D2:D7)", "7|4|=SUM(E2:E7)", "7|5|=SUM(F2:F7)", "7|6|=AVG(G2:G7)", "7|7|=SUM(H2:H7)"
      );
    }

    res.writeHead(200, {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      "Transfer-Encoding": "chunked",
    });
    const chunkCount = 4;
    const step = Math.max(1, Math.ceil(rows.length / chunkCount));
    let idx = 0;
    const sendChunk = () => {
      if (res.writableEnded || res.destroyed) return;
      const slice = rows.slice(idx, idx + step);
      idx += step;
      if (slice.length) res.write(slice.join("\n") + "\n");
      if (idx >= rows.length) res.end();
      else setTimeout(sendChunk, 35);
    };
    sendChunk();
    return true;
  }

  // ---- 10,000-Entry Live Log Explorer ----
  if (url.pathname === "/api/logs/page" && req.method === "GET") {
    const before = Number(url.searchParams.get("before") || 0) | 0;
    const after = Number(url.searchParams.get("after") || 0) | 0;
    const limit = Math.max(1, Math.min(100, Number(url.searchParams.get("limit") || 50) | 0));
    const level = (url.searchParams.get("level") || "ALL").toUpperCase();
    const q = (url.searchParams.get("q") || "").trim().toLowerCase();

    const filtered = logStore.entries.filter((e) => {
      if (level !== "ALL" && e.level !== level) return false;
      if (q && !e.msg.toLowerCase().includes(q) && !e.service.toLowerCase().includes(q)) return false;
      return true;
    });
    const total = filtered.length;
    const latestId = total ? filtered[total - 1].id : 0;

    let slice;
    let hasOlder = 0;
    let hasNewer = 0;
    if (before > 0) {
      let hi = filtered.length;
      while (hi > 0 && filtered[hi - 1].id >= before) hi--;
      const lo = Math.max(0, hi - limit);
      slice = filtered.slice(lo, hi);
      hasOlder = lo > 0 ? 1 : 0;
      hasNewer = hi < filtered.length ? 1 : 0;
    } else if (after > 0) {
      let lo = 0;
      while (lo < filtered.length && filtered[lo].id <= after) lo++;
      const hi = Math.min(filtered.length, lo + limit);
      slice = filtered.slice(lo, hi);
      hasOlder = lo > 0 ? 1 : 0;
      hasNewer = hi < filtered.length ? 1 : 0;
    } else {
      const lo = Math.max(0, filtered.length - limit);
      slice = filtered.slice(lo);
      hasOlder = lo > 0 ? 1 : 0;
      hasNewer = 0;
    }
    const lines = [`META|${total}|${hasOlder}|${latestId}|${hasNewer}`];
    for (const e of slice) {
      lines.push(`LOG|${e.id}|${e.time}|${e.level}|${e.service}|${e.ms}|${e.msg}`);
    }
    res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
    res.end(lines.join("\n") + "\n");
    return true;
  }

  if (url.pathname === "/api/logs/stream" && req.method === "GET") {
    const rate = url.searchParams.get("rate") === "burst" ? 120 : 450;
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-store",
      "Connection": "keep-alive",
    });
    res.write(": connected\n\n");
    const client = { res, rate };
    logClients.add(client);
    rescheduleLogStream();
    req.on("close", () => {
      logClients.delete(client);
      rescheduleLogStream();
    });
    return true;
  }

  // ---- Kanban Streaming Import ----
  if (url.pathname === "/api/kanban/stream" && req.method === "GET") {
    const count = Math.max(1, Math.min(500, Number(url.searchParams.get("count") || 40) | 0));
    const owners = ["Maya", "Ada", "Sami", "Olli", "Linnea", "Mikko"];
    const prios = ["P0", "P1", "P2"];
    const verbs = ["Optimize", "Audit", "Stream", "Benchmark", "Refactor", "Verify", "Wire", "Profile"];
    const nouns = ["BSOP decoder", "WASM LTO pass", "SSE reconnect", "mobile focus ring", "OT rebase", "scroll anchor", "HMR snapshot", "Brotli cache"];
    const cards = Array.from({ length: count }, (_, i) => {
      const col = i % 4;
      const prio = prios[i % prios.length];
      const owner = owners[i % owners.length];
      const title = `${verbs[i % verbs.length]} ${nouns[(i * 3) % nouns.length]} #${100 + i}`;
      return `CARD|${col}|${prio}|${owner}|${title}`;
    });
    res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "Transfer-Encoding": "chunked" });
    const step = Math.max(10, Math.ceil(count / 8));
    let idx = 0;
    const send = () => {
      if (res.writableEnded || res.destroyed) return;
      const chunk = cards.slice(idx, idx + step);
      idx += step;
      if (chunk.length) res.write(chunk.join("\n") + "\n");
      if (idx >= cards.length) res.end();
      else setTimeout(send, 30);
    };
    send();
    return true;
  }

  // ---- Outline Streaming Import ----
  if (url.pathname === "/api/outline/stream" && req.method === "GET") {
    const blocks = [
      "BLK|h1|0|0|Bloodstream Architecture Spec",
      "BLK|p|0|0|Zero-VDOM reactive DOM updates compiled from Blood to freestanding wasm32.",
      "BLK|h2|0|0|1. Binary BSOP Protocol",
      "BLK|p|1|0|All DOM mutations batch into one packed byte stream with UTF-16 string offsets.",
      "BLK|todo|1|1|Decode string table once per flush via TextDecoder",
      "BLK|todo|1|1|Support O(1) node swap via OP_SWAP",
      "BLK|code|1|0|rt.ops.swap(node_a, node_b)",
      "BLK|h2|0|0|2. Streaming Code & Data",
      "BLK|p|1|0|HTTP ReadableStream chunks feed reactive signals directly without JSPI.",
      "BLK|todo|1|1|Stream lazy WASM sub-modules with instantiateStreaming",
      "BLK|todo|1|0|Benchmark 500-block document reorder under 1 ms",
      "BLK|h2|0|0|3. Operational Transform & HMR",
      "BLK|p|1|0|State snapshots survive hot module swaps with versioned binary headers.",
      "BLK|code|1|0|w.finish_into(mut out)",
    ];
    res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "Transfer-Encoding": "chunked" });
    let idx = 0;
    const send = () => {
      if (res.writableEnded || res.destroyed) return;
      const chunk = blocks.slice(idx, idx + 4);
      idx += 4;
      if (chunk.length) res.write(chunk.join("\n") + "\n");
      if (idx >= blocks.length) res.end();
      else setTimeout(send, 40);
    };
    send();
    return true;
  }

  // ---- 10,000-Row Server-Paginated Data Grid ----
  if (url.pathname === "/api/datagrid/rows" && req.method === "GET") {
    const offset = Math.max(0, Number(url.searchParams.get("offset") || 0) | 0);
    const limit = Math.max(1, Math.min(100, Number(url.searchParams.get("limit") || 50) | 0));
    const sort = url.searchParams.get("sort") || "id";
    const dir = url.searchParams.get("dir") === "desc" ? -1 : 1;
    const sort2 = url.searchParams.get("sort2") || "id";
    const dir2 = url.searchParams.get("dir2") === "desc" ? -1 : 1;
    const dept = (url.searchParams.get("dept") || "ALL").toLowerCase();
    const q = (url.searchParams.get("q") || "").trim().toLowerCase();

    let rows = dataGridRows;
    if (dept !== "all" || q) {
      rows = rows.filter((r) => {
        if (dept !== "all" && r.dept !== dept) return false;
        if (q && !r.name.toLowerCase().includes(q) && !r.role.toLowerCase().includes(q) && !r.status.toLowerCase().includes(q) && !String(r.id).includes(q)) return false;
        return true;
      });
    } else {
      rows = rows.slice();
    }

    const cmpField = (a, b, field, d) => {
      if (field === "name") return a.name.localeCompare(b.name) * d;
      if (field === "dept") return a.dept.localeCompare(b.dept) * d;
      if (field === "salary") return (a.salary - b.salary) * d;
      if (field === "score") return (a.score - b.score) * d;
      return (a.id - b.id) * d;
    };
    if (sort !== "id" || dir === -1 || sort2 !== "id" || dir2 === -1) {
      rows.sort((a, b) => cmpField(a, b, sort, dir) || cmpField(a, b, sort2, dir2) || (a.id - b.id));
    }

    const total = rows.length;
    let sumSal = 0, sumScore = 0;
    for (let i = 0; i < total; i++) { sumSal += rows[i].salary; sumScore += rows[i].score; }
    const avgSal = total ? Math.round(sumSal / total) : 0;
    const avgScore = total ? Math.round(sumScore / total) : 0;

    const page = rows.slice(offset, offset + limit);
    const lines = [`META|${total}|${offset}|${limit}|${avgSal}|${avgScore}|${sumSal}|${sumScore}`];
    for (const r of page) {
      lines.push(`ROW|${r.id}|${r.name}|${r.dept}|${r.role}|${r.salary}|${r.score}|${r.status}`);
    }
    res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
    res.end(lines.join("\n") + "\n");
    return true;
  }

  if (url.pathname === "/api/datagrid/edit" && req.method === "POST") {
    const body = await readBody(req);
    if (body.tooLarge) {
      res.writeHead(413, { "Content-Type": "text/plain" });
      res.end("payload too large");
      return true;
    }
    const raw = body.text.trim();
    const parts = raw.split("|");
    const id = Number(parts[0]) | 0;
    const field = parts[1];
    const val = sanitizePipe(parts[2]);
    const row = dataGridById.get(id);
    if (!row) {
      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end("not found");
      return true;
    }
    if (field === "salary") row.salary = Math.max(40000, Math.min(500000, Number(val) | 0));
    else if (field === "score") row.score = Math.max(0, Math.min(100, Number(val) | 0));
    else if (field === "status" && val) row.status = val;
    res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
    res.end(`OK|${row.id}|${row.salary}|${row.score}|${row.status}\n`);
    return true;
  }

  // ---- High-Frequency Order Book & Live Tape ----
  if (url.pathname === "/api/orderbook/stream" && req.method === "GET") {
    const sym = orderBooks[url.searchParams.get("symbol")] ? url.searchParams.get("symbol") : "BTC-USD";
    const intervalMs = url.searchParams.get("speed") === "fast" ? 70 : 200;
    const book = orderBooks[sym];
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-store",
      "Connection": "keep-alive",
    });
    res.write(": connected\n\n");
    const sendSseTick = (lines) => {
      if (!lines.length) return;
      res.write(lines.map((l) => `data: ${l}`).join("\n") + "\n\n");
    };
    const initLines = buildBookLines(book);
    for (let i = 0; i < 4; i++) {
      const side = i % 2 === 0 ? "B" : "A";
      const px = (side === "B" ? book.bids[0].price : book.asks[0].price).toFixed(book.cfg.dec);
      const sz = (book.cfg.baseQty * (0.2 + i * 0.15)).toFixed(3);
      initLines.push(`TRADE|${nowTimeStr()}|${side}|${px}|${sz}`);
    }
    sendSseTick(initLines);

    const timer = setInterval(() => {
      if (res.writableEnded || res.destroyed) { clearInterval(timer); return; }
      book.tickCount += 1;
      const t = book.tickCount;
      const drift = ((t * 1103515245 + 12345) >>> 16) % 5 - 2;
      let tickLines;
      if (drift !== 0 && t % 3 === 0) {
        book.mid = Math.max(book.cfg.tick * 50, +(book.mid + drift * book.cfg.tick).toFixed(book.cfg.dec));
        for (let i = 0; i < 16; i++) {
          book.bids[i].price = +(book.mid - book.cfg.tick * (i + 1)).toFixed(book.cfg.dec);
          book.asks[i].price = +(book.mid + book.cfg.tick * (i + 1)).toFixed(book.cfg.dec);
        }
        tickLines = buildBookLines(book);
      } else {
        const dirty = { bids: new Set(), asks: new Set() };
        for (let k = 0; k < 3; k++) {
          const bi = (t * 7 + k * 5) % 16;
          const ai = (t * 5 + k * 3) % 16;
          book.bids[bi].size = Math.max(0.01, +(book.cfg.baseQty * (0.3 + ((t + bi * 3 + k) % 17) * 0.18)).toFixed(3));
          book.asks[ai].size = Math.max(0.01, +(book.cfg.baseQty * (0.3 + ((t + ai * 7 + k) % 17) * 0.18)).toFixed(3));
          dirty.bids.add(bi);
          dirty.asks.add(ai);
        }
        const minB = Math.min(...dirty.bids);
        const minA = Math.min(...dirty.asks);
        for (let i = minB; i < 16; i++) dirty.bids.add(i);
        for (let i = minA; i < 16; i++) dirty.asks.add(i);
        tickLines = buildBookLines(book, dirty);
      }
      const side = (t % 2 === 0) ? "B" : "A";
      const px = (side === "B" ? book.bids[0].price : book.asks[0].price).toFixed(book.cfg.dec);
      const sz = (book.cfg.baseQty * (0.15 + (t % 9) * 0.12)).toFixed(3);
      tickLines.push(`TRADE|${nowTimeStr()}|${side}|${px}|${sz}`);
      sendSseTick(tickLines);
    }, intervalMs);
    req.on("close", () => clearInterval(timer));
    return true;
  }

  if (url.pathname === "/api/orderbook/order" && req.method === "POST") {
    const body = await readBody(req);
    if (body.tooLarge) {
      res.writeHead(413, { "Content-Type": "text/plain" });
      res.end("payload too large");
      return true;
    }
    const raw = body.text.trim();
    const [symRaw, sideRaw, qtyRaw, pxRaw] = raw.split("|");
    const sym = orderBooks[symRaw] ? symRaw : "BTC-USD";
    const side = sideRaw === "SELL" ? "SELL" : "BUY";
    const qty = Math.max(0.001, Number(qtyRaw) || 0.1);
    const book = orderBooks[sym];
    const px = Number(pxRaw) > 0 ? Number(pxRaw) : (side === "BUY" ? book.asks[0].price : book.bids[0].price);
    const orderId = nextOrderId++;
    res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
    res.end(`FILL|${orderId}|${sym}|${side}|${qty.toFixed(3)}|${px.toFixed(book.cfg.dec)}\n`);
    return true;
  }

  return false;
}
