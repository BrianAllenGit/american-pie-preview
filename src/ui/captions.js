// Caption queue: at most 3 on screen, a repeat of the same text within 3 s is dropped.
export const MAX_VISIBLE = 3;
export const REPEAT_MS = 3000;

export function createCaptions({ now = () => Date.now() } = {}) {
  let list = [];
  const lastSeen = new Map();
  const tick = () => { const t = now(); list = list.filter((c) => c.until > t); };
  return {
    push(text, { speaker = null, ms = 2500 } = {}) {
      const t = now();
      const k = String(text);
      if (lastSeen.has(k) && t - lastSeen.get(k) < REPEAT_MS) return false;
      lastSeen.set(k, t);
      tick();
      list.push({ text: k, speaker, until: t + ms });
      if (list.length > MAX_VISIBLE) list = list.slice(-MAX_VISIBLE);
      return true;
    },
    visible() { tick(); return list.map(({ text, speaker }) => ({ text, speaker })); },
    tick,
    clear() { list = []; },
  };
}
