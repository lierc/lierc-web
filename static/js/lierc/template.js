// Templates are functions from their variables to HTML. Values interpolated
// with html`` are escaped (the same characters Handlebars escaped) unless
// they are already html`` results or wrapped in safe().

import { IMAGE_PROXY } from "./image-proxy.js";

const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#x27;", "`": "&#x60;", "=": "&#x3D;" };

class SafeHTML {
  constructor(html) {
    this.html = html;
  }

  toString() {
    return this.html;
  }
}

// HTML that should be inserted as-is
export const safe = (html) => new SafeHTML(String(html));

const escape = (value) => {
  if (value instanceof SafeHTML)
    return value.html;
  if (value == null)
    return "";
  return String(value).replace(/[&<>"'`=]/g, (c) => ESCAPES[c]);
};

const html = (strings, ...values) =>
  new SafeHTML(strings.reduce((out, s, i) => out + escape(values[i - 1]) + s));

const each = (list, fn) =>
  new SafeHTML(list ? Object.values(list).map((item) => escape(fn(item))).join("") : "");

// A dialog's card (popover.js open_modal): a header with the title, an
// optional subtitle and an × (data-close closes the modal), the body, and
// an optional footer of buttons. v.form, {method, action}, makes the card
// the form, so footer buttons submit it.
const modal = (v) => {
  const inner = html`
    <header class="modal-head">
      <h2>${v.title}</h2>
      ${v.subtitle ? html`<p class="modal-sub">${v.subtitle}</p>` : ""}
      ${v.no_close ? "" : html`<button type="button" class="modal-x" data-close aria-label="Close">×</button>`}
    </header>
    <div class="modal-body">${v.body}</div>
    ${v.footer ? html`<footer class="modal-foot">${v.footer}</footer>` : ""}`;
  return v.form
    ? html`<form class="modal-card ${v.class}" method="${v.form.method}" action="${v.form.action ?? ""}">${inner}</form>`
    : html`<section class="modal-card ${v.class}">${inner}</section>`;
};

// one editable text field of our own nick card (profile.js PROFILE_FIELDS,
// with its value): the value, or a prompt when empty (Color is the band's
// pencil icon, not a row)
const profile_row = (f) => html`<div class="profile-field">
  <div class="profile-row" data-key="${f.key}" role="button" tabindex="0">${
    f.value ? (f.key == "status" ? `\u201c${f.value}\u201d` : f.value)
    : html`<span class="profile-prompt">${f.prompt}</span>`
  }</div>
  <p class="profile-error" data-key="${f.key}"></p>
</div>`;

// a nick list row's marks after the nick: a tag for a bot
// the presence dot on a card's avatar: v.presence "active" (here, filled)
// or "away" (hollow); none for "" (we don't know)
const presence_dot = (v) => v.presence
  ? html`<span class="nick-card-presence ${v.presence}" role="img" title="${v.presence == "away" ? "Away" : "Active"}" aria-label="${v.presence == "away" ? "Away" : "Active"}"></span>`
  : "";

const nick_marks = (v) => html`<span class="nick-list-marks">${v.bot ? html`<span class="nick-list-bot">bot</span>` : ""}</span>`;

const templates = {
  // Add a network, or Edit network (v.edit): in Edit, Save saves every
  // field and Save & Reconnect saves them and reconnects
  connection: (v) => {
    const server = html`
        ${v.edit ? "" : html`
        <fieldset class="input-group network-preset">
          <label for="network">Network</label>
          <select name="network">
            ${each(v.networks, (n) => html`<option value="${n.name}"${n.name == v.network ? safe(" selected") : ""}>${n.name}</option>`)}
            <option value=""${v.network ? "" : safe(" selected")}>Other…</option>
          </select>
        </fieldset>
        `}
        <div class="input-h-group">
          <fieldset class="input-group">
            <label for="host">Address <span class="required">*</span></label>
            <input name="Host" type="text" value="${v.Host}" placeholder="irc.libera.chat" required>
          </fieldset>
          <fieldset class="input-group port">
            <label for="port">Port <span class="required">*</span></label>
            <input name="Port" type="number" value="${v.Port}" required>
          </fieldset>
          <fieldset class="input-group check">
            <label for="ssl">TLS</label>
            <input name="Ssl" type="checkbox"${v.Ssl ? safe(" checked=checked") : ""}>
          </fieldset>
        </div>
        ${v.edit && v.connected ? "" : html`
        <fieldset class="input-group">
          <label for="nick">Nickname <span class="required">*</span></label>
          <input name="Nick" type="text" value="${v.Nick}" required>
        </fieldset>
        `}
        <div class="input-h-group">
          <fieldset class="input-group">
            <label for="user">Username</label>
            <input name="User" type="text" value="${v.User}">
          </fieldset>
          <fieldset class="input-group">
            <label for="pass">Password</label>
            ${v.edit ? html`
            <div class="pass-row">
              <input name="Pass" type="password" value="" autocomplete="new-password"
                placeholder="${v.HasPass ? "••••••••" : ""}">
              ${v.HasPass ? html`<button type="button" class="pass-remove button">Remove</button>` : ""}
            </div>` : html`
            <input name="Pass" type="password" value="" autocomplete="new-password">`}
          </fieldset>
        </div>
        <label class="checkbox-row">
          <input name="SASL" type="checkbox"${v.SASL ? safe(" checked=checked") : ""}>
          Require SASL
        </label>`;
    const prefs = html`
        ${v.edit ? "" : html`
        <fieldset class="input-group">
          <label for="channels">Channels <span>(comma separated)</span></label>
          <input name="Channels" type="text" value="${v.Channels}">
        </fieldset>
        `}
        <fieldset class="input-group">
          <label for="highlight">Highlight words <span>(comma separated)</span></label>
          <input name="Highlight" type="text" value="${v.Highlight}">
        </fieldset>
        <fieldset class="input-group">
          <label for="alias">Network alias</label>
          <input name="Alias" type="text" value="${v.Alias}">
        </fieldset>`;
    return modal({
      class: "config",
      form: { method: v.method, action: v.action },
      title: v.edit ? "Edit network" : "Add a network",
      subtitle: v.subtitle,
      body: v.edit ? html`
        <h3 class="form-group-head">Server <span>· changes apply when the network reconnects</span></h3>
        ${server}
        <h3 class="form-group-head">Preferences</h3>
        ${prefs}` : html`
        ${server}
        ${prefs}
        <p class="note"><span class="required">*</span> required</p>`,
      footer: v.edit ? html`
        <button type="button" class="button danger delete-connection">Delete</button>
        <button type="button" class="button" data-close>Cancel</button>
        <button type="submit" class="button" name="save">Save</button>
        <button type="submit" class="button primary" name="connect">Save &amp; Reconnect</button>` : html`
        <button type="button" class="button" data-close>Cancel</button>
        <button type="submit" class="button primary" name="connect">Connect</button>`,
    });
  },

  date_separator: (v) => html`
    <div class="date-separator">
      <div class="date-wrap">
        <time>${v.day} ${v.month} ${v.date}, ${v.year}</time>
      </div>
      <hr>
    </div>
  `,

  embed: (v) => {
    const thumb = v.image || v.thumbnail_url;
    return html`
      <div class="embed-wrap-wrap">
        <div class="embed-wrap" data-embed-provider="${v.provider_name_lc}" data-embed-id="${v.id}">
          ${thumb ? html`
          <div class="embed-thumb" style="background-image:url(${IMAGE_PROXY}/0/450/${thumb})">
            ${v.is_video ? html`<div class="embed-play"></div>` : ""}
          </div>
          ` : ""}
          <h2>${v.title}</h2>
          ${v.use_html ? v.html : v.description ? html`<p class="description">${v.description}</p>` : ""}
          <p class="embed-source">${v.provider_name}</p>
        </div>
      </div>
    `;
  },

  emoji: (v) => each(v.emoji, (e) => html`
    <li data-chars="${e.chars}"${e.tones ? html` data-base="${e.base}" data-tones="${e.tones}"` : ""} data-keywords="${e.keywords}" data-name="${e.name}" title="${e.name}">${e.chars}</li>
  `),

  emoji_group: (v) => html`
    <section class="emoji-group" data-group="${v.name}">
      <h3>${v.title}</h3>
      <ul>${templates.emoji(v)}</ul>
    </section>
  `,

  emoji_nav: (v) => each(v.groups, (g) => html`
    <button type="button" data-group="${g.name}" title="${g.title}">${g.chars}</button>
  `),

  emoji_complete: (v) => each(v.matches, (m) => html`
    <li data-index="${m.index}"${m.selected ? html` class="selected"` : ""}><span class="chars">${m.chars}</span> ${m.code}</li>
  `),

  logins: (v) => modal({
    class: "logins",
    title: "Logins",
    subtitle: "Browsers and devices signed in to your account. Ending a login signs that browser out within a minute.",
    body: html`
      <p class="logins-error"${v.error ? "" : safe(" hidden")}>${v.error || ""}</p>
      <ul class="logins-list">
        ${each(v.logins, (l) => html`
        <li class="login${l.current ? " current" : ""}" data-id="${l.id}">
          <div class="login-info">
            <div class="login-name">${l.name}${l.current ? html` <span class="this-browser">this browser</span>` : ""}</div>
            <div class="login-meta">${l.meta}</div>
          </div>
          ${l.current ? "" : html`<button class="end-login" type="button">Log out</button>`}
        </li>
        `)}
      </ul>`,
  }),
  help: () => modal({
    class: "help",
    title: "Help",
    body: html`
      <p>Example commands:</p>

      <ul>
        <li><code>/join #channel</code></li>
        <li><code>/part reason</code></li>
        <li><code>/query user message</code></li>
        <li><code>/say /hello</code></li>
        <li><code>/topic new topic message</code></li>
        <li><code>/status message</code> (bare <code>/status</code> clears it)</li>
        <li><code>/away message</code> (bare <code>/away</code> marks you back)</li>
        <li><code>/last query</code></li>
        <li><code>/[un]ignore nickname</code></li>
        <li><code>/ignores</code></li>
        <li><code>/ctcp nick version</code></li>
      </ul>

      <div class="help-cols">
      <dl>
        <h3>Navigation</h3>
        <dt>Alt + [Up,Down]</dt>
        <dd>Next/Prev panel</dd>
        <dt>Shift + Alt + [Up,Down]</dt>
        <dd>Next/Prev unread panel</dd>
        <dt>Alt + [1-9]</dt>
        <dd>Focus panel</dd>
        <dt>Alt + t</dt>
        <dd>Quick panel switch</dd>
        <dt>Alt + k</dt>
        <dd>Quick panel switch</dd>
        <dt>Alt + ;</dt>
        <dd>Toggle nicklist</dd>
      </dl>
      <dl>
        <h3>Editor</h3>
        <dt>Ctrl + b</dt>
        <dd>Bold</dd>
        <dt>Ctrl + i</dt>
        <dd>Italic</dd>
        <dt>Ctrl + u</dt>
        <dd>Underline</dd>
        <dt>Ctrl + /</dt>
        <dd>Invert</dd>
        <dt>Shift + Up</dt>
        <dd>Previous line history</dd>
        <dt>Shift + Down</dt>
        <dd>Next line in history</dd>
      </dl>
      </div>

      <p>
        <a target="_blank" href="https://github.com/lierc/lierc-basicui/blob/master/static/js/lierc/commands.js">Help Lee add more commands?</a>
      </p>`,
  }),

  // the image viewer: no card, the image on the dimmed page (its src set by
  // uievents.js, load_image); ← and → when the message has more than one
  image_popup: (v) => html`
    <div class="image-popup-wrap">
      <img class="image-popup" alt="">
      <button type="button" class="modal-x" data-close aria-label="Close">×</button>
      ${v.many ? html`
      <button type="button" class="image-prev" aria-label="Previous image">‹</button>
      <button type="button" class="image-next" aria-label="Next image">›</button>
      ` : ""}
    </div>
  `,

  // a new major release: the page reloads when v.time (m:ss) runs out
  required_update: (v) => modal({
    class: "required-update",
    title: "Update required",
    no_close: true,
    body: html`
      <p>A new version of relaychat is out, and this page needs to reload to keep working.</p>
      <p>It will reload in <strong class="required-update-time">${v.time}</strong>. Anything you've typed but not sent will still be there.</p>`,
    footer: html`
      <button type="button" class="button primary reload-now">Reload now</button>`,
  }),

  join: (v) => modal({
    class: "join",
    form: { method: "POST" },
    title: "Join a channel",
    body: html`
      <fieldset class="input-group">
        <label for="channel">Channel name</label>
        <input type="text" name="channel" required>
      </fieldset>
      <fieldset class="input-group">
        <label for="connection">IRC Network</label>
        <select name="connection">
          ${each(v.connections, (c) => html`<option value="${c.id}">${c.host}</option>`)}
        </select>
      </fieldset>`,
    footer: html`
      <button type="button" class="button" data-close>Cancel</button>
      <button type="submit" class="button primary" name="join">Join</button>`,
  }),

  new_private: (v) => modal({
    class: "new-private",
    form: { method: "POST" },
    title: "New direct message",
    body: html`
      <fieldset class="input-group">
        <label for="nick">Nick</label>
        <input type="text" name="nick" required autocomplete="off">
      </fieldset>
      <fieldset class="input-group">
        <label for="connection">IRC Network</label>
        <select name="connection">
          ${each(v.connections, (c) => html`<option value="${c.id}">${c.host}</option>`)}
        </select>
      </fieldset>
      <p class="new-private-error" hidden></p>`,
    footer: html`
      <button type="button" class="button" data-close>Cancel</button>
      <button type="submit" class="button primary" name="open">Open</button>`,
  }),

  // the Settings dialog (app.js show_settings): each setting applies when
  // changed; "your account" ones are prefs, "this device" ones local
  settings: (v) => modal({
    class: "settings",
    title: "Settings",
    body: html`
      <h3>Notifications</h3>
      <label class="setting">
        <span class="setting-name">Email notifications <span class="setting-scope">your account</span></span>
        <input type="checkbox" name="email" class="switch"${v.email ? safe(" checked") : ""}>
      </label>
      <label class="setting">
        <span class="setting-name">Push notifications <span class="setting-scope">this device</span>
          <span class="push-reason"></span></span>
        <input type="checkbox" name="push" class="switch">
      </label>
      <h3>Away</h3>
      <label class="setting">
        <span class="setting-name">Auto-away <span class="setting-scope">your account</span>
          <span class="setting-note">Away when no browser has relaychat open</span></span>
        <select name="auto-away">
          ${each(v.away_options, (o) => html`<option value="${o.value}"${o.value == v.auto_away ? safe(" selected") : ""}>${o.label}</option>`)}
        </select>
      </label>
      <h3>Appearance</h3>
      <label class="setting">
        <span class="setting-name">Theme <span class="setting-scope">your account</span></span>
        <select name="theme">
          ${each(v.themes, (t) => html`<option value="${t.value}"${t.value == v.theme ? safe(" selected") : ""}>${t.label}</option>`)}
        </select>
      </label>
      <label class="setting">
        <span class="setting-name">Text size <span class="setting-scope">this device</span></span>
        <select name="text-scale">
          ${each(v.scales, (s) => html`<option value="${s.value}"${s.value == v.scale ? safe(" selected") : ""}>${s.label}</option>`)}
        </select>
      </label>
      <label class="setting">
        <span class="setting-name">Time format <span class="setting-scope">your account</span></span>
        <select name="time-format">
          <option value="24h"${v.time_format == "24h" ? safe(" selected") : ""}>24-hour (13:00)</option>
          <option value="12h"${v.time_format == "12h" ? safe(" selected") : ""}>12-hour (1:00 PM)</option>
        </select>
      </label>`,
  }),

  // no surrounding whitespace: callers use the element as firstChild
  // a sidebar row: its icon (by panel type, drawn by lierc.css), its name
  // (with v.suffix, a private chat's "@network", dimmed; nav.js
  // nav_suffix), and the highlight pill (shown on a highlighted row,
  // panel.js fills in the count)
  nav_item: (v) => html`<li data-panel-id="${v.id}"><span class="nav-icon ${v.icon}" aria-hidden="true"></span><a class="panel-name">${v.name}${v.suffix ? html`<span class="panel-network">${v.suffix}</span>` : ""}</a><span class="nav-badge"></span>${
    v.editable ? html`<a class="fa-solid fa-pencil edit edit-panel" title="Edit"></a>` : ""}</li>`,

  // a nick list row; away dims it (its tooltip "Away"), a bot gets a tag
  // (WHO flags, connection.js flags_of)
  nick: (v) => html`<li data-avatar="${v.avatar}" data-color="${v.color}" data-flags="${v.flags}"${v.away ? html` class="away" title="Away"` : ""}><span class="nick-avatar" style="background-color: ${v.color}" data-initial="${v.initial}">${v.avatar ? html`<img src="${v.avatar}" alt="">` : v.initial}</span><a class="nick-list-nick" data-nick="${v.nick}" data-nick-order="${v.order}">${v.sigil}${v.nick}</a>${nick_marks(v)}</li>`,

  // the card a click on a nick opens (nick-card.js gives its variables).
  // Our own (v.own) has no message box but an away button (v.own_away:
  // "Set back"; disabled without v.can_away) and its error (v.away_error);
  // v.edit makes its fields
  // editable in place (profile.js bind_profile)
  nick_card: (v) => html`<div class="nick-card${v.edit ? " editable" : ""}">
    <div class="nick-card-band" style="background-color: ${v.band}">${v.edit ? html`
      ${v.color_value ? html`<button type="button" class="profile-icon profile-remove fa-solid fa-rotate-left" data-key="color" title="Remove color" aria-label="Remove color"></button>` : ""}
      <button type="button" class="profile-icon profile-color fa-solid fa-pen" title="Color" aria-label="Color"></button>
      <input type="color" value="${v.color_value || "#000000"}">` : ""}</div>
    <div class="nick-card-avatar-wrap">
      <span class="nick-card-avatar${v.edit ? " profile-avatar" : ""}" style="background-color: ${v.color}"${v.edit ? html` role="button" tabindex="0" title="Change avatar"` : ""}>${v.avatar ? html`<img src="${v.avatar}" alt="">` : v.initial}</span>
      ${presence_dot(v)}
    </div>
    ${v.edit && v.has_avatar ? html`<div class="profile-avatar-menu" role="menu" hidden>
      <button type="button" role="menuitem" class="profile-avatar-change">Change avatar</button>
      <button type="button" role="menuitem" class="profile-remove" data-key="avatar">Remove avatar</button>
    </div>` : ""}
    ${v.edit ? html`<input type="file" accept="image/*" hidden>` : ""}
    <div class="nick-card-body">
      <div class="nick-card-name"><span${v.userhost ? html` title="${v.userhost}"` : ""}${v.edit ? html` class="profile-nick" data-key="nick" role="button" tabindex="0"` : ""}>${v.nick}</span>${v.registered ? html`<span class="nick-card-verified fa-solid fa-circle-check" title="Registered nick" role="img" aria-label="Registered nick"></span>` : ""}${v.badge ? html`<span class="nick-card-badge">${v.badge}</span>` : ""}${v.bot ? html`<span class="nick-card-badge">Bot</span>` : ""}</div>
      ${v.edit ? html`<p class="profile-error" data-key="nick"></p><p class="profile-error" data-key="avatar"></p><p class="profile-error" data-key="color"></p>${each(v.fields.filter((f) => f.key != "color"), (f) => profile_row(f))}` : html`
      ${v.display_name || v.pronouns ? html`<div class="nick-card-ident">${[v.display_name, v.pronouns].filter((s) => s).join(" · ")}</div>` : ""}
      ${v.homepage ? html`<div class="nick-card-homepage">${v.homepage.href ? html`<a href="${v.homepage.href}" target="_blank" rel="noopener noreferrer">${v.homepage.text}</a>` : v.homepage.text}</div>` : ""}
      ${v.status ? html`<div class="nick-card-status">“${v.status}”</div>` : ""}`}
      ${v.own ? html`<button type="button" class="nick-card-away-button"${v.can_away ? "" : safe(" disabled")}>${v.own_away ? "Set back" : "Set away"}</button>
      <p class="nick-card-error nick-card-away-error">${v.away_error ?? ""}</p>` : ""}
      ${v.shared.length ? html`<div class="nick-card-shared">In ${v.shared.join(", ")}</div>` : ""}
      ${v.own ? "" : html`<form class="nick-card-send">
        <input name="text" type="text" placeholder="Message ${v.nick}" autocomplete="off">
        <p class="nick-card-error"></p>
      </form>`}
    </div>
  </div>`,

  // the bar at the bottom of the left panel: our avatar, nick and status
  // on the focused panel's connection (app.js render_user_bar); a click
  // opens our own card. v.presence ("active", "away", or "" for none) is
  // the dot on the avatar.
  user_bar: (v) => html`<div class="user-bar" role="button" tabindex="0" title="Your profile">
    <span class="user-bar-avatar-wrap">
      <span class="user-bar-avatar" style="background-color: ${v.color}">${v.avatar ? html`<img src="${v.avatar}" alt="">` : v.initial}</span>
      ${v.presence ? html`<span class="user-bar-presence ${v.presence}" role="img" title="${v.presence == "away" ? "Away" : "Active"}" aria-label="${v.presence == "away" ? "Away" : "Active"}"></span>` : ""}
    </span>
    <span class="user-bar-text">
      <span class="user-bar-nick">${v.nick}</span>
      ${v.status_text ? html`<span class="user-bar-status${v.status_muted ? " muted" : ""}">${v.status_text}</span>` : ""}
    </span>
  </div>`,

  // the card avatar's dot (nick_card), redrawn from the card's WHOX reply
  nick_card_presence: (v) => presence_dot(v),
};

export const Template = (name, vars = {}) => escape(templates[name](vars));
