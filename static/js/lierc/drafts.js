// Unsent input, kept across a reload the app makes itself (a required
// update): each panel's input, as HTML (it can hold emoji images and
// formatting), in this tab's sessionStorage, read back once on the next
// load. Each one keeps the panel's name, connection and type, so a private
// chat that the next load doesn't open by itself can be opened for it, and
// the reply it was, if it was one.

const KEY = "relaychat-drafts";

// Whether an input holds anything worth keeping: text, or an image (an
// emoji). A lone <br> left by the editor doesn't count, and nor do the
// zero-width characters it leaves around formatting.
function has_draft(input) {
  return input.textContent.replace(/[\s​-‍﻿]/g, "") != ""
    || /<img\b/i.test(input.innerHTML);
}

// Saves each panel's unsent input, keyed by panel id; replying is the
// reply in progress ({panel_id, msgid, nick, text}), if there is one,
// saved with its panel's draft. Storage errors (full, disabled) lose the
// drafts rather than stop the reload.
export function save_drafts(storage, panels, replying) {
  const drafts = {};
  for (const panel of panels) {
    const input = panel.elem?.input;
    if (!input || !has_draft(input))
      continue;
    const draft = {
      html: input.innerHTML,
      name: panel.name,
      connection: panel.connection,
      type: panel.type,
    };
    if (replying && replying.panel_id == panel.id) {
      const { msgid, nick, text } = replying;
      draft.reply = { msgid, nick, text };
    }
    drafts[panel.id] = draft;
  }
  if (Object.keys(drafts).length == 0)
    return;
  try {
    storage.setItem(KEY, JSON.stringify(drafts));
  }
  catch (e) {
  }
}

// One saved entry as a draft ({html, name, connection, type, reply}), or
// null if it isn't one. A plain string is the format before panel details
// were kept: a tab running an older release saved it before reloading.
function read_draft(value) {
  if (typeof value == "string")
    return { html: value };
  if (!value || typeof value != "object" || typeof value.html != "string")
    return null;
  const draft = { html: value.html };
  for (const key of ["name", "connection", "type"]) {
    if (typeof value[key] == "string")
      draft[key] = value[key];
  }
  const r = value.reply;
  if (r && typeof r.msgid == "string" && typeof r.nick == "string" && typeof r.text == "string")
    draft.reply = { msgid: r.msgid, nick: r.nick, text: r.text };
  return draft;
}

// The drafts saved before this load, as a Map of panel id to draft, and
// removes them, so a later load doesn't bring them back. Anything
// unreadable is left out.
export function load_drafts(storage) {
  const drafts = new Map();
  try {
    const raw = storage.getItem(KEY);
    storage.removeItem(KEY);
    const data = raw ? JSON.parse(raw) : null;
    if (data && typeof data == "object" && !Array.isArray(data)) {
      for (const [id, value] of Object.entries(data)) {
        const draft = read_draft(value);
        if (draft)
          drafts.set(id, draft);
      }
    }
  }
  catch (e) {
  }
  return drafts;
}
