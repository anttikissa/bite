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
  "--window-size=1280,820",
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
    const raf = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const waitFor = async (fn, ms = 4000) => {
      const t0 = performance.now();
      while (performance.now() - t0 < ms) {
        const v = fn();
        if (v) return v;
        await wait(15);
      }
      throw new Error("timeout waiting for condition");
    };
    const isVis = (el) => !!el && getComputedStyle(el).display !== "none";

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
    await waitFor(() => document.querySelector('.Extra button'));
    const extraLoadMs = performance.now() - tExtra0;
    document.querySelector('.Extra button').click();
    document.querySelector('.Extra button').click();
    const extraText = document.querySelector('.Extra').textContent;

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
    const rowCount = document.querySelectorAll('.Table tbody tr').length;
    const bUpdate10th = await benchClick('[data-bs="17"]');
    const row0Text = document.querySelector('.Table tbody tr:first-child .label').textContent;
    const row1TextBefore = document.querySelector('.Table tbody tr:nth-child(2) .label').textContent;
    const row998TextBefore = document.querySelector('.Table tbody tr:nth-child(999) .label').textContent;

    const row500Lbl = document.querySelector('.Table tbody tr:nth-child(500) .label');
    const tSel0 = performance.now();
    row500Lbl.click();
    const selSyncMs = +(performance.now() - tSel0).toFixed(2);
    const selectedId = document.querySelector('[data-bs="15"]').textContent;

    const bSwap = await benchClick('[data-bs="18"]');
    const row1TextAfter = document.querySelector('.Table tbody tr:nth-child(2) .label').textContent;
    const row998TextAfter = document.querySelector('.Table tbody tr:nth-child(999) .label').textContent;
    const bClear = await benchClick('[data-bs="19"]');

    const switchTab = async (ex, readySel) => {
      document.querySelector(\`.Header [data-ex="\${ex}"]\`).click();
      await waitFor(() => document.querySelector(readySel));
    };
    const clickHmr = async () => {
      const prevVer = window.__BS_APP__.state.version;
      document.getElementById("hub-hmr").click();
      await waitFor(() => window.__BS_APP__.state.version > prevVer);
    };

    // 1. TodoMVC (+ full HMR state preservation)
    await switchTab("todo", ".Todo .input");
    const todoInput = document.querySelector(".Todo .input");
    todoInput.value = "Ship Bloodstream examples";
    todoInput.dispatchEvent(new Event("input", { bubbles: true }));
    document.querySelector(".Todo .form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    todoInput.value = "Draft survives HMR";
    todoInput.dispatchEvent(new Event("input", { bubbles: true }));
    document.querySelectorAll(".Todo .filters .Button")[1].click(); // Active filter
    await clickHmr();
    const todoCountAfterAdd = document.querySelectorAll(".Todo .item").length;
    const todoRemaining = document.querySelector(".Todo .count").textContent;
    const todoVisibleActive = [...document.querySelectorAll(".Todo .item")].filter(isVis).length;
    const todoDraftAfterHmr = document.querySelector(".Todo .input").value;
    const todoHasAdded = [...document.querySelectorAll(".Todo .text")].some(el => el.textContent === "Ship Bloodstream examples");

    // 2. JS Framework Benchmark (1k, swap, select, HMR preserves rows & selection, 10k)
    await switchTab("bench", '.Bench [data-bs="1"]');
    const exBench1k = await benchClick('.Bench [data-bs="1"]');
    const exBenchSwap = await benchClick('.Bench [data-bs="5"]');
    document.querySelector(".Table tbody tr:nth-child(2) .label").click();
    const benchRow1BeforeHmr = document.querySelector(".Table tbody tr:nth-child(2) .label").textContent;
    const benchSelBeforeHmr = document.querySelector('.Bench [data-bs="8"]').textContent;
    await clickHmr();
    const benchRowsAfterHmr = document.querySelectorAll(".Table tbody tr").length;
    const benchRow1AfterHmr = document.querySelector(".Table tbody tr:nth-child(2) .label").textContent;
    const benchSelAfterHmr = document.querySelector('.Bench [data-bs="8"]').textContent;
    const exBench10k = await benchClick('.Bench [data-bs="2"]');
    const exBench10kRows = document.querySelectorAll(".Table tbody tr").length;

    // 3. Slack Clone: 5,200 msgs/ch on server, HTTP GET pagination, 200-msg DOM eviction,
    //    sacred scroll anchor, send scrolls to bottom & clears search, SSE live past-message edit!
    await switchTab("slack", ".Chat .feed");
    await waitFor(() => document.querySelectorAll(".Chat .Message").length === 50);
    await raf();
    const feed = document.querySelector(".Chat .feed");
    const initDistBottom = Math.abs((feed.scrollHeight - feed.clientHeight) - feed.scrollTop);
    const initIds = () => [...document.querySelectorAll(".Chat .Message")].map(el => Number(el.dataset.msgId));
    const slackInitCount = initIds().length;
    const slackInitMaxId = Math.max(...initIds());

    // Holy Rule #1: Send with active search clears search, mounts sync, scrolls to bottom
    const searchEl = document.querySelector(".Chat .search");
    searchEl.value = "architecture";
    searchEl.dispatchEvent(new Event("input", { bubbles: true }));
    await waitFor(() => location.search.includes("q=architecture"));
    await wait(120);
    const slackInput = document.querySelector(".Chat .input");
    slackInput.value = "Hello from Chromium test";
    slackInput.dispatchEvent(new Event("input", { bubbles: true }));
    document.querySelector(".Chat .composer").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await raf();
    const searchClearedAfterSend = searchEl.value === "";
    const sendDistBottom = Math.abs((feed.scrollHeight - feed.clientHeight) - feed.scrollTop);
    await waitFor(() => [...document.querySelectorAll(".Chat .Message .text")].some(el => el.textContent === "Hello from Chromium test"));

    // Channel switch -> #engineering loads fresh server page, never leaks #general message, updates URL
    document.querySelectorAll(".Chat .channel")[1].click();
    await waitFor(() => document.querySelector(".Chat .channel-info h2").textContent === "# engineering" && document.querySelectorAll(".Chat .Message").length === 50);
    await raf();
    const engUrlOk = location.search.includes("ch=engineering");
    const engLeakedGeneral = [...document.querySelectorAll(".Chat .Message .text")].some(el => el.textContent === "Hello from Chromium test");
    const engStartMaxId = Math.max(...initIds());

    // Scroll back 1,000+ messages in #engineering -> verify DOM stays <= 200 AND zero scroll jump on prepend!
    let maxDomSeen = 0;
    let maxAnchorDriftPx = 0;
    let steps = 0;
    while (steps < 28) {
      const idsBefore = initIds();
      const oldestBefore = idsBefore[0];
      if (engStartMaxId - oldestBefore >= 1050) break;
      // Pick current top anchor node & scroll up near top edge to trigger HTTP GET before=oldestBefore
      feed.scrollTop = 100;
      feed.dispatchEvent(new Event("scroll"));
      await raf();
      const anchorEl = document.querySelector(\`.Chat .Message[data-msg-id="\${oldestBefore}"]\`);
      const yBefore = anchorEl ? anchorEl.getBoundingClientRect().top : 0;
      await waitFor(() => {
        const cur = initIds();
        return cur.length > 0 && cur[0] < oldestBefore;
      }, 4000);
      await raf();
      const domNow = document.querySelectorAll(".Chat .Message").length;
      if (domNow > maxDomSeen) maxDomSeen = domNow;
      const anchorAfter = document.querySelector(\`.Chat .Message[data-msg-id="\${oldestBefore}"]\`);
      if (anchorAfter) {
        const drift = Math.abs(anchorAfter.getBoundingClientRect().top - yBefore);
        if (drift > maxAnchorDriftPx) maxAnchorDriftPx = drift;
      }
      steps++;
    }
    const scrolledBackIds = initIds();
    const scrolledBackDistance = engStartMaxId - scrolledBackIds[0];
    const jumpVisibleWhenScrolledUp = isVis(document.querySelector(".Chat .jump-bar"));

    // SSE live edit of a PAST message in the currently mounted deep-history window WITHOUT moving scroll!
    const visibleMidId = scrolledBackIds[Math.min(5, scrolledBackIds.length - 1)];
    const refAnchorId = scrolledBackIds[Math.min(12, scrolledBackIds.length - 1)];
    const refAnchorEl = document.querySelector(\`.Chat .Message[data-msg-id="\${refAnchorId}"]\`);
    // Scroll refAnchorEl into view inside feed
    feed.scrollTop = Math.max(0, refAnchorEl.offsetTop - 80);
    feed.dispatchEvent(new Event("scroll"));
    await raf();
    const refYBeforeEdit = refAnchorEl.getBoundingClientRect().top;
    await fetch("/api/slack/edit", {
      method: "POST",
      body: \`1|\${visibleMidId}|Edited via live SSE while 1000+ msgs back in history!\`,
    });
    await waitFor(() => {
      const el = document.querySelector(\`.Chat .Message[data-msg-id="\${visibleMidId}"] .text\`);
      return el && el.textContent.includes("Edited via live SSE");
    }, 3000);
    await raf();
    const editedBadgeVis = isVis(document.querySelector(\`.Chat .Message[data-msg-id="\${visibleMidId}"] .edited\`));
    const refYAfterEdit = refAnchorEl.getBoundingClientRect().top;
    const editAnchorDriftPx = Math.abs(refYAfterEdit - refYBeforeEdit);

    // Jump to latest -> returns to #5200+ at bottom
    document.querySelector(".Chat .jump-bar .Button").click();
    await waitFor(() => Math.max(...initIds()) >= engStartMaxId);
    await raf();
    const afterJumpMaxId = Math.max(...initIds());
    const afterJumpDistBottom = Math.abs((feed.scrollHeight - feed.clientHeight) - feed.scrollTop);

    // Cmd/Ctrl+F focuses .Chat .search
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "f", ctrlKey: true, cancelable: true }));
    const ctrlFFocusedSearch = document.activeElement === document.querySelector(".Chat .search");

    // HMR on Slack preserves active channel (#engineering) and draft
    const slackInput2 = document.querySelector(".Chat .input");
    slackInput2.value = "Draft survives Slack HMR";
    slackInput2.dispatchEvent(new Event("input", { bubbles: true }));
    await clickHmr();
    await waitFor(() => document.querySelectorAll(".Chat .Message").length === 50);
    const slackChanAfterHmr = document.querySelector(".Chat .channel-info h2").textContent;
    const slackDraftAfterHmr = document.querySelector(".Chat .input").value;

    // 4. Fleet Monitor (live metrics stream, filter, HMR preserves filter, restart timer, log tail)
    await switchTab("monitor", ".Monitor .kpis");
    const monRows = document.querySelectorAll(".Monitor .Table tbody tr").length;
    document.querySelectorAll(".Monitor .Card .row .Button")[1].click(); // Degraded filter
    await clickHmr();
    const monFilterAfterHmr = document.querySelectorAll(".Monitor .Card .row .Button")[1].classList.contains("active");
    document.querySelectorAll(".Monitor .Card .row .Button")[0].click(); // All filter
    document.querySelector(".Monitor .Table tbody tr:nth-child(3) button:nth-child(1)").click(); // Logs
    await waitFor(() => document.querySelector('.Monitor [data-bs="13"]').textContent.startsWith("Done"));
    const monLogLines = document.querySelector('.Monitor [data-bs="15"]').textContent.trim().split("\\n").length;
    document.querySelector(".Monitor .Table tbody tr:nth-child(3) button:nth-child(2)").click(); // Restart
    const monRestarting = document.querySelector(".Monitor .Table tbody tr:nth-child(3) .status").textContent;
    await waitFor(() => document.querySelector(".Monitor .Table tbody tr:nth-child(3) .status").textContent === "healthy", 2000);
    const monRecovered = document.querySelector(".Monitor .Table tbody tr:nth-child(3) .status").textContent;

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
        todo: { countAfterAdd: todoCountAfterAdd, remaining: todoRemaining, visibleActive: todoVisibleActive, draftAfterHmr: todoDraftAfterHmr, hasAddedAfterHmr: todoHasAdded },
        bench: { create1k: exBench1k, swap: exBenchSwap, hmrPreserved: benchRowsAfterHmr === 1000 && benchRow1AfterHmr === benchRow1BeforeHmr && benchSelAfterHmr === benchSelBeforeHmr, create10k: exBench10k, rows10k: exBench10kRows },
        slack: {
          initCount: slackInitCount,
          initMaxId: slackInitMaxId,
          initDistBottom: +initDistBottom.toFixed(1),
          searchClearedAfterSend,
          sendDistBottom: +sendDistBottom.toFixed(1),
          engUrlOk,
          engLeakedGeneral,
          scrolledBackDistance,
          maxDomSeen,
          maxAnchorDriftPx: +maxAnchorDriftPx.toFixed(2),
          jumpVisibleWhenScrolledUp,
          editedBadgeVis,
          editAnchorDriftPx: +editAnchorDriftPx.toFixed(2),
          afterJumpMaxId,
          afterJumpDistBottom: +afterJumpDistBottom.toFixed(1),
          ctrlFFocusedSearch,
          slackChanAfterHmr,
          slackDraftAfterHmr,
        },
        monitor: { rows: monRows, filterAfterHmr: monFilterAfterHmr, logLines: monLogLines, restarting: monRestarting, recovered: monRecovered },
      },
    };
  })()`);
  console.log(JSON.stringify(report, null, 2));
  const sl = report.examples.slack;
  if (
    report.afterHmr.count !== "7" ||
    !report.swapOk ||
    report.rowCount !== 1000 ||
    !report.suspenseHidden ||
    report.examples.todo.countAfterAdd !== 4 ||
    report.examples.todo.visibleActive !== 3 ||
    report.examples.todo.draftAfterHmr !== "Draft survives HMR" ||
    !report.examples.todo.hasAddedAfterHmr ||
    !report.examples.bench.hmrPreserved ||
    report.examples.bench.rows10k !== 10000 ||
    sl.initCount !== 50 ||
    sl.initMaxId < 5200 ||
    sl.initDistBottom > 4 ||
    !sl.searchClearedAfterSend ||
    sl.sendDistBottom > 4 ||
    !sl.engUrlOk ||
    sl.engLeakedGeneral ||
    sl.scrolledBackDistance < 1000 ||
    sl.maxDomSeen > 200 ||
    sl.maxAnchorDriftPx > 2 ||
    !sl.jumpVisibleWhenScrolledUp ||
    !sl.editedBadgeVis ||
    sl.editAnchorDriftPx > 2 ||
    sl.afterJumpMaxId < 5200 ||
    sl.afterJumpDistBottom > 4 ||
    !sl.ctrlFFocusedSearch ||
    sl.slackChanAfterHmr !== "# engineering" ||
    sl.slackDraftAfterHmr !== "Draft survives Slack HMR" ||
    report.examples.monitor.rows !== 6 ||
    !report.examples.monitor.filterAfterHmr ||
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
