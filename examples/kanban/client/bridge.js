// Drag cards with a mouse or a finger. Blood attaches this function to the board:
//   ${app.board_ref.attach("sortCards", [], ctx.on(place_dragged.with()))}
// Each time the dragged card reaches a new place, emit() sends three u32 numbers:
// the card, its column, and the card that comes after it (0 at the end).
// Blood moves the real card. This file only draws the copy under the pointer.

const HOLD_MS = 220;   // a finger must rest this long, so a swipe still scrolls
const SLOP = 6;        // pixels a pointer may drift before the press means something else
const EDGE = 44;       // distance from an edge where scrolling starts
const STEP_MS = 650;   // time between two column steps at the left or right edge

export function sortCards({ el: board, emit, signal }) {
  let press = null, drag = null, endedAt = -1e9;
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const cardsIn = (root) => [...root.querySelectorAll(".KanbanCard")];
  const idOf = (card) => card ? Number(card.dataset.cardId) : 0;

  function start() {
    clearTimeout(press.timer);
    const { card, x, y, pointerId } = press;
    const box = card.getBoundingClientRect();
    const ghost = card.cloneNode(true);
    ghost.querySelectorAll("[popover]").forEach((menu) => menu.remove());
    const values = [...card.querySelectorAll("select")].map((s) => s.value);
    ghost.querySelectorAll("select").forEach((s, i) => { s.value = values[i]; });
    ghost.inert = true;
    ghost.dataset.ghost = "";
    ghost.style.cssText = `left:${box.left}px;top:${box.top}px;width:${box.width}px;height:${box.height}px`;
    document.body.append(ghost);
    card.dataset.held = "";
    try { board.setPointerCapture(pointerId); } catch {}
    const list = card.closest(".cards"), siblings = cardsIn(list);
    const home = [Number(list.dataset.col), idOf(siblings[siblings.indexOf(card) + 1])];
    drag = { card, ghost, x, y, fromX: x, fromY: y, top: box.top, home, last: home.join(), steppedAt: performance.now(), pointerId };
    press = null;
    drag.frame = requestAnimationFrame(follow);
  }

  function follow(now) {
    const d = drag;
    d.ghost.style.translate = `${d.x - d.fromX}px ${d.y - d.fromY}px`;
    const view = board.getBoundingClientRect();
    const lists = [...board.querySelectorAll(".cards")];
    const way = d.x < view.left + EDGE ? -1 : d.x > view.right - EDGE ? 1 : 0;
    if (!way) d.steppedAt = now - STEP_MS / 2;
    else if (now - d.steppedAt > STEP_MS) {
      d.steppedAt = now;
      const stride = lists[1].getBoundingClientRect().left - lists[0].getBoundingClientRect().left;
      board.scrollBy({ left: way * stride, behavior: still.matches ? "instant" : "smooth" });
    }
    // On a phone the next column peeks in at the edge. Aim at the one in full view.
    const aim = Math.min(Math.max(d.x, view.left + EDGE * 1.5), view.right - EDGE * 1.5);
    const gapTo = (r) => Math.max(r.left - aim, aim - r.right, 0);
    const list = lists.reduce((a, b) => gapTo(b.getBoundingClientRect()) < gapTo(a.getBoundingClientRect()) ? b : a);
    const area = list.getBoundingClientRect();
    if (d.y < area.top + EDGE) list.scrollTop -= 8;
    else if (d.y > area.bottom - EDGE) list.scrollTop += 8;
    place(list, area);
    d.frame = requestAnimationFrame(follow);
  }

  // Compare the copy with every place it could take. The places are measured as
  // if the dragged card were not in the list, so the answer never flips back.
  function place(list, area) {
    const others = cardsIn(list).filter((card) => card !== drag.card);
    const gap = parseFloat(getComputedStyle(list).rowGap) || 0;
    const top = drag.top + drag.y - drag.fromY - area.top + list.scrollTop;
    let at = 0, edge = 0, best = Infinity;
    for (let i = 0; i <= others.length; i++) {
      if (Math.abs(top - edge) < best) { best = Math.abs(top - edge); at = i; }
      if (i < others.length) edge += others[i].offsetHeight + gap;
    }
    send([Number(list.dataset.col), idOf(others[at])]);
  }

  function send(spot) {
    if (spot.join() === drag.last) return;
    drag.last = spot.join();
    const cards = cardsIn(board).filter((card) => card !== drag.card);
    const before = cards.map((card) => card.getBoundingClientRect().top);
    emit(new Uint32Array([idOf(drag.card), ...spot]));
    if (still.matches) return;
    // Blood answers in the next microtask. Slide the cards that made room.
    queueMicrotask(() => cards.forEach((card, i) => {
      card.getAnimations().forEach((a) => a.id === "slide" && a.cancel());
      const dy = before[i] - card.getBoundingClientRect().top;
      if (dy) card.animate([{ translate: `0 ${dy}px` }, { translate: "0 0" }], { id: "slide", duration: 160, easing: "ease-out" });
    }));
  }

  function finish(cancelled) {
    if (press) { clearTimeout(press.timer); press = null; }
    if (!drag) return;
    if (cancelled) send(drag.home);
    const { card, ghost, frame } = drag;
    cancelAnimationFrame(frame);
    drag = null;
    endedAt = performance.now();
    const land = () => { ghost.remove(); delete card.dataset.held; };
    if (still.matches || signal.aborted) return land();
    queueMicrotask(() => {
      const from = ghost.getBoundingClientRect(), to = card.getBoundingClientRect();
      const [x, y] = (ghost.style.translate || "0px 0px").split(" ").map(parseFloat);
      const end = `${x + to.left - from.left}px ${(y || 0) + to.top - from.top}px`;
      ghost.animate([{}, { translate: end }], { duration: 160, easing: "ease-out", fill: "forwards" }).finished.then(land, land);
    });
  }

  const on = (target, type, fn, more) => target.addEventListener(type, fn, { signal, ...more });

  on(board, "pointerdown", (ev) => {
    const card = ev.target.closest(".KanbanCard");
    if (!card || ev.button || !ev.isPrimary || drag || ev.target.closest("select, input, form, .CardMenu, .move")) return;
    press = { card, x: ev.clientX, y: ev.clientY, pointerId: ev.pointerId, touch: ev.pointerType === "touch" };
    if (press.touch) press.timer = setTimeout(start, HOLD_MS);
  });
  on(window, "pointermove", (ev) => {
    if (drag?.pointerId === ev.pointerId) { drag.x = ev.clientX; drag.y = ev.clientY; }
    if (press?.pointerId !== ev.pointerId || Math.hypot(ev.clientX - press.x, ev.clientY - press.y) < SLOP) return;
    if (press.touch) finish();
    else { start(); drag.x = ev.clientX; drag.y = ev.clientY; }
  });
  on(window, "pointerup", (ev) => { if ((drag ?? press)?.pointerId === ev.pointerId) finish(); });
  on(window, "pointercancel", (ev) => { if ((drag ?? press)?.pointerId === ev.pointerId) finish(true); });
  on(window, "blur", () => finish(true));
  on(window, "keydown", (ev) => {
    if (!drag || ev.key !== "Escape") return;
    ev.preventDefault();
    ev.stopPropagation();
    finish(true);
  }, { capture: true });
  // While a card is held, the finger moves the card and not the page.
  on(board, "touchmove", (ev) => { if (drag) ev.preventDefault(); }, { passive: false });
  on(board, "contextmenu", (ev) => { if (drag || press?.touch) ev.preventDefault(); });
  // The browser reports a click after a drag. It must not open the title.
  on(board, "click", (ev) => {
    if (performance.now() - endedAt < 300) { ev.preventDefault(); ev.stopPropagation(); }
  }, { capture: true });

  return () => finish(true);
}
