// Our image proxy (web-imageproxy on relaychat.party): <width>/<height>/<url>
// resizes (0 keeps that side), still/<width>/<height>/<url> takes a GIF's
// first frame, and a bare <url> passes it through. Images are loaded
// through it, mostly so they come at a sensible size.
export const IMAGE_PROXY = "https://relaychat.party/i";

// Loads img from src (a proxy URL for href, an image link), falling back
// to href itself when that fails: some sites refuse the proxy's server
// (Newegg's Akamai, as unusual traffic). The fallback is full size, with
// no referrer; not over http (a mixed-content block) nor, with still set,
// for a GIF (only the proxy can stop it playing).
export function load_image(img, src, href, { still = false } = {}) {
  img.onerror = () => {
    img.onerror = null;
    if (!href.startsWith("https://") || (still && /\.gif(?:$|[?#])/i.test(href)))
      return;
    img.referrerPolicy = "no-referrer";
    img.src = href;
  };
  img.src = src;
}
