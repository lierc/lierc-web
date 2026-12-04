// A long press: one pointer held for delay ms without moving more than
// slop px from where it went down. on_fire runs when it's held long
// enough; up() then reports it, so its click can be ignored. A second
// pointer going down cancels the press (a pinch, not a press). No DOM:
// the caller passes pointer ids and positions.
export class LongPress {
  #delay;
  #slop;
  #on_fire;
  #set_timer;
  #clear_timer;
  // the press being tracked ({id, x, y}), or null
  #press = null;
  #timer = null;
  #fired = false;

  // set_timer and clear_timer default to the real ones, called unbound (a
  // browser's refuse to be called as our methods)
  constructor({ delay = 500, slop = 10, on_fire,
    set_timer = (f, ms) => setTimeout(f, ms), clear_timer = (t) => clearTimeout(t) }) {
    this.#delay = delay;
    this.#slop = slop;
    this.#on_fire = on_fire;
    this.#set_timer = set_timer;
    this.#clear_timer = clear_timer;
  }

  down(id, x, y) {
    if (this.#press) {
      this.cancel();
      return;
    }
    this.#fired = false;
    this.#press = { id, x, y };
    this.#timer = this.#set_timer(() => {
      this.#timer = null;
      if (!this.#press)
        return;
      this.#fired = true;
      this.#on_fire();
    }, this.#delay);
  }

  move(id, x, y) {
    const p = this.#press;
    if (!p || p.id != id || this.#fired)
      return;
    if (Math.hypot(x - p.x, y - p.y) > this.#slop)
      this.cancel();
  }

  // The pointer lifted: whether its press had fired. Resets.
  up(id) {
    if (!this.#press || this.#press.id != id)
      return false;
    const fired = this.#fired;
    this.cancel();
    return fired;
  }

  cancel() {
    if (this.#timer != null)
      this.#clear_timer(this.#timer);
    this.#timer = null;
    this.#press = null;
    this.#fired = false;
  }
}
