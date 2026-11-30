// Our image proxy (web-imageproxy on relaychat.party): <width>/<height>/<url>
// resizes (0 keeps that side), still/<width>/<height>/<url> takes a GIF's
// first frame, and a bare <url> passes it through. Images are loaded
// through it, not from their own URLs, so the sites they're on don't see
// every viewer's address.
export const IMAGE_PROXY = "https://relaychat.party/i";
