import { color_seed, string_to_color } from "./nick-color.js";
import { avatar_src, avatar_initial } from "./avatar.js";

// A mode prefix's name, for the card's badge
const BADGES = { "~": "Owner", "&": "Admin", "@": "Op", "%": "Half-op", "+": "Voice" };

// The fields the card asks for with WHOX: username, host, nick, flags and
// account. A reply lists them in WHOX's own fixed order (t c u i h s n f d
// l a o r), whatever order they're asked in.
const WHOX_FIELDS = "nuhfa";

// The WHOX query a card sends for nick (only where ISUPPORT has WHOX).
export function whox_query(nick) {
  return `WHO ${nick} %${WHOX_FIELDS}`;
}

// A 354 reply to whox_query, from its params: [me, user, host, nick,
// flags, account]. null for any other shape (a WHOX query typed by hand).
// Account 0 is none; flags starting with G is away.
export function parse_whox(params) {
  if (params.length != 6)
    return null;
  const [, user, host, nick, flags, account] = params;
  return {
    user,
    host,
    nick,
    away: flags.startsWith("G"),
    account: account == "0" ? null : account,
  };
}

// A color (metadata key) we'll use, or null: only #rgb or #rrggbb, since it
// goes in a style attribute.
export function valid_color(value) {
  return typeof value == "string" && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(value) ? value : null;
}

// A homepage (metadata key) as the card shows it: a link only for http and
// https, its text without the scheme or a trailing slash; anything else
// (irc://, javascript:, not a URL) as plain text, href null.
export function homepage_link(value) {
  let url;
  try {
    url = new URL(value);
  }
  catch (e) {
    return { href: null, text: value };
  }
  if (url.protocol != "http:" && url.protocol != "https:")
    return { href: null, text: value };
  return { href: value, text: value.replace(/^https?:\/\//i, "").replace(/\/$/, "") };
}

// How the card marks nick's account (null: not logged in): a verified badge
// when it is the nick (ignoring case), else the account's name under it.
export function account_mark(nick, account) {
  if (!account)
    return { verified: false, label: null };
  if (account.toLowerCase() == nick.toLowerCase())
    return { verified: true, label: null };
  return { verified: false, label: `account: ${account}` };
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
  // IRCv3 metadata keys (color only for the band, never the nick colour)
  const display_name = conn.meta(nick, "display-name") ?? "";
  const homepage = conn.meta(nick, "homepage");
  const color = string_to_color(color_seed({ Name: nick, User: user }));
  // away and registered from what we know already (WHO replies, AWAY);
  // the card's own WHOX refines them
  const flags = conn.flags_of?.(nick) ?? {};
  // the channels we share; not the one the card is in when it's the only
  // one, which says nothing new
  let shared = conn.channels.filter((c) => c.nicks.includes(nick)).map((c) => c.name);
  if (channel && shared.length == 1 && shared[0].toLowerCase() == panel_name.toLowerCase())
    shared = [];

  return {
    nick,
    initial: avatar_initial(nick),
    color,
    // their color key, else their nick colour
    band: valid_color(conn.meta(nick, "color")) ?? color,
    avatar: url ? avatar_src(url, 128) : "",  // shown at 64px
    badge: BADGES[sigils?.[0]] ?? "",
    userhost: user && host ? `${user}@${host}` : "",
    shared,
    // shown only when it's more than the nick in other case
    display_name: display_name.toLowerCase() == nick.toLowerCase() ? "" : display_name,
    pronouns: conn.meta(nick, "pronouns") ?? "",
    status: conn.meta(nick, "status") ?? "",
    homepage: homepage ? homepage_link(homepage) : null,
    bot: !!conn.meta(nick, "bot"),
    away: !!flags.away,
    registered: !!flags.registered,
  };
}
