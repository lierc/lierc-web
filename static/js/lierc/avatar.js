import { IMAGE_PROXY } from "./image-proxy.js";
// An avatar image, through our image proxy as a size px square (twice
// what's shown; the nick list's 20px by default): never loaded from its
// own URL, which would tell whoever set it every viewer's address.
export function avatar_src(url, size = 40) {
  return `${IMAGE_PROXY}/${size}/${size}/${url}`;
}

// The letter on a generated avatar: the nick's first character.
export function avatar_initial(nick) {
  return (Array.from(nick)[0] ?? "?").toUpperCase();
}
