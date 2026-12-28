// End-to-end headless Chrome/Chromium verification and benchmark for Bloodstream.
import fs from "node:fs";
import path from "node:path";
import { spawn, execFileSync } from "node:child_process";

const ROOT = path.resolve(import.meta.dirname, "..");
const PORT = Number(process.env.PORT || 4179);
const CDP_PORT = Number(process.env.CDP_PORT || 9237);

function findChrome() {
  if (process.env.CHROME) return process.env.CHROME;
  const candidates = [
    "google-chrome",
    "chromium",
    "chromium-browser",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ];
  for (const c of candidates) {
    if (c.startsWith("/")) {
      if (fs.existsSync(c)) return c;
    } else {
      try {
        return execFileSync("which", [c], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
      } catch {}
    }
  }
  throw new Error("Chrome/Chromium not found; set CHROME=/path/to/chrome");
}

const srv = spawn("node", [path.join(ROOT, "server/server.mjs")], {
  env: { ...process.env, PORT: String(PORT) },
  stdio: ["ignore", "pipe", "pipe"],
});

await new Promise((resolve, reject) => {
  srv.stdout.on("data", (d) => { if (String(d).includes("listening")) resolve(); });
  srv.stderr.on("data", (d) => process.stderr.write(d));
  setTimeout(() => reject(new Error("server start timeout")), 5000);
});

const chrome = spawn(findChrome(), [
  "--headless=new",
  "--no-sandbox",
  "--disable-gpu",
  `--remote-debugging-port=${CDP_PORT}`,
  "about:blank",
], { stdio: ["ignore", "pipe", "pipe"] });

let wsUrl = null;
for (let i = 0; i < 40; i++) {
  try {
    const list = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json();
    const page = list.find((t) => t.type === "page");
    if (page?.webSocketDebuggerUrl) { wsUrl = page.webSocketDebuggerUrl; break; }
  } catch {}
  await new Promise((r) => setTimeout(r, 150));
}
if (!wsUrl) { chrome.kill(); srv.kill(); throw new Error("CDP target not found"); }

const ws = new WebSocket(wsUrl);
await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
let seq = 1;
const pending = new Map();
let onLoadResolve = null;
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.method === "Page.loadEventFired" && onLoadResolve) {
    const r = onLoadResolve;
    onLoadResolve = null;
    r();
  }
  if (m.id && pending.has(m.id)) {
    const { res, rej } = pending.get(m.id);
    pending.delete(m.id);
    if (m.error) rej(new Error(m.error.message));
    else res(m.result);
  }
};
const cdp = (method, params = {}) => new Promise((res, rej) => {
  const id = seq++;
  pending.set(id, { res, rej });
  ws.send(JSON.stringify({ id, method, params }));
});
const evalJs = async (expr) => {
  const r = await cdp("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
  return r.result.value;
};

await cdp("Page.enable");
const loaded = new Promise((resolve) => { onLoadResolve = resolve; });
await cdp("Page.navigate", { url: `http://127.0.0.1:${PORT}/?ex=core` });
await loaded;

try {
  const report = await evalJs(`(async () => {
    const wait = (ms) => new Promise(r => setTimeout(r, ms));
    const waitFor = async (fn, ms = 3000) => {
      const t0 = performance.now();
      while (performance.now() - t0 < ms) {
        const v = fn();
        if (v) return v;
        await wait(10);
      }
      throw new Error("timeout waiting for condition");
    };

    await waitFor(() => window.__BS_APP__ && document.querySelector('[data-bs="2"]'));
    const bootMs = window.__BS_APP__.state.bootMs;

    await waitFor(() => document.querySelector('[data-bs="8"]').textContent.startsWith("Done"));
    const streamStatus = document.querySelector('[data-bs="8"]').textContent;
    const streamLines = document.querySelector('[data-bs="10"]').textContent.trim().split("\\n").length;
    const suspenseHidden = document.querySelector('[data-bs="9"]').hidden;

    const incBtn = document.querySelector('[data-bs="3"]');
    for (let i = 0; i < 6; i++) incBtn.click();
    const sigState = {
      count: document.querySelector('[data-bs="2"]').textContent,
      x2: document.querySelector('[data-bs="4"]').textContent,
      x3: document.querySelector('[data-bs="5"]').textContent,
    };

    const tHmr0 = performance.now();
    await fetch("/__trigger_hmr?module=app", { method: "POST" });
    await waitFor(() => (window.__BS_HMR_COUNT__ || 0) >= 1);
    const hmrMs = performance.now() - tHmr0;
    const afterHmr = {
      version: window.__BS_APP__.state.version,
      count: document.querySelector('[data-bs="2"]').textContent,
      x2: document.querySelector('[data-bs="4"]').textContent,
      x3: document.querySelector('[data-bs="5"]').textContent,
    };

    const tExtra0 = performance.now();
    document.querySelector('[data-bs="11"]').click();
    await waitFor(() => document.querySelector('.bs-extra button'));
    const extraLoadMs = performance.now() - tExtra0;
    document.querySelector('.bs-extra button').click();
    document.querySelector('.bs-extra button').click();
    const extraText = document.querySelector('.bs-extra').textContent;

    const raf = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const benchClick = async (sel) => {
      const el = document.querySelector(sel);
      const t0 = performance.now();
      el.click();
      const syncMs = performance.now() - t0;
      await raf();
      const paintMs = performance.now() - t0;
      return { syncMs: +syncMs.toFixed(2), paintMs: +paintMs.toFixed(2) };
    };

    const bCreate1k = await benchClick('[data-bs="16"]');
    const rowCount = document.querySelectorAll('.bs-table tbody tr').length;
    const bUpdate10th = await benchClick('[data-bs="17"]');
    const row0Text = document.querySelector('.bs-table tbody tr:first-child .bs-lbl').textContent;
    const row1TextBefore = document.querySelector('.bs-table tbody tr:nth-child(2) .bs-lbl').textContent;
    const row998TextBefore = document.querySelector('.bs-table tbody tr:nth-child(999) .bs-lbl').textContent;

    const row500Lbl = document.querySelector('.bs-table tbody tr:nth-child(500) .bs-lbl');
    const tSel0 = performance.now();
    row500Lbl.click();
    const selSyncMs = +(performance.now() - tSel0).toFixed(2);
    const selectedId = document.querySelector('[data-bs="15"]').textContent;

    const bSwap = await benchClick('[data-bs="18"]');
    const row1TextAfter = document.querySelector('.bs-table tbody tr:nth-child(2) .bs-lbl').textContent;
    const row998TextAfter = document.querySelector('.bs-table tbody tr:nth-child(999) .bs-lbl').textContent;

    const bClear = await benchClick('[data-bs="19"]');

    // Switch and verify all 4 practical examples in-page!
    const switchTab = async (ex, readySel) => {
      document.querySelector(\`.hub-tab[data-ex="\${ex}"]\`).click();
      await waitFor(() => document.querySelector(readySel));
    };

    // 1. TodoMVC
    await switchTab("todo", ".td-input");
    const todoInput = document.querySelector(".td-input");
    todoInput.value = "Ship Bloodstream examples";
    todoInput.dispatchEvent(new Event("input", { bubbles: true }));
    document.querySelector(".td-form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    const todoCountAfterAdd = document.querySelectorAll(".td-item").length;
    const todoRemaining = document.querySelector(".td-count").textContent;
    document.querySelectorAll(".td-pill")[1].click(); // Active filter
    const todoVisibleActive = [...document.querySelectorAll(".td-item")].filter(el => !el.hidden).length;

    // 2. JS Framework Benchmark (1k + 10k)
    await switchTab("bench", '[data-bs="1"]');
    const exBench1k = await benchClick('[data-bs="1"]');
    const exBenchSwap = await benchClick('[data-bs="5"]');
    const exBench10k = await benchClick('[data-bs="2"]');
    const exBench10kRows = document.querySelectorAll(".bs-table tbody tr").length;

    // 3. Slack Clone (switch channels, search, send msg, reaction, live stream)
    await switchTab("slack", ".sl-shell");
    const slackInitMsgs = [...document.querySelectorAll(".sl-msg")].filter(el => !el.hidden).length;
    const slackInput = document.querySelector(".sl-input");
    slackInput.value = "Hello from Chromium test";
    slackInput.dispatchEvent(new Event("input", { bubbles: true }));
    document.querySelector(".sl-compose").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    const slackAfterSend = [...document.querySelectorAll(".sl-msg")].filter(el => !el.hidden).length;
    document.querySelector(".sl-rpill").click(); // react +1
    document.querySelector(".sl-feed-btn").click(); // start live feed
    await wait(1250);
    const slackLiveTotal = document.querySelectorAll(".sl-msg").length;
    document.querySelector(".sl-feed-btn").click(); // pause feed

    // 4. Fleet Monitor (live metrics stream, restart timer, log tail stream)
    await switchTab("monitor", ".mn-kpis");
    const monRows = document.querySelectorAll(".mn-tbl tbody tr").length;
    document.querySelector(".mn-tbl tbody tr:nth-child(3) button:nth-child(1)").click(); // Logs
    await waitFor(() => document.querySelector('[data-bs="13"]').textContent.startsWith("Done"));
    const monLogLines = document.querySelector('[data-bs="15"]').textContent.trim().split("\\n").length;
    document.querySelector(".mn-tbl tbody tr:nth-child(3) button:nth-child(2)").click(); // Restart
    const monRestarting = document.querySelector(".mn-tbl tbody tr:nth-child(3) .mn-pill").textContent;
    await waitFor(() => document.querySelector(".mn-tbl tbody tr:nth-child(3) .mn-pill").textContent === "healthy", 2000);
    const monRecovered = document.querySelector(".mn-tbl tbody tr:nth-child(3) .mn-pill").textContent;

    return {
      bootMs: +bootMs.toFixed(2),
      streamStatus,
      streamLines,
      suspenseHidden,
      sigState,
      hmrMs: +hmrMs.toFixed(2),
      afterHmr,
      extraLoadMs: +extraLoadMs.toFixed(2),
      extraText,
      rowCount,
      row0Text,
      selectedId,
      swapOk: row1TextAfter === row998TextBefore && row998TextAfter === row1TextBefore,
      bench: { create1k: bCreate1k, update10th: bUpdate10th, selectRow500SyncMs: selSyncMs, swap: bSwap, clear: bClear },
      examples: {
        todo: { countAfterAdd: todoCountAfterAdd, remaining: todoRemaining, visibleActive: todoVisibleActive },
        bench: { create1k: exBench1k, swap: exBenchSwap, create10k: exBench10k, rows10k: exBench10kRows },
        slack: { initVisible: slackInitMsgs, afterSend: slackAfterSend, totalWithLive: slackLiveTotal },
        monitor: { rows: monRows, logLines: monLogLines, restarting: monRestarting, recovered: monRecovered },
      },
    };
  })()`);
  console.log(JSON.stringify(report, null, 2));
  if (
    report.afterHmr.count !== "7" ||
    !report.swapOk ||
    report.rowCount !== 1000 ||
    !report.suspenseHidden ||
    report.examples.todo.countAfterAdd !== 4 ||
    report.examples.todo.visibleActive !== 3 ||
    report.examples.bench.rows10k !== 10000 ||
    report.examples.slack.afterSend !== 3 ||
    report.examples.slack.totalWithLive < 7 ||
    report.examples.monitor.rows !== 6 ||
    report.examples.monitor.logLines !== 4 ||
    report.examples.monitor.restarting !== "restarting" ||
    report.examples.monitor.recovered !== "healthy"
  ) {
    process.exitCode = 1;
  }
} finally {
  ws.close();
  chrome.kill();
  srv.kill();
}
