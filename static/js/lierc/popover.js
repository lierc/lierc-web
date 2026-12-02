// Content shown beside an element, in a native popover (popover="auto"):
// the browser closes it on a click outside it or Escape, and draws it
// above everything else; this places it, keeps it beside the anchor as
// what holds it scrolls, and closes it once the anchor scrolls out of
// view. One is open at a time. Nothing here knows what the content is.

let current = null;
// the anchor whose popover a click on it just closed (light dismiss): that
// click mustn't open it again
let dismissed = { anchor: null, at: 0 };
// where the last press landed, to tell that click from Escape or a click
// elsewhere
let pressed = null;
globalThis.document?.addEventListener("pointerdown", (e) => { pressed = e.target; }, true);

// Where content of size goes beside anchor (a DOMRect) in viewport: to the
// right, top-aligned; else to the left; else below; then moved to stay
// gap inside the viewport. side "above": over the anchor, flush with its
// left edge (the user bar's card, as wide as the bar), kept inside the
// viewport sideways but not a gap in from its edges.
export function place(anchor, size, viewport, gap = 6, side = "beside") {
  let left, top;
  if (side == "above") {
    left = Math.max(0, Math.min(anchor.left, viewport.width - size.width));
    top = Math.max(gap, Math.min(anchor.top - gap - size.height, viewport.height - gap - size.height));
    return { left, top };
  }
  else if (anchor.right + gap + size.width <= viewport.width - gap) {
    left = anchor.right + gap;
    top = anchor.top;
  }
  else if (anchor.left - gap - size.width >= gap) {
    left = anchor.left - gap - size.width;
    top = anchor.top;
  }
  else {
    left = anchor.left;
    top = anchor.bottom + gap;
  }
  left = Math.max(gap, Math.min(left, viewport.width - gap - size.width));
  top = Math.max(gap, Math.min(top, viewport.height - gap - size.height));
  return { left, top };
}

// Opens content beside anchor; {el, position(), close()}, or null when
// the click that just closed anchor's own popover is what asked (so a
// second click on the same thing closes it). opts.class is added to the
// popover; opts.side is place()'s side; opts.on_close runs once, however
// it closes.
export function open_popover(anchor, content, opts = {}) {
  if (dismissed.anchor == anchor && Date.now() - dismissed.at < 300) {
    dismissed = { anchor: null, at: 0 };
    return null;
  }
  close_popover();

  const el = document.createElement("DIV");
  el.setAttribute("popover", "auto");
  el.classList.add("popover");
  if (opts.class)
    el.classList.add(opts.class);
  el.appendChild(content);
  document.body.appendChild(el);

  const position = () => {
    const { left, top } = place(anchor.getBoundingClientRect(),
      { width: el.offsetWidth, height: el.offsetHeight },
      { width: window.innerWidth, height: window.innerHeight }, 6, opts.side);
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
  };

  // a scroll of anything holding the anchor (scroll doesn't bubble, so
  // it's caught on the way down): it follows the anchor while that's in
  // view (a chat scrolling to a new line), and closes once it isn't
  const on_scroll = (e) => {
    const box = e.target == document ? null : e.target;
    if (box && !box.contains?.(anchor))
      return;
    const a = anchor.getBoundingClientRect();
    const view = box ? box.getBoundingClientRect()
      : { top: 0, bottom: window.innerHeight, left: 0, right: window.innerWidth };
    if (a.bottom <= view.top || a.top >= view.bottom || a.right <= view.left || a.left >= view.right)
      handle.close();
    else
      position();
  };

  let closed = false;
  const finish = (light) => {
    if (closed)
      return;
    closed = true;
    if (light && pressed && anchor.contains(pressed))
      dismissed = { anchor, at: Date.now() };
    window.removeEventListener("resize", position);
    document.removeEventListener("scroll", on_scroll, true);
    if (current == handle)
      current = null;
    opts.on_close?.();
  };

  const handle = {
    el,
    // places it again, after its content has changed size
    position,
    close() {
      if (closed)
        return;
      closed_by_us = true;
      if (el.matches(":popover-open"))
        el.hidePopover();
      finish(false);
      el.remove();
    },
  };

  // the browser's own closing (a click outside, Escape): beforetoggle
  // comes at once, before the click that caused it, so that click sees it
  // closed; toggle comes later, once it's hidden
  let closed_by_us = false;
  el.addEventListener("beforetoggle", (e) => {
    if (e.newState == "closed" && !closed_by_us)
      finish(true);
  });
  el.addEventListener("toggle", (e) => {
    if (e.newState == "closed")
      el.remove();
  });

  el.showPopover();
  position();
  window.addEventListener("resize", position);
  document.addEventListener("scroll", on_scroll, true);
  current = handle;
  return handle;
}

// Closes the open popover, if there is one.
export function close_popover() {
  current?.close();
}

// Whether a popover is open.
export function popover_open() {
  return !!current;
}

let modal = null;

// Opens content centred over a dimmed page, in a native <dialog> shown
// with showModal(): the page behind is inert and screen readers announce
// a dialog. It closes on Escape, a click on the dimmed area, any
// [data-close] inside it, or close(); {el, close()}. One modal at a time,
// and opening one closes the popover. opts.class is added to the
// <dialog>; opts.label names it when it has no .modal-head title;
// opts.dismissable false keeps it open on Escape and the backdrop;
// opts.on_close runs once, however it closes.
export function open_modal(content, opts = {}) {
  close_popover();
  close_modal();

  const el = document.createElement("DIALOG");
  el.classList.add("modal");
  if (opts.class)
    el.classList.add(opts.class);
  el.appendChild(content);
  // its name for screen readers: the card's title, else opts.label
  const title = content.querySelector?.(".modal-head h2");
  if (title) {
    title.id ||= "modal-title";
    el.setAttribute("aria-labelledby", title.id);
  }
  else if (opts.label) {
    el.setAttribute("aria-label", opts.label);
  }
  document.body.appendChild(el);

  let closed = false;
  const handle = {
    el,
    close() {
      if (closed)
        return;
      closed = true;
      if (el.open)
        el.close();
      el.remove();
      if (modal == handle)
        modal = null;
      opts.on_close?.();
    },
  };

  // opts.dismissable false: Escape and the backdrop leave it open; only
  // [data-close] and close() end it
  const dismissable = opts.dismissable ?? true;

  // Escape: ours to close, so on_close runs and it's removed
  el.addEventListener("cancel", (e) => {
    e.preventDefault();
    if (dismissable)
      handle.close();
  });
  // Chrome lets a second Escape in a row close a <dialog> whatever cancel
  // does; one that mustn't be dismissed opens again
  el.addEventListener("close", () => {
    if (!closed && !dismissable && el.isConnected)
      el.showModal();
  });
  // the content fills the <dialog>'s box, so a press and click that both
  // land on the <dialog> itself are on the dimmed area (a drag out of the
  // content, selecting text, doesn't count)
  let pressed_on_backdrop = false;
  el.addEventListener("pointerdown", (e) => {
    pressed_on_backdrop = e.target == el;
  });
  el.addEventListener("click", (e) => {
    if (e.target == el && pressed_on_backdrop) {
      if (dismissable)
        handle.close();
      return;
    }
    if (e.target.closest("[data-close]")) {
      e.preventDefault();
      handle.close();
    }
  });

  // the <dialog> takes the focus, not its first button (the ×, which
  // would show a focus ring); callers focus a field themselves
  el.tabIndex = -1;
  el.showModal();
  el.focus();
  modal = handle;
  return handle;
}

// Closes the open modal, if there is one.
export function close_modal() {
  modal?.close();
}

// Whether a modal is open.
export function modal_open() {
  return !!modal;
}
