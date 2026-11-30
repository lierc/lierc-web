// The text size setting: --text-scale on <html>, which every font size,
// line height and text-holding height in lierc.css is multiplied by. It's
// kept per device, in localStorage, which an inline script at the top of
// app/index.html's <body> reads to apply it before the first paint.

export const TEXT_SCALES = [0.9, 1, 1.1, 1.2, 1.3, 1.5];

// A stored value's scale: one of TEXT_SCALES, written exactly as it
// writes (so nothing else ever reaches a style), else 1.
export function parse_text_scale(value) {
  return TEXT_SCALES.find((s) => String(s) === value) ?? 1;
}

export function saved_text_scale() {
  try {
    return parse_text_scale(localStorage.getItem("text-scale"));
  }
  catch (e) {
    return 1;
  }
}

// Applies scale (one of TEXT_SCALES, else 1) and keeps it for next time.
export function apply_text_scale(scale) {
  const s = TEXT_SCALES.includes(scale) ? scale : 1;
  document.documentElement.style.setProperty("--text-scale", String(s));
  try {
    localStorage.setItem("text-scale", String(s));
  }
  catch (e) {}
}
