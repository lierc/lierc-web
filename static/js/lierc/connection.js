import { Channel } from "./channel.js";
import { parse_whox } from "./nick-card.js";
import { generic_user, set_generic_user } from "./nick-color.js";

// Events are the browser's own (EventTarget), so a listener that throws
// is reported and the rest still run, and on_message carries on; on() and
// #fire() keep the positional arguments, passed as the event's detail.
export class Connection extends EventTarget {
  constructor(id, host, nick, server_host = null, server_port = null) {
    super();
    this.id = id;
    this.host = host; // the network's name: its alias, else its host
    this.nick = nick;
    // the server, for share links (which only name preset networks); null
    // when the API didn't say (an older one)
    this.server_host = server_host;
    this.server_port = server_port;
    this.connected = false;
    this.channels = [];
    this.isupport = {};
    // highest first, like the server's PREFIX
    this.prefix = [ ["o","@"],["h", "%"],["v","+"]];
    this.chantypes = ["#","&"];
    this.caps_enabled = {};
    // the username (ident) of each nick we share a channel with, for its
    // colour (color_seed), from NAMES under userhost-in-names and the
    // prefixes of its lines
    this.users = {};
    // the host of each nick we know a username for, kept beside users
    this.hosts = {};
    // IRCv3 metadata (avatars) by target, a nick or a lowercased channel
    this.metadata = {};
    // each nick's flags from WHO replies and AWAY lines: {away, bot,
    // registered}, only for nicks with one set (flags_of)
    this.flags = {};
    // /who replies this tab asked for: shown in the status panel until
    // their 315 (liercd's own and the replay's never are)
    this.#who_pending = 0;
  }

  #who_pending;

  // nick's flags: away, bot, registered (all false when unknown)
  flags_of(nick) {
    return { away: false, bot: false, registered: false, ...this.flags[nick] };
  }

  // this tab sent a WHO (a typed /who): show its replies
  who_sent() {
    this.#who_pending++;
  }

  #set_flags(nick, flags) {
    const f = { ...this.flags_of(nick), ...flags };
    if (f.away || f.bot || f.registered)
      this.flags[nick] = f;
    else
      delete this.flags[nick];
    this.#fire("presence", this.id, nick);
  }

  user_of(nick) {
    return this.users[nick];
  }

  host_of(nick) {
    return this.hosts[nick];
  }

  meta(target, key) {
    return this.metadata[this.#meta_target(target)]?.[key];
  }

  // A NAMES entry (its mode prefix taken off) under userhost-in-names is
  // nick!user@host; without it, just the nick.
  split_userhost(entry) {
    const bang = entry.indexOf("!");
    if (bang == -1)
      return [entry, undefined, undefined];
    const uh = entry.slice(bang + 1);
    const at = uh.indexOf("@");
    return at == -1
      ? [entry.slice(0, bang), uh, undefined]
      : [entry.slice(0, bang), uh.slice(0, at), uh.slice(at + 1)];
  }

  #meta_target(target) {
    return this.is_channel(target) ? target.toLowerCase() : target;
  }

  // whether nick is in one of our channels, or we know its username
  #knows(nick) {
    return nick in this.users || this.channels.some((c) => c.nicks.includes(nick));
  }

  // records the username of a line's prefix, for a nick we know
  #learn_user(prefix) {
    if (prefix?.Name && prefix.User && this.#knows(prefix.Name)) {
      this.users[prefix.Name] = prefix.User;
      if (prefix.Server)
        this.hosts[prefix.Name] = prefix.Server;
    }
  }

  // forgets nick once it's in none of our channels (never ours)
  #prune(nick) {
    if (nick == this.nick || this.channels.some((c) => c.nicks.includes(nick)))
      return;
    delete this.users[nick];
    delete this.hosts[nick];
    delete this.metadata[nick];
    delete this.flags[nick];
  }

  #set_meta(target, key, value) {
    if (target == "*")
      target = this.nick;
    const t = this.#meta_target(target);
    if (value == null) {
      if (this.metadata[t]) {
        delete this.metadata[t][key];
        if (!Object.keys(this.metadata[t]).length)
          delete this.metadata[t];
      }
    }
    else {
      (this.metadata[t] ??= {})[key] = value;
    }
    this.#fire("metadata", this.id, target, key);
  }

  on(name, func) {
    this.addEventListener(name, (e) => func(...e.detail));
  }

  #fire(name, ...data) {
    this.dispatchEvent(new CustomEvent(name, { detail: data }));
  }

  remove_channel(name) {
    const i = this.channels.indexOf(this.channel(name));
    if (i != -1) {
      this.channels.splice(i, 1);
      return true;
    }
    return false;
  }

  nick_mode(nick) {
    const first = nick.slice(0,1);
    for (let i=0; i < this.prefix.length; i++) {
      if (first == this.prefix[i][1]) {
        return [nick.slice(1), this.prefix[i][0]];
      }
    }
    return [nick, ""]
  }

  nicks(channel) {
    const ret = {};
    const nicks = channel.nicks;
    const l = nicks.length;

    for (let i=0; i < l; i++) {
      const nick = nicks[i];
      const modes = channel.nick_modes[nick];
      ret[nick] = "";

      for (let j=0; j < this.prefix.length; j++) {
        if (modes && modes.indexOf( this.prefix[j][0]) != -1) {
          ret[nick] += this.prefix[j][1];
        }
      }
    }

    return ret;
  }

  // After each line: whether every nick we know shares one username
  // (nick-color.js), which colours by nick instead
  #check_generic() {
    const user = generic_user(this.users);
    if (user != this.#generic) {
      this.#generic = user;
      set_generic_user(this.id, user);
    }
  }

  #generic = null;

  on_message(message) {
    try {
      this.#on_message(message);
    }
    finally {
      this.#check_generic();
    }
  }

  #on_message(message) {
    this.#learn_user(message.Prefix);
    switch (String(message.Command)) {
    case "CONNECT":
      this.#fire("connect", this.id, message);
      this.#fire("status", this.id, message);
      break;

    case "DISCONNECT":
      this.#fire("disconnect", this.id, message);
      this.#fire("status", this.id, message);
      break;

    case "001":
      this.nick = message.Params[0];
      this.#fire("status:raw", this.id, message);
      break;

    // The server's own CAP lines (liercd publishes them as they come) and
    // the stream's replayed "CAP * ACK", from liercd's acked caps. Only ACK
    // and DEL change what's enabled: LS and NEW are offers, and a NAK
    // refuses a request. The list is the last param, "-cap" in an ACK
    // turns a cap off, and an "=value" belongs to the cap.
    case "CAP": {
      const sub = String(message.Params[1]).toUpperCase();
      if (sub != "ACK" && sub != "DEL")
        break;
      const caps = String(message.Params[message.Params.length - 1]).split(" ");
      for (const cap of caps) {
        if (!cap)
          continue;
        const off = sub == "DEL" || cap.startsWith("-");
        const name = cap.replace(/^-/, "").split("=")[0];
        if (off)
          delete this.caps_enabled[name];
        else
          this.caps_enabled[name] = true;
      }
      this.#fire("caps", this.id);
      break;
    }

    // The nick, a token per param, then the trailing "are supported by
    // this server"; the stream's replayed 005s are shaped the same.
    case "005": {
      const parts = message.Params.slice(1, -1).filter((p) => p);

      for (let i=0; i < parts.length; i++) {
        const eq = parts[i].indexOf("=");
        if (eq != -1) {
          const kv = [parts[i].slice(0, eq), parts[i].slice(eq + 1)];
          this.isupport[kv[0]] = kv[1];
          if (kv[0] == "PREFIX") {
            const match = kv[1].match(/\(([^\)]+)\)(.+)/);
            if (match) {
              const modes = match[1].split("");
              const prefixes = match[2].split("");
              this.prefix = [];
              for (let j=0; j < modes.length; j++) {
                this.prefix.push([modes[j], prefixes[j]]);
              }
            }
          }
          else if (kv[0] == "CHANTYPES") {
            this.chantypes = kv[1].split("");
          }
        }
        else {
          this.isupport[parts[i]] = true;
        }
      }
      this.#fire("caps", this.id);
      break;
    }

    case "NICK": {
      const old = message.Prefix.Name;
      const nick = message.Params[0];

      for (const map of [this.users, this.hosts, this.metadata, this.flags]) {
        if (old in map) {
          map[nick] = map[old];
          delete map[old];
        }
      }
      // the new nick may not be registered to them
      if (this.flags[nick]?.registered)
        this.#set_flags(nick, { registered: false });

      if (old == this.nick) {
        this.nick = nick;
        this.#fire("nick", this.id, old, nick);
        this.#fire("status:raw", this.id, message);
        this.channels.forEach((channel) => {
          channel.rename_nick(old, nick);
          this.#fire("channel:msg", this.id, channel.name, message);
          this.#fire("channel:nicks", this.id, channel.name, this.nicks(channel))
        });
      }
      else {
        this.channels.forEach( (channel) => {
          if (channel.rename_nick(old, nick)) {
            this.#fire("channel:msg", this.id, channel.name, message);
            this.#fire("channel:nicks", this.id, channel.name, this.nicks(channel))
          }
        });
      }
      break;
    }

    case "PART": {
      const nick = message.Prefix.Name;
      const name = message.Params[0];
      const channel = this.channel(name);

      if (channel) {
        if (nick == this.nick) {
          this.#leave(channel);
          this.#fire("channel:close", this.id, name);
        }
        else {
          channel.remove_nick(nick);
          this.#prune(nick);
          this.#fire("channel:msg", this.id, name, message);
          this.#fire("channel:nicks", this.id, name, this.nicks(channel))
        }
      }
      break;
    }

    case "KICK": {
      const name = message.Params[0];
      const nick = message.Params[1];
      const channel = this.channel(name);

      if (channel) {
        if (nick == this.nick) {
          // keep the panel open so the reason stays visible
          this.#leave(channel);
          this.#fire("channel:msg", this.id, name, message);
          this.#fire("channel:nicks", this.id, name, {});
        }
        else {
          channel.remove_nick(nick);
          this.#prune(nick);
          this.#fire("channel:msg", this.id, name, message);
          this.#fire("channel:nicks", this.id, name, this.nicks(channel))
        }
      }
      break;
    }

    case "QUIT": {
      const nick = message.Prefix.Name;
      const msg = message.Params[0];

      this.channels.forEach( (channel) => {
        if (channel.remove_nick(nick)) {
          this.#fire("channel:msg", this.id, channel.name, message);
          this.#fire("channel:nicks", this.id, channel.name, this.nicks(channel))
        }
      });
      delete this.users[nick];
      delete this.hosts[nick];
      delete this.metadata[nick];
      delete this.flags[nick];
      break;
    }

    case "JOIN": {
      const name = message.Params[0];
      const nick = message.Prefix.Name;

      if (nick == this.nick) {
        // a channel we have already (the stream's replay, after it
        // reopened) is kept: its 353s replace its nicks
        if (!this.channel(name))
          this.channels.push(new Channel(name));
        if (message.Prefix.User)
          this.users[nick] = message.Prefix.User;
        if (message.Prefix.Server)
          this.hosts[nick] = message.Prefix.Server;
        this.#fire("channel:new", this.id, name, message);
      }
      else {
        const channel = this.channel(name);
        if (channel) {
          channel.add_nick(nick);
          this.#learn_user(message.Prefix);
          this.#fire("channel:msg", this.id, name, message);
          this.#fire("channel:nicks", this.id, name, this.nicks(channel))
        }
      }
      break;
    }

    // The nick, the channel, then its modes ("+nt") and any mode args;
    // the stream's replayed 324s are shaped the same.
    case "324": {
      const name = message.Params[1];
      const channel = this.channel(name)
      if (channel && message.Params[2] != null) {
        channel.mode = String(message.Params[2]).replace(/^\+/, "");
        this.#fire("channel:mode", this.id, name, channel.mode);
      }
      break;
    }

    case "MODE":
      if (message.Prefix.Name == message.Params[0]) {
        // user mode, ignored for now
      }
      else {
        const name = message.Params[0];
        const channel = this.channel(name);
        if (channel) {
          if (message.Params[1].match(/[+-][voh]/)) {
            channel.nick_mode(message.Params[2], message.Params[1]);
            this.#fire("channel:nicks", this.id, name, this.nicks(channel))
          }
          else {
            channel.set_mode(message.Params[1]);
            this.#fire("channel:mode", this.id, name, channel.mode);
          }
          this.#fire("channel:msg", this.id, name, message);
        }
      }
      break;

    case "332": {
      const name = message.Params[1];
      const topic = message.Params[2];

      const channel = this.channel(name);
      if (channel) {
        channel.topic.value = topic;
        this.#fire("channel:topic", this.id, name, channel.topic);
      }
      break;
    }

    case "333": {
      const name = message.Params[1];
      const channel = this.channel(name);

      if (channel) {
        channel.topic.user = message.Params[2];
        channel.topic.time = message.Params[3];
        this.#fire("channel:topic", this.id, name, channel.topic)
      }
      break;
    }

    case "TOPIC": {
      const nick = message.Prefix.Name;
      const name = message.Params[0];
      const text = message.Params[1];
      const channel = this.channel(name);

      if (channel) {
        channel.topic.value = text;
        channel.topic.time = parseInt((new Date()).getTime() / 1000);
        channel.topic.user = nick;
        this.#fire("channel:msg", this.id, name, message);
        this.#fire("channel:topic", this.id, name, channel.topic);
      }
      break;
    }

    case "353": {
      const name  = message.Params[2];
      const nicks = message.Params[3].split(/\s+/);
      const channel = this.channel(name);

      if (channel) {
        if (channel.synced) {
          channel.reset_nicks();
          channel.synced = false;
        }
        for (const i in nicks) {
          if (nicks[i]) {
            const nick_mode = this.nick_mode(nicks[i]);
            const [nick, user, host] = this.split_userhost(nick_mode[0]);
            channel.add_nick(nick, nick_mode[1]);
            if (user)
              this.users[nick] = user;
            if (host)
              this.hosts[nick] = host;
          }
        }
      }
      break;
    }

    case "366": {
      const name = message.Params[1];
      const channel = this.channel(name);

      if (channel) {
        channel.synced = true;
        this.#fire("channel:nicks", this.id, name, this.nicks(channel))
      }
      break;
    }

    case "401":
    case "403":
    case "482": {
      const name = message.Params[1];
      this.#fire("channel:error", this.id, name,  message);
      break;
    }

    case "NOTICE": {
      const nick = message.Prefix.Name;
      const name = message.Params[0];

      if (name == this.nick)
        this.#fire("private:msg", this.id, nick, message);
      else
        this.#fire("status", this.id, message);

      break;
    }

    case "TAGMSG": {
      const nick = message.Prefix.Name;
      const name = message.Params[0];
      const text = message.Params[1];
      const priv = this.chantypes.indexOf(name[0]) == -1;
      const channel = this.channel(name);
      let type;

      if (message.Tags?.["+draft/react"] || message.Tags?.["+draft/unreact"]) {
        type = "react";
      } else if (message.Tags && ( message.Tags["+draft/typing"] || message.Tags["+typing"] )) {
        type = "typing";
      } else {
        return;
      }

      if (name == this.nick && priv)
        this.#fire(`private:${type}`, this.id, nick, message);
      else if (priv)
        this.#fire(`private:${type}`, this.id, name, message);
      else if (channel) {
        this.#fire(`channel:${type}`, this.id, name, message);
      }
      break;
    }

    case "PRIVMSG": {
      const nick = message.Prefix.Name;
      const name = message.Params[0];
      const text = message.Params[1];
      const priv = this.chantypes.indexOf(name[0]) == -1;
      const channel = this.channel(name);

      if (name == this.nick && priv)
        this.#fire("private:msg", this.id, nick, message);
      else if (priv)
        this.#fire("private:msg", this.id, name, message);
      else if (channel) {
        channel.bump_nick(nick);
        this.#fire("channel:msg", this.id, name, message);
      }
      break;
    }

    // IRCv3 metadata: a key's value (761: on JOIN, the reply to our
    // SET, or replayed), our key removed (766), or someone's change
    // (METADATA, without a value when removed). FAIL still goes to the
    // status panel.
    case "761":
      if (message.Params.length >= 5)
        this.#set_meta(message.Params[1], message.Params[2], message.Params[4]);
      break;

    case "766":
      if (message.Params.length >= 3)
        this.#set_meta(message.Params[1], message.Params[2], null);
      break;

    case "METADATA":
      if (message.Params.length >= 3)
        this.#set_meta(message.Params[0], message.Params[1], message.Params[3] ?? null);
      break;

    // a refused METADATA (rate limited, too long): the avatar dialog
    // waits for it, and it still goes to the status panel
    case "FAIL":
      if (message.Params[0] == "METADATA")
        this.#fire("metadata:fail", this.id, message);
      this.#fire("status", this.id, message);
      break;

    // a WHOX reply, to the nick card's query (see nick-card.js): never
    // shown; one that parses updates what we know and goes to the card
    case "354": {
      const info = parse_whox(message.Params);
      if (info) {
        if (this.#knows(info.nick)) {
          this.users[info.nick] = info.user;
          this.hosts[info.nick] = info.host;
        }
        this.#fire("whox", this.id, info);
      }
      break;
    }

    // a WHO reply (liercd's after joining, the replay's, a /who):
    // <me> <channel> <user> <host> <server> <nick> <flags> :<hops> <name>.
    // Its flags: G away, B bot, r registered. Shown only for a /who this
    // tab sent.
    case "352": {
      const [, , user, host, , nick, flags = ""] = message.Params;
      if (nick && this.#knows(nick)) {
        if (user)
          this.users[nick] = user;
        if (host)
          this.hosts[nick] = host;
        this.#set_flags(nick, {
          away: flags.startsWith("G"),
          bot: flags.includes("B"),
          registered: flags.includes("r"),
        });
      }
      if (this.#who_pending > 0)
        this.#fire("status", this.id, message);
      break;
    }

    // End of WHO: shown only to end a /who this tab sent
    case "315":
      if (this.#who_pending > 0) {
        this.#who_pending--;
        this.#fire("status", this.id, message);
      }
      break;

    // our own away (the server's answer to /away): 306 away, 305 back;
    // still shown, as confirmation
    case "306":
    case "305":
      this.#set_flags(this.nick, { away: message.Command == "306" });
      this.#fire("status", this.id, message);
      break;

    // away-notify: with a message, away; bare (Params null, as the
    // stream sends an empty list), back. Never shown.
    case "AWAY":
      if (this.#knows(message.Prefix.Name))
        this.#set_flags(message.Prefix.Name, { away: (message.Params?.length ?? 0) > 0 });
      break;

    case "PING":
    case "PONG":
      break;

    default:
      this.#fire("status", this.id, message);
    };
  }

  channel(name) {
    name = name.toLowerCase();
    for (let i=0; i < this.channels.length; i++) {
      if (this.channels[i].name.toLowerCase() == name) {
        return this.channels[i];
      }
    }
    return false;
  }

  // Closes the channels not in names, the channels the stream's snapshot
  // says we're in: ones left (or kicked from) while the stream was down.
  // forgets channel, which we've left, its metadata, and the people we
  // no longer share a channel with
  #leave(channel) {
    this.remove_channel(channel.name);
    delete this.metadata[channel.name.toLowerCase()];
    for (const nick of [...channel.nicks])
      this.#prune(nick);
  }

  keep_channels(names) {
    const keep = new Set(names.map((n) => n.toLowerCase()));
    for (const channel of [...this.channels]) {
      if (!keep.has(channel.name.toLowerCase())) {
        this.remove_channel(channel.name);
        this.#fire("channel:close", this.id, channel.name);
      }
    }
  }

  // Forgets the caps and ISUPPORT of the server connection that's gone
  // (a disconnect, or a stream snapshot, whose replayed CAP ACK and 005
  // follow it), so the next one's are all that count.
  reset_server_state() {
    this.caps_enabled = {};
    this.isupport = {};
    this.users = {};
    this.#generic = null;
    set_generic_user(this.id, null);
    this.hosts = {};
    this.metadata = {};
    this.flags = {};
    this.#who_pending = 0;
    this.#fire("caps", this.id);
  }

  // A reaction is a TAGMSG with +draft/react (or +draft/unreact) and
  // +reply, so it needs message-tags and neither tag refused by the
  // server's CLIENTTAGDENY.
  can_react() {
    return !!this.caps_enabled["message-tags"]
      && !this.client_tag_denied("draft/react")
      && !this.client_tag_denied("reply");
  }

  // A reply is a PRIVMSG with +reply, so it needs message-tags and the tag
  // not refused by the server's CLIENTTAGDENY.
  can_reply() {
    return !!this.caps_enabled["message-tags"]
      && !this.client_tag_denied("reply");
  }

  // CLIENTTAGDENY is a comma-separated list of client tags (no "+") the
  // server drops: "*" for all of them, with "-tag" exempting one.
  client_tag_denied(tag) {
    const deny = this.isupport["CLIENTTAGDENY"];
    if (typeof deny != "string" || deny == "")
      return false;
    const list = deny.split(",");
    if (list.includes(`-${tag}`))
      return false;
    return list.includes("*") || list.includes(tag);
  }

  is_channel(name) {
    return this.chantypes.indexOf(name[0]) != -1;
  }
}
