// How chat times are written: 24-hour ("13:05", the default) or 12-hour
// ("1:05 PM"), the account's time-format pref (app.js apply_time_format).

let twelve = false;

export const hour12 = () => twelve;

export function set_hour12(bool) {
  twelve = !!bool;
}

const pad = (n) => String(n).padStart(2, "0");

// the time of day, as the pref says
export function format_time(date) {
  const h = date.getHours();
  const m = pad(date.getMinutes());
  if (!twelve)
    return `${pad(h)}:${m}`;
  return `${h % 12 || 12}:${m} ${h < 12 ? "AM" : "PM"}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'June', 'July', 'Aug', 'Sept', 'Oct', 'Nov', 'Dec'];

// the date and time, "Nov 30, 2026 13:05"
export function format_full(date) {
  return `${MONTHS[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()} ${format_time(date)}`;
}

// Writes a <time data-time> (render.js timestamp) as the pref says: with
// the date if it has data-full.
export function rewrite_time(el) {
  const date = new Date(Number(el.dataset.time) * 1000);
  el.textContent = el.hasAttribute('data-full') ? format_full(date) : format_time(date);
}
