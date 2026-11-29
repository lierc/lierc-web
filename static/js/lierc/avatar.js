// An avatar image, through our image proxy as a 40px square (shown at
// 20px): never loaded from its own URL, which would tell whoever set it
// every viewer's address.
export function avatar_src(url) {
  return `https://noembed.com/i/40/40/${url}`;
}

// The letter on a generated avatar: the nick's first character.
export function avatar_initial(nick) {
  return (Array.from(nick)[0] ?? "?").toUpperCase();
}
