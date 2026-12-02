import { color_seed, string_to_color } from "./nick-color.js";
import { avatar_src, avatar_initial } from "./avatar.js";

// A mode prefix's name, for the card's badge
const BADGES = { "~": "Owner", "&": "Admin", "@": "Op", "%": "Half-op", "+": "Voice" };

// The fields the card asks for with WHOX: username, host, nick, flags,
// account and realname. A reply lists them in WHOX's own fixed order
// (t c u i h s n f d l a o r), whatever order they're asked in.
const WHOX_FIELDS = "nuhfar";

// The WHOX query a card sends for nick (only where ISUPPORT has WHOX).
export function whox_query(nick) {
  return `WHO ${nick} %${WHOX_FIELDS}`;
}

// A 354 reply to whox_query, from its params: [me, user, host, nick,
// flags, account, realname]. null for any other shape (a WHOX query typed
// by hand). Account 0 is none; flags starting with G is away.
export function parse_whox(params) {
  if (params.length != 7)
    return null;
  const [, user, host, nick, flags, account, realname] = params;
  return {
    user,
    host,
    nick,
    away: flags.startsWith("G"),
    account: account == "0" ? null : account,
    realname: realname || null,
  };
}

// The nick card's template variables for nick on connection conn, from
// the panel named panel_name: what conn knows of them, else what prefix
// (a chat line's, {User, Server}) says. Their mode badge is for that
// panel's channel; none in a private chat or status panel.
export function nick_card_vars(conn, panel_name, nick, prefix) {
  const user = conn.user_of(nick) ?? prefix?.User;
  const host = conn.host_of(nick) ?? prefix?.Server;
  const url = conn.meta(nick, "avatar");
  const channel = conn.is_channel(panel_name) ? conn.channel(panel_name) : null;
  const sigils = channel ? conn.nicks(channel)[nick] : "";

  return {
    nick,
    initial: avatar_initial(nick),
    color: string_to_color(color_seed({ Name: nick, User: user })),
    avatar: url ? avatar_src(url, 128) : "",  // shown at 64px
    badge: BADGES[sigils?.[0]] ?? "",
    userhost: user && host ? `${user}@${host}` : "",
    shared: conn.channels.filter((c) => c.nicks.includes(nick)).map((c) => c.name),
  };
}
