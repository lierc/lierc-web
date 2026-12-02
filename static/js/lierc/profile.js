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
  { key: "status", prompt: "Set a status" },
  { key: "homepage", prompt: "Add homepage" },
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

// Wires our own editable nick card el (Template "nick_card", v.edit) for conn: a click (or
// Enter) on a row edits it in place, Enter or leaving it saves, Escape
// cancels, empty clears; the color row opens the colour picker; the
// avatar opens a file picker and uploads. Each save sends the METADATA
// line (send_line) and waits for the server; a refusal or timeout shows
// under the row. render(force) redraws the card; force even while a row is
// being edited.
export function bind_profile(el, { conn, send_line, upload, render }) {
  if (!el.matches(".editable") && !el.querySelector(".editable"))
    return;
  const error_el = (key) => el.querySelector(`.profile-error[data-key="${key}"]`);

  const save = async (key, value) => {
    value = (value ?? "").trim();
    const error = error_el(key);
    if (value == (conn.meta(conn.nick, key) ?? ""))
      return;
    error.textContent = "Saving…";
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
    // the metadata event redraws the section on success
    const failed = await meta_confirmed(conn, key, value);
    if (failed && error.isConnected)
      error.textContent = failed;
  };

  const edit = (row) => {
    const key = row.dataset.key;
    if (key == "color") {
      row.querySelector("input[type=color]").click();
      return;
    }
    if (row.querySelector("input"))
      return;
    const input = document.createElement("INPUT");
    input.type = "text";
    input.value = conn.meta(conn.nick, key) ?? "";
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

  el.querySelectorAll(".profile-row").forEach((row) => {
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

  el.querySelector('.profile-row[data-key="color"] input[type=color]')
    ?.addEventListener("change", (e) => save("color", e.target.value));

  el.querySelectorAll(".profile-remove").forEach((a) =>
    a.addEventListener("click", () => save(a.dataset.key, "")));

  const file = el.querySelector("input[type=file]");
  const avatar = el.querySelector(".profile-avatar");
  avatar.addEventListener("click", () => file.click());
  avatar.addEventListener("keydown", (e) => {
    if (e.key == "Enter")
      file.click();
  });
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
