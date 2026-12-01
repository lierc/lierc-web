// Collapsing runs of join/part/quit/nick/mode rows into one summary line.
//
// Run is the state and wording of one run, kept per person: someone who
// joins and quits within the run is one entry ("has joined and left"), a
// nick change carries their entry to the new nick.

const LIMIT = 5;

// clause order, and each kind's verb for one person and for several
const KINDS = [
  ["joined", "has joined the channel", "have joined"],
  ["left", "has left", "have left"],
  ["quit", "has quit", "have quit"],
  ["joined_left", "has joined and left", "have joined and left"],
  ["left_rejoined", "has left and rejoined", "have left and rejoined"],
];

// kind of an entry after a join, part or quit
const NEXT = {
  join: { joined: "joined", left: "left_rejoined", quit: "left_rejoined", joined_left: "joined", left_rejoined: "left_rejoined" },
  part: { joined: "joined_left", left: "left", quit: "quit", joined_left: "joined_left", left_rejoined: "left" },
  quit: { joined: "joined_left", left: "left", quit: "quit", joined_left: "joined_left", left_rejoined: "quit" },
};
const FIRST = { join: "joined", part: "left", quit: "quit" };

// A line is a list of parts: strings, and names ({nick, node}: node is
// the nick element of the person's latest row, shown in its place).

// items (each a list of parts) as "a", "a and b", "a, b and c"; capped:
// "a, b, c, d, e and 3 others"
function list(items, cap) {
  const shown = cap && items.length > LIMIT ? items.slice(0, LIMIT) : items;
  const rest = items.length - shown.length;
  const out = [];
  shown.forEach((item, i) => {
    if (i > 0)
      out.push(!rest && i == shown.length - 1 ? " and " : ", ");
    out.push(...item);
  });
  if (rest)
    out.push(` and ${rest} ${rest == 1 ? "other" : "others"}`);
  return out;
}

function text(parts) {
  return parts.map((p) => typeof p == "string" ? p : p.nick).join("");
}

export class Run {
  constructor() {
    this.entries = new Map(); // lower-case current nick => {kind, nick, from?, seq}
    this.modes = [];
    this.size = 0;
    this.seq = 0;
  }

  // ev: {kind: "join"|"part"|"quit"|"nick"|"mode", nick, old_nick?, text?,
  // node?} (node: the row's nick element)
  add(ev) {
    this.size++;

    if (ev.kind == "mode") {
      this.modes.push(ev.text);
      return;
    }

    if (ev.kind == "nick") {
      const old_key = ev.old_nick.toLowerCase();
      const new_key = ev.nick.toLowerCase();
      const e = this.entries.get(old_key);
      // someone already has an entry under the new nick (they quit and
      // this is a ghost taking the nick back): keep theirs, under a key
      // no nick can match
      const taken = new_key != old_key && this.entries.get(new_key);
      if (taken) {
        this.entries.delete(new_key);
        this.entries.set(`\0${taken.seq}`, taken);
      }
      if (!e) {
        this.entries.set(new_key, { kind: "nick", from: ev.old_nick, nick: ev.nick, node: ev.node, seq: this.seq++ });
        return;
      }
      this.entries.delete(old_key);
      // changed back to where it started: nothing to show
      if (e.kind == "nick" && e.from.toLowerCase() == ev.nick.toLowerCase())
        return;
      e.nick = ev.nick;
      e.node = ev.node;
      this.entries.set(new_key, e);
      return;
    }

    const key = ev.nick.toLowerCase();
    const e = this.entries.get(key);
    if (!e)
      this.entries.set(key, { kind: FIRST[ev.kind], nick: ev.nick, node: ev.node, seq: this.seq++ });
    else if (e.kind == "nick")
      e.kind = FIRST[ev.kind];
    else
      e.kind = NEXT[ev.kind][e.kind];
    if (e && ev.node)
      e.node = ev.node;
  }

  // the clauses, each a list of parts
  clauses(cap) {
    const entries = [...this.entries.values()].sort((a, b) => a.seq - b.seq);
    const name = (e) => ({ nick: e.nick, node: e.node });
    const out = [];

    for (const [kind, one, many] of KINDS) {
      const names = entries.filter((e) => e.kind == kind).map((e) => [name(e)]);
      if (names.length)
        out.push([...list(names, cap), ` ${names.length == 1 ? one : many}`]);
    }

    // as a nick change row reads: the old nick plain, the new one a name
    const nicks = entries.filter((e) => e.kind == "nick").map((e) => [`${e.from} is now known as `, name(e)]);
    if (nicks.length)
      out.push(list(nicks, cap));

    if (this.modes.length) {
      const rest = this.modes.length - LIMIT;
      out.push([cap && rest > 0
        ? `${this.modes.slice(0, LIMIT).join(", ")} and ${rest} more mode ${rest == 1 ? "change" : "changes"}`
        : this.modes.join(", ")]);
    }

    return out;
  }

  // the line's parts: each clause names up to five
  parts() {
    return this.clauses(true).flatMap((c, i) => i ? ["; ", ...c] : c);
  }

  // the line as text
  summary() {
    return text(this.parts());
  }

  // the tooltip: every name, a clause per line
  full() {
    return this.clauses(false).map(text).join("\n");
  }

  truncated() {
    const counts = {};
    for (const e of this.entries.values())
      counts[e.kind] = (counts[e.kind] || 0) + 1;
    return this.modes.length > LIMIT || Object.values(counts).some((c) => c > LIMIT);
  }
}

// ---- folding rendered rows ----
//
// A run's rows stay in the list, tagged "folded"; a summary row
// (li.event.event-summary) goes directly before the run's first row and
// holds its Run. CSS shows the summary or the rows, by the body's
// collapse-events class. Each folded row points at its summary
// (row.summary), and the summary lists its rows (summary.rows).

const FOLDABLE = ["join", "part", "quit", "nick", "mode"];

// own: the connection's nick. liercd marks only PRIVMSGs as Self, so your
// own joins, parts and nick changes are found by nick.
export function foldable(li, own) {
  if (!li || li.tagName != "LI"
    || !li.classList.contains("event")
    || li.classList.contains("event-summary")
    || li.classList.contains("self")
    || !FOLDABLE.some((c) => li.classList.contains(c)))
    return false;
  if (own) {
    const me = own.toLowerCase();
    const nick = li.querySelector(".message-nick")?.getAttribute("data-nick");
    if (nick?.toLowerCase() == me || li.getAttribute("data-old-nick")?.toLowerCase() == me)
      return false;
  }
  return true;
}

// the row's event, for Run.add
export function event_of(li) {
  const kind = FOLDABLE.find((c) => li.classList.contains(c));
  const node = li.querySelector(".message-nick");
  const nick = node?.getAttribute("data-nick");
  if (kind == "nick")
    return { kind, nick, node, old_nick: li.getAttribute("data-old-nick") };
  if (kind == "mode") {
    const text = [...li.childNodes].filter((n) => n.nodeName != "TIME").map((n) => n.textContent).join("").trim();
    return { kind, text };
  }
  return { kind, nick, node };
}

function day(li) {
  const t = li.getAttribute("data-time");
  if (!t) return null;
  const d = new Date(t * 1000);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function same_day(a, b) {
  return day(a) == day(b);
}

export function run_of(li) {
  if (li?.classList.contains("event-summary"))
    return li;
  return li?.summary || null;
}

function make_summary() {
  const li = document.createElement("LI");
  li.classList.add("event", "event-summary");
  const text = document.createElement("SPAN");
  text.classList.add("event-summary-text");
  li.append(text);
  li.run = new Run();
  li.rows = [];
  // the full list only when the line is cut off, built on hover
  li.addEventListener("mouseenter", () => {
    if (li.run.truncated())
      li.setAttribute("title", li.run.full());
    else
      li.removeAttribute("title");
  });
  return li;
}

function add_row(summary, row) {
  summary.run.add(event_of(row));
  summary.rows.push(row);
  row.classList.add("folded");
  row.summary = summary;
}

function draw(summary) {
  // names as the rows show them: bold, user@host in their tooltip
  summary.querySelector(".event-summary-text").replaceChildren(...summary.run.parts().map((p) =>
    typeof p == "string" ? p : p.node ? p.node.cloneNode(true) : p.nick));
  summary.querySelector("time")?.remove();
  const last = summary.rows[summary.rows.length - 1];
  const time = last.querySelector("time");
  if (time) {
    const copy = time.cloneNode(true);
    copy.removeAttribute("class");
    summary.append(copy);
  }
  summary.setAttribute("data-time", last.getAttribute("data-time") || "");
  if (summary.hasAttribute("title"))
    summary.removeAttribute("title");
}

// a live row, just appended: looks at the row before it only
export function fold_appended(li, own) {
  if (!foldable(li, own))
    return;
  const prev = li.previousElementSibling;
  if (!foldable(prev, own) || !same_day(prev, li))
    return;

  let summary = prev.summary;
  if (!summary) {
    summary = make_summary();
    prev.before(summary);
    add_row(summary, prev);
  }
  add_row(summary, li);
  draw(summary);
}

// groups the runs among first..last (siblings, inclusive)
export function fold_span(first, last, own) {
  let run = [];
  const flush = () => {
    if (run.length >= 2) {
      const summary = make_summary();
      run[0].before(summary);
      for (const row of run)
        add_row(summary, row);
      draw(summary);
    }
    run = [];
  };

  for (let el = first; el; el = el.nextElementSibling) {
    if (foldable(el, own) && !el.summary) {
      if (run.length && !same_day(run[run.length - 1], el))
        flush();
      run.push(el);
    }
    else {
      flush();
    }
    if (el == last)
      break;
  }
  flush();
}

// takes a run apart: its rows stay (unfolded) unless remove_rows
export function remove_run(summary, remove_rows) {
  for (const row of summary.rows) {
    if (remove_rows) {
      row.remove();
    }
    else {
      row.classList.remove("folded");
      delete row.summary;
    }
  }
  summary.remove();
}
