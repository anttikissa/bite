// Standalone loader for Bite live interactive showcase pages (`/<slug>`).
// Static SSR overviews live on `/examples/<slug>` with zero JS; live app routes
// boot bite.js + the WASM module straight into #root on load.

const root = document.getElementById("root");
const appSelect = document.getElementById("app-select");
const statEl = document.getElementById("stat");
const hmrBtn = document.getElementById("hmr-btn");
const errOverlay = document.getElementById("err-overlay");

let handle = null;
let launching = false;
let hmrConnected = false;

function setStat(text) {
  if (statEl) statEl.textContent = text;
}

function showCompileError(msg) {
  if (!errOverlay) return;
  if (!msg) {
    errOverlay.hidden = true;
    errOverlay.textContent = "";
    return;
  }
  errOverlay.hidden = false;
  errOverlay.className = "CompileError";
  errOverlay.textContent = msg;
}

function ensureAppStyle(cssFile, verQuery) {
  if (!cssFile) return Promise.resolve();
  const href = new URL(cssFile.startsWith("/") ? `.${cssFile}` : `./styles/${cssFile}`, import.meta.url).pathname;
  const existing = document.querySelector(`link[data-app-style][href^="${href}"]`);
  if (existing) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.dataset.appStyle = "";
    link.onload = resolve;
    link.onerror = () => reject(new Error(`Could not load ${href}`));
    link.href = href + verQuery;
    document.head.append(link);
  });
}

async function launchInteractive() {
  if (!root || handle || launching) return;
  launching = true;
  const wasmUrl = root.dataset.wasm;
  const qIdx = (wasmUrl || "").indexOf("?");
  const baseWasmUrl = qIdx >= 0 ? wasmUrl.slice(0, qIdx) : (wasmUrl || "");
  const verQuery = qIdx >= 0 ? wasmUrl.slice(qIdx) : "";
  const cssFile = root.dataset.style || "";
  const fullbleed = root.dataset.fullbleed === "1";
  const viewportLock = root.dataset.app === "kanban" || root.dataset.app === "editor";
  const errBox = document.getElementById("launch-err");

  if (errBox) {
    errBox.hidden = true;
    errBox.textContent = "";
  }
  setStat("Loading WASM...");

  const savedScrollX = window.scrollX;
  const savedScrollY = window.scrollY;
  const t0 = performance.now();

  try {
    const bridgePromise =
      root.dataset.app === "bite-106" ? import(`./bite-106/bridge.js${verQuery}`) :
      root.dataset.app === "snack" ? import(`./snack/bridge.js${verQuery}`) :
      root.dataset.app === "device" ? import(`./device/bridge.js${verQuery}`) :
      root.dataset.app === "kanban" ? import(`./kanban/bridge.js${verQuery}`) :
      undefined;
    const [{ mountModule, connectHmr }, bridge] = await Promise.all([
      import(`./bite.js${verQuery}`),
      bridgePromise,
      ensureAppStyle(cssFile, verQuery),
    ]);

    if (fullbleed) document.documentElement.classList.add("app-fullbleed");
    if (viewportLock) document.documentElement.classList.add("app-viewport");

    const nextHandle = await mountModule(wasmUrl, root, {
      bridge,
      base: root.dataset.base,
      nested: root.dataset.nested.split(" ").filter(Boolean),
      onStatus: (s) => {
        if (s && s.message) setStat(s.message);
      },
      onError: (e) => showCompileError(String(e?.message || e)),
    });

    handle = nextHandle;
    const ms = Math.round(performance.now() - t0);
    setStat(`WASM · ${ms} ms`);

    if (!fullbleed && (savedScrollX || savedScrollY)) {
      window.scrollTo(savedScrollX, savedScrollY);
    }

    if (hmrBtn) {
      hmrBtn.hidden = false;
      hmrBtn.addEventListener("click", async () => {
        if (!handle) return;
        const h0 = performance.now();
        const target = handle;
        await target.hotReload(`${baseWasmUrl}?v=${Date.now()}`);
        if (handle !== target) return;
        setStat(`HMR swap ${(performance.now() - h0).toFixed(1)} ms (v${handle.state.version})`);
      });
    }

    if (!hmrConnected) {
      hmrConnected = true;
      connectHmr(async (msg) => {
        if (msg.type === "error") {
          showCompileError(msg.message);
          return;
        }
        if (msg.type === "server") {
          showCompileError("");
          return;
        }
        if (msg.type === "css") {
          showCompileError("");
          for (const href of msg.files) {
            const link = document.querySelector(`link[rel="stylesheet"][href^="${href}"]`);
            if (link) link.href = `${href}?t=${msg.ts}`;
          }
          setStat("CSS updated");
          return;
        }
        if (msg.type === "wasm" && handle) {
          showCompileError("");
          if (msg.targets && !msg.targets.includes(baseWasmUrl)) return;
          const h0 = performance.now();
          const target = handle;
          await target.hotReload(`${baseWasmUrl}?v=${msg.version}`);
          if (handle !== target) return;
          setStat(`HMR v${msg.version} · ${msg.ms} ms + ${(performance.now() - h0).toFixed(1)} ms`);
        }
      });
    }
  } catch (err) {
    launching = false;
    document.documentElement.classList.remove("app-fullbleed", "app-viewport");
    setStat("Load failed");
    if (errBox) {
      errBox.hidden = false;
      errBox.textContent = `Could not start interactive app: ${err?.message || err}`;
    }
  }
}

if (appSelect) {
  appSelect.addEventListener("change", () => {
    const dest = appSelect.value;
    if (!dest) return;
    location.assign(dest);
  });
}

if (root && root.dataset.wasm) {
  launchInteractive();
}

if (window.visualViewport) {
  const doc = document.documentElement;
  const vv = window.visualViewport;
  const syncKb = () => {
    const ae = document.activeElement;
    const focused = !!ae && ae.matches("input:not([type='checkbox']), textarea");
    const h = Math.round(vv.height);
    const top = Math.max(0, Math.round(vv.offsetTop));
    const full = Math.round(doc.clientHeight);
    const kb = focused && (full - h) > 100;
    doc.classList.toggle("kb", kb);
    if (kb) {
      doc.style.setProperty("--kb-top", `${top}px`);
      doc.style.setProperty("--kb-h", `${h}px`);
    } else {
      doc.style.removeProperty("--kb-top");
      doc.style.removeProperty("--kb-h");
    }
  };
  vv.addEventListener("resize", syncKb);
  vv.addEventListener("scroll", syncKb);
  document.addEventListener("focusin", () => { syncKb(); setTimeout(syncKb, 250); });
  document.addEventListener("focusout", () => { setTimeout(syncKb, 60); setTimeout(syncKb, 300); });
}

const isTextField = (el) => el instanceof HTMLElement && el.matches('input:not([type="checkbox"],[type="radio"],[type="range"],[type="button"],[type="submit"],[type="reset"],[type="file"],[type="color"]),textarea,[contenteditable=""],[contenteditable="true"]');
const clearIosUndo = () => {
  if (isTextField(document.activeElement)) return;
  const f = document.createElement("iframe");
  f.setAttribute("aria-hidden", "true");
  f.tabIndex = -1;
  f.src = "about:blank";
  f.style.cssText = "position:fixed;width:0;height:0;border:0;opacity:0;pointer-events:none";
  document.body.appendChild(f);
  void f.contentDocument;
  f.remove();
};
document.addEventListener("focusout", (e) => {
  if (!isTextField(e.target)) return;
  setTimeout(clearIosUndo, 0);
  setTimeout(clearIosUndo, 350);
});
document.addEventListener("close", (e) => {
  if (e.target instanceof HTMLDialogElement) clearIosUndo();
}, true);
document.addEventListener("visibilitychange", () => {
  const ae = document.activeElement;
  if (document.hidden && isTextField(ae) && !(ae.value ?? ae.textContent)) ae.blur();
  clearIosUndo();
});
window.addEventListener("pageshow", clearIosUndo);

function reportActivity() {
  const report = (event, detail = "") => {
    fetch(`/api/activity?event=${event}&page=${encodeURIComponent(location.pathname)}${detail}`, {
      method: "POST",
      keepalive: true,
    }).catch(() => {});
  };

  const firstUse = (e) => {
    if (!e.isTrusted) return;
    removeEventListener("pointerdown", firstUse, true);
    removeEventListener("keydown", firstUse, true);
    report("use", `&by=${e.type === "keydown" ? "key" : "pointer"}`);
  };
  addEventListener("pointerdown", firstUse, true);
  addEventListener("keydown", firstUse, true);

  let page = location.pathname;
  const pageChanged = () => {
    if (location.pathname === page) return;
    page = location.pathname;
    report("page");
  };
  const pushState = history.pushState;
  history.pushState = function (...args) {
    pushState.apply(this, args);
    pageChanged();
  };
  addEventListener("popstate", pageChanged);

  let shownAt = document.hidden ? 0 : performance.now();
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      shownAt = performance.now();
      return;
    }
    const seconds = shownAt ? Math.round((performance.now() - shownAt) / 1000) : 0;
    shownAt = 0;
    if (seconds > 0) report("time", `&seconds=${seconds}`);
  });
}

if (root && root.dataset.wasm) reportActivity();
