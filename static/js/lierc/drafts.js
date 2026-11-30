// Unsent input, kept across a reload the app makes itself (a required
// update): each panel's input, as HTML (it can hold emoji images and
// formatting), in this tab's sessionStorage, read back once on the next
// load.

const KEY = "relaychat-drafts";

// Whether an input holds anything worth keeping: text, or an image (an
// emoji). A lone <br> left by the editor doesn't count.
function has_draft(input) {
  return input.textContent.trim() != "" || /<img\b/i.test(input.innerHTML);
}

// Saves each panel's unsent input, keyed by panel id. Storage errors
// (full, disabled) lose the drafts rather than stop the reload.
export function save_drafts(storage, panels) {
  const drafts = {};
  for (const panel of panels) {
    const input = panel.elem?.input;
    if (input && has_draft(input))
      drafts[panel.id] = input.innerHTML;
  }
  if (Object.keys(drafts).length == 0)
    return;
  try {
    storage.setItem(KEY, JSON.stringify(drafts));
  }
  catch (e) {
  }
}

// The drafts saved before this load, as a Map of panel id to HTML, and
// removes them, so a later load doesn't bring them back. Anything
// unreadable is an empty Map.
export function load_drafts(storage) {
  const drafts = new Map();
  try {
    const raw = storage.getItem(KEY);
    storage.removeItem(KEY);
    const data = raw ? JSON.parse(raw) : null;
    if (data && typeof data == "object" && !Array.isArray(data)) {
      for (const [id, html] of Object.entries(data)) {
        if (typeof html == "string")
          drafts.set(id, html);
      }
    }
  }
  catch (e) {
  }
  return drafts;
}
