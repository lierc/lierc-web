import { RelayMsg } from "./relaymsg.js";

// A person's colour in the chat and the nick list: seeded by their
// username (ident, without ~), so it survives nick changes; by the nick
// when there's no username, or for a relayed line.
export function color_seed(prefix) {
  const nick = prefix.Name || '';
  const user = (prefix.User || '').replace('~', '');

  if (!user || nick.indexOf(RelayMsg.discriminator) != -1)
    return nick;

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
