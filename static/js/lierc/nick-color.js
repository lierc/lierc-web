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
// so a nick keeps its slot across themes.
export function string_to_color(str){
  const m = 40;
  let c = 0;

  for (let i = 0; i < str.length; i++) {
    c = ((c << 5) + str.charCodeAt(i)) % m
  }

  return `var(--nick-${c})`;
}
