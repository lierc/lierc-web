import { RelayMsg } from "./relaymsg.js";

// Usernames that say nothing on some connection (connection id ->
// username, without ~): every nick it knows has the same one, as on a
// server that sets everyone's (ergo's coerce-ident: ~u).
const generic_users = new Map();

// Connection id's generic username, or null for none (set_generic_user).
export function set_generic_user(id, user) {
  if (user)
    generic_users.set(id, user);
  else
    generic_users.delete(id);
}

// The username every one of nicks to users (a nick -> username map) has,
// without ~, when there are at least 3 and they're all the same; else
// null. Two could be one person's nick and alt.
export function generic_user(users) {
  let user = null, n = 0;
  for (const u of Object.values(users)) {
    if (!u)
      continue;
    const bare = u.replace('~', '');
    if (user != null && bare != user)
      return null;
    user = bare;
    n++;
  }
  return n >= 3 ? user : null;
}

// A person's colour in the chat and the nick list: seeded by their
// username (ident, without ~), so it survives nick changes; by the nick
// when there's no username, for a relayed line, or when the username is
// one everyone on a connection has (set_generic_user).
export function color_seed(prefix) {
  const nick = prefix.Name || '';
  const user = (prefix.User || '').replace('~', '');

  if (!user || nick.indexOf(RelayMsg.discriminator) != -1)
    return nick;

  for (const generic of generic_users.values()) {
    if (user == generic)
      return nick;
  }

  return user;
}

// A nick's colour is one of 40 slots, --nick-0 to --nick-39, which
// themes.css defines and any theme can override. The hash picks the slot,
// so a nick keeps its slot across themes. The hash is 32-bit FNV-1a, so
// every character moves the result, not mostly the last one.
export function string_to_color(str){
  let h = 0x811c9dc5;

  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }

  return `var(--nick-${(h >>> 0) % 40})`;
}
