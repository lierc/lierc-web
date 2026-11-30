// IRC's line limit is in bytes (512, UTF-8), so a message is measured and
// split in bytes, not characters: é is 2 bytes and most emoji are 4.

const encoder = new TextEncoder();

export function byte_length(text) {
  return encoder.encode(text).length;
}

// Splits text into pieces of at most max bytes, at word boundaries where
// it can and between characters (never inside one) where a word alone is
// longer than max.
export function split_bytes(text, max) {
  const pieces = [];
  let buf = "";
  let len = 0;

  const flush = () => {
    if (buf)
      pieces.push(buf);
    buf = "";
    len = 0;
  };

  for (const word of text.split(/(\b)/)) {
    const size = byte_length(word);
    if (len + size <= max) {
      buf += word;
      len += size;
      continue;
    }
    flush();
    if (size <= max) {
      buf = word;
      len = size;
      continue;
    }
    // a word longer than a whole piece: by character (code point)
    for (const char of word) {
      const n = byte_length(char);
      if (len + n > max)
        flush();
      buf += char;
      len += n;
    }
  }
  flush();
  return pieces;
}

// The longest nick!user@host prefix we allow for when the server relays a
// line: a 63-byte host, a 10-byte username and the @.
const max_userhost_len = 63 + 10 + 1;

// The PRIVMSG lines that send text to target: one per piece of each
// non-empty line, each piece leaving room for the prefix the server adds
// when it relays the line (liercd refuses a line over IRC's limit rather
// than let the server cut it short). Throws on more than 20 lines' worth.
// https://github.com/irssi/irssi/blob/fcd3ec467ff0e5943f34bb3a906bbe07ba6963ff/src/irc/core/irc-servers.c#L207
export function privmsg_lines(target, text, own_nick) {
  const max = 510 - "!: PRIVMSG :".length - byte_length(target) - byte_length(own_nick) - max_userhost_len;
  const lines = [];
  for (const value of text.split(/[\r\n]/)) {
    if (!value)
      continue;
    if (byte_length(value) > max * 20)
      throw new Error("This is too much text!");
    for (const piece of split_bytes(value, max))
      lines.push(`PRIVMSG ${target} :${piece}`);
  }
  return lines;
}
