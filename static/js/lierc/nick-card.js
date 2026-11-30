import { color_seed, string_to_color } from "./nick-color.js";
import { avatar_src, avatar_initial } from "./avatar.js";

// A mode prefix's name, for the card's badge
const BADGES = { "~": "Owner", "&": "Admin", "@": "Op", "%": "Half-op", "+": "Voice" };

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
