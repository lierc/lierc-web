// Our own profile: the IRCv3 metadata on our own nick card (opened from
// the user bar at the bottom of the left panel, or our nick), each field
// edited in place.
// Saving sends METADATA * SET; liercd saves what the server confirms and
// sets it again on every connect.
import { avatar_src, avatar_initial } from "./avatar.js";
import { color_seed, string_to_color } from "./nick-color.js";
import { valid_color } from "./nick-card.js";

// The text fields, in order, with their prompts when empty (the avatar is
// the section's picture, not a row)
export const PROFILE_FIELDS = [
  { key: "display-name", prompt: "Add display name" },
  { key: "pronouns", prompt: "Add pronouns" },
  { key: "homepage", prompt: "Add homepage" },
  { key: "status", prompt: "Set a status" },
  { key: "color", prompt: "Add color", label: "Color" },
];

// The METADATA line that sets key to value, or clears it when value is
// empty.
export function metadata_line(key, value) {
  return value ? `METADATA * SET ${key} :${value}` : `METADATA * SET ${key}`;
}

// Our profile's variables on conn (the user bar's, and our card's fields). A color that isn't
// #rgb or #rrggbb counts as unset.
export function profile_vars(conn) {
  const nick = conn.nick;
  const color = string_to_color(color_seed({ Name: nick, User: conn.user_of(nick) }));
  const url = conn.meta(nick, "avatar");
  const own_color = valid_color(conn.meta(nick, "color"));
  return {
    nick,
    initial: avatar_initial(nick),
    color,
    band: own_color ?? color,
    avatar: url ? avatar_src(url, 128) : "",
    has_avatar: !!url,
    supported: !!conn.caps_enabled["draft/metadata-2"],
    connected: !!conn.connected,
    fields: PROFILE_FIELDS.map((f) => ({
      ...f,
      value: f.key == "color" ? own_color ?? "" : conn.meta(nick, f.key) ?? "",
    })),
  };
}

// Whether we're away on any connected network in conns (connections): our
// own card's away button sets us back when we are.
export function is_away(conns) {
  return conns.some((c) => c.connected && c.flags_of(c.nick).away);
}

// The lines our card's away button sends, {id, line} per connection in
// conns: away, AWAY on each connected network where we're here, with that
// network's status as the message, else "Away"; back, a bare AWAY where
// we're away. Disconnected networks are skipped.
export function away_lines(conns, away) {
  return conns
    .filter((c) => c.connected && c.flags_of(c.nick).away != away)
    .map((c) => ({
      id: c.id,
      line: away ? `AWAY :${c.meta(c.nick, "status")?.trim() || "Away"}` : "AWAY",
    }));
}

// Waits for the server to confirm our key on conn is now value (empty:
// removed): "" when it does, else why not (its FAIL's text, or no answer
// within ms).
export function meta_confirmed(conn, key, value, ms = 10000) {
  const want = value || null;
  return new Promise((resolve) => {
    const finish = (error) => {
      clearTimeout(timer);
      conn.removeEventListener("metadata", on_meta);
      conn.removeEventListener("metadata:fail", on_fail);
      resolve(error);
    };
    const on_meta = (e) => {
      const [, target, k] = e.detail;
      if (k == key && target == conn.nick && (conn.meta(conn.nick, key) ?? null) == want)
        finish("");
    };
    const on_fail = (e) => {
      const params = e.detail[1].Params;
      finish(params[params.length - 1] || "The server refused it");
    };
    const timer = setTimeout(() => finish("The server didn't answer; see the status panel"), ms);
    conn.addEventListener("metadata", on_meta);
    conn.addEventListener("metadata:fail", on_fail);
  });
}

// The server's refusals of a nick change, the nick asked for second: bad
// (432), in use (433, 437), and those servers outside the RFCs send (435
// banned in a channel, 438 changed too recently)
const NICK_REFUSALS = ["432", "433", "435", "437", "438"];

// Waits for the server to give us nick on conn: "" when our NICK comes
// back, else why not (a refusal's text, or no answer within ms).
export function nick_confirmed(conn, nick, ms = 10000) {
  const want = nick.toLowerCase();
  return new Promise((resolve) => {
    const finish = (error) => {
      clearTimeout(timer);
      conn.removeEventListener("nick", on_nick);
      conn.removeEventListener("status", on_status);
      resolve(error);
    };
    const on_nick = (e) => {
      if (e.detail[2].toLowerCase() == want)
        finish("");
    };
    const on_status = (e) => {
      const m = e.detail[1];
      const command = String(m.Command);
      const refused =
        NICK_REFUSALS.includes(command) && String(m.Params[1] ?? "").toLowerCase() == want
        // a generic error naming NICK (ergo's force-nick-equals-account:
        // "You must use your account name as your nickname"), or the
        // standard reply; neither names the nick asked for
        || command == "400" && String(m.Params[1] ?? "").toUpperCase() == "NICK"
        || command == "FAIL" && String(m.Params[0] ?? "").toUpperCase() == "NICK";
      if (refused)
        finish(m.Params[m.Params.length - 1] || "The server refused it");
    };
    const timer = setTimeout(() => finish("The server didn't answer; see the status panel"), ms);
    conn.addEventListener("nick", on_nick);
    conn.addEventListener("status", on_status);
  });
}

// Wires our own editable nick card el (Template "nick_card", v.edit) for
// conn: a click (or Enter) on a row, or on our nick (which sends NICK),
// edits it in place; Enter or leaving it saves, Escape cancels, empty
// clears. The band's pencil icon (on hover) opens the colour picker; the
// avatar opens a menu (Change avatar, Remove avatar), or with none set the
// file picker; the band's reset icon removes the color. Each save sends
// the line (send_line) and waits for the server; a refusal or timeout
// shows under the field. render(force) redraws the card (a new element;
// current() is the one on the page); force even while a field is being
// edited.
export function bind_profile(el, { conn, send_line, upload, render, current = () => el }) {
  if (!el.matches(".editable") && !el.querySelector(".editable"))
    return;
  // in the card on the page now: a save redraws it (render) before the
  // server answers, which replaces el
  const error_el = (key) => current()?.querySelector(`.profile-error[data-key="${key}"]`)
    ?? document.createElement("P");

  // our nick: NICK, then wait for the server to give it to us (liercd
  // saves a nick we asked for once it does)
  const save_nick = async (value) => {
    const error = error_el("nick");
    if (!value || value == conn.nick)
      return;
    if (/\s/.test(value)) {
      error.textContent = "Nicknames can't contain spaces";
      return;
    }
    error.textContent = "Changing…";
    // listening first: the answer can arrive before the send returns
    const answer = nick_confirmed(conn, value);
    let res;
    try {
      res = await send_line(conn.id, `NICK ${value}`);
    }
    catch (e) {
      res = { ok: false, error: "Couldn't reach the server" };
    }
    if (!res.ok) {
      error.textContent = res.status == 409 ? "Not connected" : res.error || `Couldn't change it (${res.status})`;
      return;
    }
    // the nick event redraws the card on success
    const failed = await answer;
    if (failed && error.isConnected)
      error.textContent = failed;
  };

  const save = async (key, value) => {
    value = (value ?? "").trim();
    if (key == "nick")
      return save_nick(value);
    const error = error_el(key);
    if (value == (conn.meta(conn.nick, key) ?? ""))
      return;
    error.textContent = "Saving…";
    // listening first: the answer can arrive before the send returns
    const answer = meta_confirmed(conn, key, value);
    let res;
    try {
      res = await send_line(conn.id, metadata_line(key, value));
    }
    catch (e) {
      res = { ok: false, error: "Couldn't reach the server" };
    }
    if (!res.ok) {
      error.textContent = res.status == 409 ? "Not connected" : res.error || `Couldn't save it (${res.status})`;
      return;
    }
    // the metadata event redraws the card on success
    const failed = await answer;
    if (failed && error.isConnected)
      error.textContent = failed;
  };

  const edit = (row) => {
    const key = row.dataset.key;
    if (row.querySelector("input"))
      return;
    const input = document.createElement("INPUT");
    input.type = "text";
    input.value = key == "nick" ? conn.nick : conn.meta(conn.nick, key) ?? "";
    row.replaceChildren(input);
    input.focus();
    let done = false;
    // back to showing the row first (its new value arrives with the
    // server's confirmation), then save
    const finish = (keep) => {
      if (done)
        return;
      done = true;
      const value = input.value;
      render(true);
      if (keep)
        save(key, value);
    };
    input.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key == "Enter" && !e.isComposing) {
        e.preventDefault();
        finish(true);
      }
      else if (e.key == "Escape") {
        e.preventDefault();
        finish(false);
      }
    });
    input.addEventListener("blur", () => finish(true));
  };

  el.querySelectorAll(".profile-row, .profile-nick").forEach((row) => {
    // not the clicks on its own inputs (the colour picker's click() bubbles)
    row.addEventListener("click", (e) => {
      if (e.target.tagName != "INPUT")
        edit(row);
    });
    row.addEventListener("keydown", (e) => {
      if (e.target == row && e.key == "Enter") {
        e.preventDefault();
        edit(row);
      }
    });
  });

  // Color: the band's pencil icon (on hover) opens the colour picker
  const color = el.querySelector("input[type=color]");
  el.querySelector(".profile-color")?.addEventListener("click", () => color.click());
  color?.addEventListener("change", (e) => save("color", e.target.value));

  el.querySelectorAll(".profile-remove").forEach((a) =>
    a.addEventListener("click", () => save(a.dataset.key, "")));

  // the avatar: with one set, a menu (Change avatar, Remove avatar) under
  // it; without, straight to the file picker
  const file = el.querySelector("input[type=file]");
  const avatar = el.querySelector(".profile-avatar");
  const menu = el.querySelector(".profile-avatar-menu");
  const choose = () => {
    if (menu)
      menu.hidden = true;
    file.click();
  };
  const open = () => {
    if (menu)
      menu.hidden = !menu.hidden;
    else
      choose();
  };
  avatar.addEventListener("click", (e) => {
    e.stopPropagation();
    open();
  });
  avatar.addEventListener("keydown", (e) => {
    if (e.key == "Enter")
      open();
  });
  if (menu) {
    menu.querySelector(".profile-avatar-change").addEventListener("click", choose);
    menu.querySelector(".profile-remove").addEventListener("click", () => { menu.hidden = true; });
    // a click anywhere else on the card closes it
    el.addEventListener("click", (e) => {
      if (!menu.contains(e.target))
        menu.hidden = true;
    });
  }
  file.addEventListener("change", async () => {
    const chosen = file.files[0];
    file.value = null;
    if (!chosen)
      return;
    const error = error_el("avatar");
    if (!chosen.type.startsWith("image/")) {
      error.textContent = "Choose an image file";
      return;
    }
    error.textContent = "Uploading…";
    let link;
    try {
      link = await upload(chosen);
    }
    catch (e) {
      error.textContent = e.message;
      return;
    }
    await save("avatar", link);
  });
}
