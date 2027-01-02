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
    gliding: false,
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
  // Scrolling up releases the bottom pin at once; only reaching the bottom restores it.
  const captureAnchor = (up) => {
    if (!el.clientHeight) return;
    const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
    if ((dist <= 1 || (!up && dist < 40)) && !el.querySelector(".newer-status")) {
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
  st.place = (top) => {
    st.gliding = false;
    el.scrollTo({ top, behavior: "instant" });
    st.prevTop = el.scrollTop;
  };
  const keepAnchor = () => {
    if (!el.clientHeight) return;
    if (st.pinnedBottom && !el.querySelector(".newer-status")) {
      st.place(el.scrollHeight);
    } else if (st.anchor && st.anchor.el && st.anchor.el.isConnected) {
      const dy = st.anchor.el.getBoundingClientRect().top - el.getBoundingClientRect().top - st.anchor.off;
      if (Math.abs(dy) > 0.5) st.place(Math.max(0, el.scrollTop + dy));
    }
    syncUnreadLine();
  };
  st.syncUnreadLine = syncUnreadLine;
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
  const endGlide = () => {
    if (!st.gliding) return;
    st.gliding = false;
    st.prevTop = el.scrollTop;
    captureAnchor(false);
  };
  const stopGlide = () => {
    if (!st.gliding) return;
    st.place(el.scrollTop);
    captureAnchor(true);
  };
  const onScroll = () => {
    syncUnreadLine();
    const top = el.scrollTop || 0;
    // Snack records every position it sets, so any other position came from the user.
    const moved = top - st.prevTop;
    if (st.gliding) {
      st.prevTop = top;
    } else if (Math.abs(moved) >= 1) {
      if (moved < -4) st.forward = false;
      else if (st.draggingBar && moved > 2) st.forward = true;
      st.prevTop = top;
      captureAnchor(moved < 0);
    }
    if (st.forward) armForwardReset();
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

  el.addEventListener("wheel", stopGlide, { passive: true });
  el.addEventListener("touchstart", stopGlide, { passive: true });
  el.addEventListener("pointerdown", stopGlide, { passive: true });
  el.addEventListener("keydown", stopGlide);
  el.addEventListener("scrollend", endGlide);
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
    el.removeEventListener("wheel", stopGlide);
    el.removeEventListener("touchstart", stopGlide);
    el.removeEventListener("pointerdown", stopGlide);
    el.removeEventListener("keydown", stopGlide);
    el.removeEventListener("scrollend", endGlide);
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

function scrollFeed(el, st, top, smooth) {
  if (!smooth) {
    if (st) st.place(top);
    else el.scrollTop = top;
  } else {
    // The feed emits no scroll events when it is already at the target.
    if (st) st.gliding = Math.abs(top - el.scrollTop) >= 1;
    el.scrollTo({ top, behavior: "smooth" });
  }
  if (st) requestAnimationFrame(st.syncUnreadLine);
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
      st.pinnedBottom = false;
      st.anchor = { el: child, off };
    }
    scrollFeed(el, st, top, beh === "smooth");
    return;
  }
  if (method === "scrollToTop") {
    const [beh, guard] = arg.split("|");
    if (guard === "unless-input-overflows") {
      const ae = document.activeElement;
      if (ae && (ae.tagName === "TEXTAREA" || ae.tagName === "INPUT") && ae.scrollHeight > ae.clientHeight + 2) return;
    }
    if (st) {
      st.pinnedBottom = false;
      st.forward = false;
      st.anchor = null;
    }
    scrollFeed(el, st, 0, beh === "smooth");
    return;
  }
  if (method === "followBottom") {
    if (st && st.pinnedBottom) scrollFeed(el, st, el.scrollHeight - el.clientHeight, arg === "smooth");
    return;
  }
  if (method === "scrollToBottom") {
    const [beh, guard] = arg.split("|");
    if (guard === "unless-input-overflows") {
      const ae = document.activeElement;
      if (ae && (ae.tagName === "TEXTAREA" || ae.tagName === "INPUT") && ae.scrollHeight > ae.clientHeight + 2) return;
    }
    if (st) {
      st.pinnedBottom = true;
      st.anchor = null;
    }
    scrollFeed(el, st, el.scrollHeight - el.clientHeight, beh === "smooth");
    return;
  }
  if (method === "scrollByPage") {
    const dir = Number(arg || 0) < 0 ? -1 : 1;
    const step = Math.max(120, Math.round((el.clientHeight || 400) * 0.85)) * dir;
    const maxTop = Math.max(0, el.scrollHeight - el.clientHeight);
    const nextTop = Math.max(0, Math.min(maxTop, el.scrollTop + step));
    if (st) {
      st.anchor = null;
      st.forward = dir > 0;
      st.pinnedBottom = dir > 0 && (maxTop - nextTop) < 40 && !el.querySelector(".newer-status");
    }
    scrollFeed(el, st, nextTop, true);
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

// Scales an image to emoji size in the browser. This keeps the rotation of phone
// photos and accepts every format that the browser can open.
async function emojiImage(file) {
  if (file.type === "image/gif") {
    if (file.size > 262144) throw new Error("GIF images must be 256 KB or smaller");
    return file;
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode().catch(() => { throw new Error("This file is not an image that the browser can open"); });
    const w = img.naturalWidth || 128, h = img.naturalHeight || 128;
    const k = 128 / Math.max(w, h);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(w * k));
    canvas.height = Math.max(1, Math.round(h * k));
    const g = canvas.getContext("2d");
    g.imageSmoothingQuality = "high";
    g.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise((done) => canvas.toBlob(done, "image/png"));
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function uploadEmojiImage(file) {
  const body = await emojiImage(file);
  const res = await fetch("/api/snack/blobs", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": body.type, "X-Filename": "emoji" },
    body,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(text || "The upload failed. Try again.");
  return text;
}

function emojiPick() {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.hidden = true;
    input.onchange = () => {
      const file = input.files[0];
      input.remove();
      resolve(file ? uploadEmojiImage(file) : "");
    };
    input.oncancel = () => { input.remove(); resolve(""); };
    document.body.append(input);
    input.click();
  });
}

// Takes a pasted image from anywhere on the page while the Emoji tab is open.
function emojiPaste({ emit }) {
  const onPaste = (ev) => {
    const file = [...(ev.clipboardData?.files || [])].find((f) => f.type.startsWith("image/"));
    if (!file) return;
    ev.preventDefault();
    // A rejected bridge call would end the listener, so send the error as data.
    uploadEmojiImage(file).then(emit, (err) => emit("error\t" + err.message));
  };
  document.addEventListener("paste", onPaste);
  return () => document.removeEventListener("paste", onPaste);
}

export const bridge = {
  "snack.emoji.pick": emojiPick,
  "snack.emoji.paste": emojiPaste,
  "snack.feed.watch": feedWatch,
  "snack.feed.call": feedCall,
  "snack.clipboard.copy": clipboardCopy,
};

export default bridge;
