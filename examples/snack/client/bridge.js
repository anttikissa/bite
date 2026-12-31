// Snack client JS bridge for feed reading gestures, sticky unread divider,
// scroll anchoring, feed scroll commands, and clipboard copy.

const TD = new TextDecoder("utf-8", { ignoreBOM: true });

function readU32Str(data, off) {
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const len = dv.getUint32(off, true);
  const start = off + 4;
  return [TD.decode(data.subarray(start, start + len)), start + len];
}

function feedWatch({ el, emit }) {
  if (!el) return;
  const st = {
    forward: false,
    touchY: null,
    draggingBar: false,
    prevTop: el.scrollTop || 0,
    progUntil: 0,
    raf: 0,
    fwdTimer: 0,
    anchor: null,
    pinnedBottom: false,
  };
  const armForwardReset = () => {
    if (st.fwdTimer) clearTimeout(st.fwdTimer);
    st.fwdTimer = setTimeout(() => {
      st.fwdTimer = 0;
      if (st.touchY === null && !st.draggingBar) st.forward = false;
    }, 220);
  };
  const syncUnreadLine = () => {
    const line = el.querySelector(".UnreadLine > .line");
    const pill = el.querySelector(".UnreadLine > .dock > .pill");
    if (!line || !pill) return;
    const y = line.getBoundingClientRect().top + 13 - el.getBoundingClientRect().top;
    const away = y < 21 || y > el.clientHeight - 38;
    line.style.setProperty("--gap", pill.offsetWidth / 2 + "px");
    pill.classList.toggle("stuck", away);
    line.classList.toggle("away", away);
  };
  const captureAnchor = () => {
    if (!el.clientHeight) return;
    const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (dist < 40 && !el.querySelector(".newer-status")) {
      st.pinnedBottom = true;
      st.anchor = null;
      return;
    }
    st.pinnedBottom = false;
    const fr = el.getBoundingClientRect();
    const rows = el.querySelectorAll("[data-msg-id], .UnreadLine > .line");
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i].getBoundingClientRect();
      if (r.bottom > fr.top + 1) {
        st.anchor = { el: rows[i], off: r.top - fr.top };
        return;
      }
    }
  };
  const keepAnchor = () => {
    if (!el.clientHeight) return;
    if (st.pinnedBottom && !el.querySelector(".newer-status")) {
      st.progUntil = performance.now() + 120;
      el.scrollTop = el.scrollHeight;
      st.prevTop = el.scrollTop;
    } else if (st.anchor && st.anchor.el && st.anchor.el.isConnected) {
      const dy = st.anchor.el.getBoundingClientRect().top - el.getBoundingClientRect().top - st.anchor.off;
      if (Math.abs(dy) > 0.5) {
        st.progUntil = performance.now() + 120;
        el.scrollTop = Math.max(0, el.scrollTop + dy);
        st.prevTop = el.scrollTop;
      }
    }
    syncUnreadLine();
  };
  st.syncUnreadLine = syncUnreadLine;
  st.keepAnchor = keepAnchor;
  el.__snackFeed = st;

  const lastSeenId = () => {
    if (!el.clientHeight) return 0n;
    const rows = el.querySelectorAll("[data-msg-id]");
    if (!rows.length) return 0n;
    const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (dist < 40) {
      const v = Number(rows[rows.length - 1].getAttribute("data-msg-id") || 0);
      return Number.isFinite(v) && v > 0 ? BigInt(Math.trunc(v)) : 0n;
    }
    const limit = el.getBoundingClientRect().bottom + 2;
    for (let i = rows.length - 1; i >= 0; i--) {
      if (rows[i].getBoundingClientRect().bottom <= limit) {
        const v = Number(rows[i].getAttribute("data-msg-id") || 0);
        if (Number.isFinite(v) && v > 0) return BigInt(Math.trunc(v));
      }
    }
    return 0n;
  };

  const send = (kind, msgId, deliberate) => {
    if (!el.clientHeight) return;
    const dist = Math.max(0, el.scrollHeight - el.scrollTop - el.clientHeight);
    const atBottom = dist < 40;
    const out = new Uint8Array(18);
    const dv = new DataView(out.buffer);
    out[0] = kind;
    out[1] = (atBottom ? 1 : 0) | (deliberate ? 2 : 0) | (st.forward ? 4 : 0);
    dv.setBigUint64(2, msgId || 0n, true);
    dv.setFloat32(10, dist, true);
    dv.setFloat32(14, el.scrollTop || 0, true);
    emit(out);
  };

  const onWheel = (e) => {
    if (e.ctrlKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
    if (e.deltaY > 0) {
      st.forward = true;
      armForwardReset();
      send(1, lastSeenId(), true);
    } else if (e.deltaY < 0) {
      st.forward = false;
      send(2, 0n, false);
    }
  };
  const onTouchStart = (e) => {
    st.forward = false;
    st.touchY = e.touches && e.touches.length ? e.touches[0].clientY : null;
    send(3, 0n, false);
  };
  const onTouchMove = (e) => {
    if (st.touchY === null || !e.touches || e.touches.length !== 1) return;
    const dy = st.touchY - e.touches[0].clientY;
    if (dy >= 24) {
      st.forward = true;
      send(1, lastSeenId(), true);
    } else if (dy < 0) {
      st.forward = false;
      send(2, 0n, false);
    }
  };
  const onTouchEnd = (e) => {
    st.touchY = null;
    if (e.type === "touchcancel") st.forward = false;
    else if (st.forward) armForwardReset();
    send(4, lastSeenId(), false);
  };
  const onScroll = () => {
    syncUnreadLine();
    const top = el.scrollTop || 0;
    const prog = performance.now() < st.progUntil;
    if (!prog) {
      if (top < st.prevTop - 4) st.forward = false;
      else if (st.draggingBar && top > st.prevTop + 2) st.forward = true;
      captureAnchor();
    }
    if (st.forward) armForwardReset();
    st.prevTop = top;
    if (st.raf) return;
    st.raf = requestAnimationFrame(() => {
      st.raf = 0;
      syncUnreadLine();
      if (st.forward) send(1, lastSeenId(), true);
    });
  };
  const onInteract = (e) => {
    const target = e.target;
    if (!target || typeof target.closest !== "function") return;
    if (e.type === "pointerdown" && target === el) {
      st.draggingBar = true;
      return;
    }
    const row = target.closest("[data-msg-id]");
    if (!row || target.closest(".mark-unread, .UnreadLine") || e.altKey) return;
    if (e.type === "click" && !target.closest("button, a")) return;
    const v = Number(row.getAttribute("data-msg-id") || 0);
    if (Number.isFinite(v) && v > 0) send(5, BigInt(Math.trunc(v)), e.type !== "pointerdown");
  };
  const onWinUp = () => { st.draggingBar = false; };

  el.addEventListener("wheel", onWheel, { passive: true });
  el.addEventListener("touchstart", onTouchStart, { passive: true });
  el.addEventListener("touchmove", onTouchMove, { passive: true });
  el.addEventListener("touchend", onTouchEnd, { passive: true });
  el.addEventListener("touchcancel", onTouchEnd, { passive: true });
  el.addEventListener("scroll", onScroll, { passive: true });
  el.addEventListener("pointerdown", onInteract, true);
  el.addEventListener("click", onInteract, true);
  window.addEventListener("pointerup", onWinUp, { passive: true });

  const mo = new MutationObserver(() => requestAnimationFrame(keepAnchor));
  mo.observe(el, { childList: true, subtree: true });
  let ro = null;
  if (typeof ResizeObserver === "function") {
    ro = new ResizeObserver(() => requestAnimationFrame(keepAnchor));
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
  }
  requestAnimationFrame(syncUnreadLine);

  return () => {
    if (st.raf) cancelAnimationFrame(st.raf);
    if (st.fwdTimer) clearTimeout(st.fwdTimer);
    el.removeEventListener("wheel", onWheel);
    el.removeEventListener("touchstart", onTouchStart);
    el.removeEventListener("touchmove", onTouchMove);
    el.removeEventListener("touchend", onTouchEnd);
    el.removeEventListener("touchcancel", onTouchEnd);
    el.removeEventListener("scroll", onScroll);
    el.removeEventListener("pointerdown", onInteract, true);
    el.removeEventListener("click", onInteract, true);
    window.removeEventListener("pointerup", onWinUp);
    mo.disconnect();
    if (ro) ro.disconnect();
    if (el.__snackFeed === st) delete el.__snackFeed;
  };
}

function feedCall({ el, data }) {
  if (!el || data.length < 4) return;
  const [method, next] = readU32Str(data, 0);
  const arg = TD.decode(data.subarray(next));
  const st = el.__snackFeed;
  if (method === "scrollToChild") {
    const [sel, offStr, beh] = arg.split("|");
    const child = sel ? el.querySelector(sel) : null;
    if (!child) return;
    const off = Number(offStr || 0) || 0;
    const top = Math.max(0, child.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop - off);
    if (st) {
      st.progUntil = performance.now() + (beh === "smooth" ? 900 : 200);
      st.pinnedBottom = false;
      st.anchor = { el: child, off };
    }
    if (beh === "smooth") el.scrollTo({ top, behavior: "smooth" });
    else el.scrollTop = top;
    if (st) {
      st.prevTop = el.scrollTop;
      requestAnimationFrame(st.syncUnreadLine);
    }
    return;
  }
  if (method === "scrollToTop") {
    const [beh, guard] = arg.split("|");
    if (guard === "unless-input-overflows") {
      const ae = document.activeElement;
      if (ae && (ae.tagName === "TEXTAREA" || ae.tagName === "INPUT") && ae.scrollHeight > ae.clientHeight + 2) return;
    }
    if (st) {
      st.progUntil = performance.now() + (beh === "smooth" ? 900 : 200);
      st.pinnedBottom = false;
      st.forward = false;
      st.anchor = null;
    }
    if (beh === "smooth") el.scrollTo({ top: 0, behavior: "smooth" });
    else el.scrollTop = 0;
    if (st) {
      st.prevTop = el.scrollTop;
      requestAnimationFrame(st.syncUnreadLine);
    }
    return;
  }
  if (method === "scrollToBottom") {
    const [beh, guard] = arg.split("|");
    if (guard === "unless-input-overflows") {
      const ae = document.activeElement;
      if (ae && (ae.tagName === "TEXTAREA" || ae.tagName === "INPUT") && ae.scrollHeight > ae.clientHeight + 2) return;
    }
    if (st) {
      st.progUntil = performance.now() + (beh === "smooth" ? 900 : 200);
      st.pinnedBottom = true;
      st.anchor = null;
    }
    if (beh === "smooth") el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    else el.scrollTop = el.scrollHeight;
    if (st) {
      st.prevTop = el.scrollTop;
      requestAnimationFrame(st.syncUnreadLine);
    }
    return;
  }
  if (method === "scrollByPage") {
    const dir = Number(arg || 0) < 0 ? -1 : 1;
    const step = Math.max(120, Math.round((el.clientHeight || 400) * 0.85)) * dir;
    const maxTop = Math.max(0, el.scrollHeight - el.clientHeight);
    const nextTop = Math.max(0, Math.min(maxTop, el.scrollTop + step));
    if (st) {
      st.progUntil = performance.now() + 500;
      st.anchor = null;
      st.forward = dir > 0;
      st.pinnedBottom = dir > 0 && (maxTop - nextTop) < 40 && !el.querySelector(".newer-status");
    }
    el.scrollTo({ top: nextTop, behavior: "smooth" });
    if (st) {
      st.prevTop = el.scrollTop;
      requestAnimationFrame(st.syncUnreadLine);
    }
    return;
  }
  if (method === "setFeedForward") {
    if (st) {
      st.forward = arg === "1";
      if (arg === "1") {
        if (st.fwdTimer) clearTimeout(st.fwdTimer);
        st.fwdTimer = setTimeout(() => {
          if (el.__snackFeed === st) {
            st.fwdTimer = 0;
            st.forward = false;
          }
        }, 700);
      }
    }
  }
}

function clipboardCopy({ data }) {
  navigator.clipboard?.writeText?.(TD.decode(data)).catch(() => {});
}

export const bridge = {
  "snack.feed.watch": feedWatch,
  "snack.feed.call": feedCall,
  "snack.clipboard.copy": clipboardCopy,
};

export default bridge;
