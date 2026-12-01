// The screen-reader announcement queue. Every spoken line goes through here, so two lines in the same frame are both heard.
// Lines are spaced `gap` ms apart, at most `max` wait (the oldest are dropped), and an identical line is preceded by an empty
// string so the live region sees a change and reads it again.
export function createSay({ set, schedule = (fn, ms) => setTimeout(fn, ms), cancel = (id) => clearTimeout(id), max = 4, gap = 250 }) {
  let queue = [], timer = null, last = null;
  const flush = () => {
    timer = null;
    if (!queue.length) return;
    const t = queue[0];
    if (t === last) { last = ''; set(''); timer = schedule(flush, gap); return; }
    queue.shift(); last = t; set(t);
    timer = schedule(flush, gap);
  };
  return {
    say(text) {
      const t = String(text);
      if (!t) return;
      queue.push(t);
      while (queue.length > max) queue.shift();
      if (timer === null) flush();
    },
    clear() { queue = []; if (timer !== null) cancel(timer); timer = null; last = null; set(''); },
    get pending() { return queue.length; },
  };
}
