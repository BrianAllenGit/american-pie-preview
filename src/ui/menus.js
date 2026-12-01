// Every menu is real DOM, built with createElement and textContent only (street names are untrusted data).
// Arrow keys and Tab move focus, Enter activates, Escape backs out. Focus lands on the first control.
import { ticketLines, summaryRows, goalProgress } from './view.js';
import { formatCents } from '../game/economy.js';
import { ACTIONS, ACTION_LABELS } from '../input/controls.js';
import { CREDIT } from './papermap.js';
import { GAME_NAME, GAME_NAME_UPPER } from '../config.js';

const CREDIT_LINES = [
  'Map data © OpenStreetMap contributors, available under the Open Database License (openstreetmap.org/copyright).',
  'three.js 0.187.0, © three.js authors, MIT License.',
  'VT323 font by Peter Hull, SIL Open Font License 1.1.',
  'Songs, sounds, textures, people and code: original, made for this game. All rights reserved.',
  'American Pie is a real pizza place at 150 Main Street, Monroe CT. This is an unofficial fan game, not affiliated with them; no logo, menu or people of theirs are used.',
];

function h(tag, opts = {}, kids = []) {
  const el = document.createElement(tag);
  if (opts.cls) el.className = opts.cls;
  if (opts.text !== undefined) el.textContent = String(opts.text);
  if (opts.attrs) for (const [k, v] of Object.entries(opts.attrs)) el.setAttribute(k, String(v));
  if (opts.on) for (const [k, fn] of Object.entries(opts.on)) el.addEventListener(k, fn);
  for (const k of kids) if (k) el.append(k);
  return el;
}
const keyName = (code) => String(code).replace(/^Key/, '').replace(/^Digit/, '').replace(/^Arrow/, 'Arrow ');

export function createMenus(root, { onAction = () => {}, say: sayFn = null } = {}) {
  let current = null;
  let capture = null; // action waiting for a key in the controls screen
  const panel = h('div', { cls: 'panel', attrs: { role: 'dialog', 'aria-modal': 'true' } });
  const banner = h('div', { cls: 'banner', attrs: { role: 'status' } });
  banner.hidden = true;
  root.append(banner, panel);
  panel.hidden = true;
  const act = (type, payload) => () => onAction(type, payload);
  const btn = (text, type, payload, cls = '') => h('button', { cls: `btn ${cls}`.trim(), text, attrs: { type: 'button' }, on: { click: act(type, payload) } });
  const say = (t) => { if (sayFn) sayFn(t); };

  const screens = {
    title(m) {
      const goal = goalProgress(m.savingsCents);
      const bar = h('div', { cls: 'goal', attrs: { role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(goal.pct), 'aria-label': goal.label } }, [h('div', { cls: 'goal-fill' })]);
      bar.firstChild.style.width = `${goal.pct.toFixed(2)}%`;
      return [
        h('h1', { cls: 'logo', text: GAME_NAME_UPPER }),
        h('p', { cls: 'sub', text: 'Monroe, Connecticut, 2004' }),
        m.dayLabel ? h('p', { cls: 'day', text: `Next shift: ${m.dayLabel}, 4:00 PM` }) : null,
        h('p', { cls: 'credit', text: CREDIT_LINES[0] }),
        h('div', { cls: 'buttons' }, [
          btn('Clock in', 'clockIn', null, 'primary'),
          btn('Short shift (5 minutes)', 'clockInShort'),
          btn('How to play', 'howto'),
          btn('Settings', 'settings'),
          btn('Controls', 'controls'),
          btn('Credits', 'credits'),
        ]),
        h('p', { cls: 'money', text: `Saved: ${formatCents(m.savingsCents)}. Shifts worked: ${m.shiftsWorked}.` }),
        h('p', { cls: 'goal-label', text: `${goal.label} (${goal.pct.toFixed(1)} percent)` }),
        bar,
        m.originNote ? h('p', { cls: 'origin', text: m.originNote }) : null,
      ];
    },
    pickup(m) {
      const chosen = new Set();
      const room = m.max - m.carried.length;
      const take = h('button', { cls: 'btn primary', text: 'Take 0', attrs: { type: 'button' }, on: { click: () => onAction('take', { ids: [...chosen] }) } });
      const refresh = () => { take.textContent = `Take ${chosen.size} selected`; take.disabled = chosen.size === 0; };
      const cards = m.waiting.map((t) => {
        const card = h('button', { cls: 'ticket', attrs: { type: 'button', 'aria-pressed': 'false' } }, ticketLines(t).map((l, i) => h('span', { cls: i ? 'tl' : 'tl addr', text: l })));
        card.addEventListener('click', () => {
          if (chosen.has(t.id)) chosen.delete(t.id); else if (chosen.size < room) chosen.add(t.id);
          card.setAttribute('aria-pressed', String(chosen.has(t.id)));
          refresh();
        });
        return card;
      });
      refresh();
      return [
        h('h2', { text: 'Pickup counter' }),
        h('p', { text: m.waiting.length ? `Kyle has ${m.waiting.length} ticket${m.waiting.length > 1 ? 's' : ''} on the spike. You can carry ${room} more.` : 'No tickets on the spike right now. Kyle shrugs.' }),
        h('div', { cls: 'tickets' }, cards),
        h('div', { cls: 'buttons row' }, [
          m.waiting.length && room > 0 ? take : null,
          m.waiting.length && room > 0 ? btn(`Take as many as I can (${Math.min(room, m.waiting.length)})`, 'take', { ids: m.waiting.slice(0, room).map((t) => t.id) }) : null,
          btn('Clock out', 'clockOutAsk'),
          btn(m.onFoot ? 'Step back' : 'Back to the car', 'close'),
        ]),
        m.carried.length ? h('p', { cls: 'small', text: `${m.onFoot ? 'In your hands' : 'In the car'}: ${m.carried.length} order${m.carried.length > 1 ? 's' : ''}.` }) : null,
      ];
    },
    door(m) {
      return [
        h('h2', { text: m.title }),
        ...m.lines.map((l) => h('p', { cls: l.speaker ? 'line' : '', text: l.speaker ? `${l.speaker}: ${l.text}` : l.text })),
        h('div', { cls: 'buttons' }, m.canDeliver ? [btn('Hand over the pizza', 'deliver', null, 'primary'), btn(m.onFoot ? 'Step back' : 'Back to the car', 'close')] : [btn(m.onFoot ? 'Step back' : 'Back to the car', 'close', null, 'primary')]),
      ];
    },
    gas(m) {
      const room = Math.max(0, m.tank - m.fuel);
      const gal = (c) => Math.min(room, c / m.price);
      return [
        h('h2', { text: 'Gas pump' }),
        h('p', { text: `Tank: ${m.fuel.toFixed(1)} of ${m.tank} gallons. Gas is ${formatCents(m.price)} a gallon. Saved: ${formatCents(m.savingsCents)}.` }),
        h('div', { cls: 'buttons' }, [
          btn(`$5.00 (${gal(500).toFixed(1)} gallons)`, 'refuel', { gallons: gal(500) }),
          btn(`$10.00 (${gal(1000).toFixed(1)} gallons)`, 'refuel', { gallons: gal(1000) }),
          btn(`Fill it up (${room.toFixed(1)} gallons, ${formatCents(Math.round(room * m.price))})`, 'refuel', { gallons: room }, 'primary'),
          btn('Back to the car', 'close'),
        ]),
      ];
    },
    rescue(m) {
      return [
        h('h2', { text: 'Out of gas' }),
        h('p', { text: 'The engine coughs and quits. There is a pay phone on every other corner in 2004.' }),
        h('p', { text: m.savingsCents < 300 ? 'Kyle can bring a 1 gallon can. You are short on cash, so it is free.' : 'Kyle can bring a 1 gallon can for $3.00.' }),
        h('div', { cls: 'buttons' }, [btn('Call the shop', 'rescue', null, 'primary'), btn('Not yet', 'close')]),
      ];
    },
    pause(m) {
      return [
        h('h2', { cls: 'osd', text: 'PAUSE ‖' }),
        h('p', { text: `${m.day}, ${m.clock}. Saved: ${formatCents(m.savingsCents)}.` }),
        ...(m.carried || []).map((t) => h('p', { cls: 'small', text: `Order: ${t}` })),
        h('div', { cls: 'buttons' }, [
          btn('Resume', 'resume', null, 'primary'),
          btn('Settings', 'settings'), btn('Controls', 'controls'), btn('How to play', 'howto'),
          btn('Back on the road', 'reset'),
          btn('End shift early (paid for time worked)', 'endEarlyAsk'),
          btn('Quit to title (paid for time worked)', 'quitAsk'),
        ]),
      ];
    },
    settings(m) {
      const s = m.settings;
      const rows = [];
      const toggle = (key, text) => {
        const b = h('button', { cls: 'btn toggle', text: `${text}: ${s[key] ? 'On' : 'Off'}`, attrs: { type: 'button', 'aria-pressed': String(!!s[key]) }, on: { click: act('setting', { key, value: !s[key] }) } });
        rows.push(b);
      };
      const slider = (key, text, min, max, step, fmt) => {
        const id = `set-${key}`;
        const out = h('span', { cls: 'val', text: fmt(s[key]) });
        const input = h('input', { attrs: { id, type: 'range', min, max, step, value: s[key] } });
        input.addEventListener('input', () => { out.textContent = fmt(Number(input.value)); onAction('setting', { key, value: Number(input.value), live: true }); });
        rows.push(h('div', { cls: 'slider' }, [h('label', { text, attrs: { for: id } }), input, out]));
      };
      const pct = (v) => `${Math.round(v * 100)} percent`;
      slider('musicVol', 'Music volume', 0, 1, 0.05, pct);
      slider('sfxVol', 'Effects volume', 0, 1, 0.05, pct);
      toggle('tapeHiss', 'Tape hiss');
      toggle('captions', 'Captions');
      slider('captionSize', 'Caption size', 1, 2, 0.25, (v) => `${Math.round(v * 100)} percent`);
      slider('fov', 'Field of view', 60, 90, 1, (v) => `${v} degrees`);
      const scales = [1, 1.25, 1.5];
      rows.push(h('div', { cls: 'row', attrs: { role: 'group', 'aria-label': 'Menu text size' } }, [h('span', { text: 'Menu text size' }), ...scales.map((v) => h('button', { cls: 'btn small-btn', text: `${v * 100} percent`, attrs: { type: 'button', 'aria-pressed': String(s.uiScale === v) }, on: { click: act('setting', { key: 'uiScale', value: v }) } }))]));
      const clocks = [['timed', 'Timed'], ['open', 'Open']];
      rows.push(h('div', { cls: 'row', attrs: { role: 'group', 'aria-label': 'Shift clock' } }, [h('span', { text: 'Shift clock (next shift)' }), ...clocks.map(([v, t]) => h('button', { cls: 'btn small-btn', text: t, attrs: { type: 'button', 'aria-pressed': String(s.shiftClock === v) }, on: { click: act('setting', { key: 'shiftClock', value: v }) } }))]));
      toggle('reducedMotion', 'Reduced motion');
      toggle('letterbox', 'Movie letterbox');
      toggle('beacon', 'Sky beacon (light column over where you are headed)');
      toggle('easyMap', 'Easy map (pencil dot for where you are)');
      toggle('lighter', 'Lighter effects');
      const qs = [['auto', m.quality === 'phone' ? 'Auto (phone)' : 'Auto'], ['full', 'Full'], ['modern', 'Modern retro'], ['phone', 'Phone']];
      rows.push(h('div', { cls: 'row', attrs: { role: 'group', 'aria-label': 'Picture quality' } }, [h('span', { text: 'Picture quality' }), ...qs.map(([v, t]) => h('button', { cls: 'btn small-btn', text: t, attrs: { type: 'button', 'aria-pressed': String(s.quality === v) }, on: { click: act('setting', { key: 'quality', value: v }) } }))]));
      return [h('h2', { text: 'Settings' }), h('div', { cls: 'settings' }, rows), h('div', { cls: 'buttons' }, [btn('Back', 'back', null, 'primary')])];
    },
    controls(m) {
      const list = ACTIONS.map((a) => {
        const keys = (m.keys[a] || []).map(keyName).join(', ');
        const waiting = capture === a;
        return h('div', { cls: 'keyrow' }, [
          h('span', { cls: 'kname', text: ACTION_LABELS[a] }),
          h('span', { cls: 'kkeys', text: waiting ? 'Press a key' : keys }),
          h('button', { cls: 'btn small-btn', text: waiting ? 'Waiting' : 'Change', attrs: { type: 'button', 'aria-label': `Change ${ACTION_LABELS[a]}` }, on: { click: () => { capture = a; onAction('controlsRefresh'); } } }),
        ]);
      });
      return [
        h('h2', { text: 'Controls' }),
        m.touch ? h('p', { cls: 'small', text: 'Touch: drag on the left to steer (driving) or walk (on foot). GAS and BRAKE are on the right. Drag on the right half to look around on foot. USE gets in and out, talks and knocks. The ... button opens tape, lights, horn, cruise and Back on the road. Keys cannot be changed on a touch screen.' }) : null,
        h('p', { cls: 'small', text: 'Gamepad: right trigger gas, left trigger brake, left stick steer, right stick look, A interact, Y map, X tape, Start pause.' }),
        h('p', { cls: 'small', text: 'On foot, the same keys walk: Gas walks forward, Brake walks back, Steer left and right turn, Look left and right sidestep. Interact gets out and in of the car, talks to Kyle at the counter and knocks on doors. Gamepad: left stick up and down walks, left stick left and right turns, right stick turns, A interacts.' }),
        m.message ? h('p', { cls: 'warn', attrs: { role: 'alert' }, text: m.message }) : null,
        h('div', { cls: 'keys' }, list),
        h('div', { cls: 'buttons row' }, [btn('Reset to defaults', 'resetKeys'), btn('Back', 'back', null, 'primary')]),
      ];
    },
    howto(m) {
      const key = (a) => (m.touch && a === 'interact' ? 'USE' : ((m.keys && m.keys[a]) || []).map(keyName)[0] || '?');
      return [
        h('h2', { text: 'How to play' }),
        h('p', { text: `It is October 2004. You drive for ${GAME_NAME} on Main Street from 4:00 to 9:00 PM. One game hour is six real minutes.` }),
        h('p', { text: `Pull into the lot by the shop and press ${key('interact')} (Interact) to get out. Walk in the door, up to Kyle at the counter, and press ${key('interact')} to pick up tickets. Carry up to 3. Walk back to the car and press ${key('interact')} to get in.` }),
        h('p', { text: (m.touch ? 'There is no GPS. Tap MAP for the paper map,' : 'There is no GPS. Press M for the paper map,') + ' read the green street signs, and look for the house number on the mailbox. After dark, the house that ordered leaves its porch light on.' }),
        h('p', { text: `Stop near the house, press ${key('interact')} to get out, walk up to the porch and press ${key('interact')} to knock. Tips are small. You keep $7.00 an hour, paid when you clock out at the counter.` }),
        m.touch ? h('p', { text: 'Touch: drag the left side of the screen to steer, hold GAS to go and BRAKE to stop. On foot, drag on the left to walk and drag on the right to look. USE gets in and out of the car, talks to Kyle and knocks. MAP opens the paper map. II pauses.' }) : null,
        m.touch ? null : h('p', { text: `On foot: ${key('gas')} and ${key('brake')} walk, ${key('left')} and ${key('right')} turn, ${key('lookLeft')} and ${key('lookRight')} sidestep. On a gamepad the left stick walks and turns, the right stick turns.` }),
        h('p', { text: 'Gas is $1.19 a gallon at the station next door. If you run dry, call the shop. Stuck? ' + (m.touch ? 'Pause has Back on the road.' : 'Press R for Back on the road.') }),
        h('p', { cls: 'tip', text: 'Lost? Easy map pencils a dot where you are on the paper map. It is off by default. You can turn it on here or in Settings.' }),
        h('div', { cls: 'buttons' }, [
          h('button', { cls: 'btn toggle', text: `Easy map: ${m.easyMap ? 'On' : 'Off'}`, attrs: { type: 'button', 'aria-pressed': String(!!m.easyMap) }, on: { click: act('setting', { key: 'easyMap', value: !m.easyMap }) } }),
          btn(m.firstRun ? 'Got it, clock in' : 'Back', m.firstRun ? 'howtoDone' : 'back', null, 'primary'),
        ]),
      ];
    },
    summary(m) {
      const rows = summaryRows(m.summary);
      return [
        h('h2', { text: 'Shift over' }),
        h('table', { cls: 'summary' }, [h('tbody', {}, rows.map((r) => h('tr', { cls: r.big ? 'big' : '' }, [h('th', { text: r.label, attrs: { scope: 'row' } }), h('td', { text: r.big ? `${r.value} (the weekly twenty)` : r.value })])))]),
        m.saved === false ? h('p', { cls: 'warn', text: 'Savings could not be kept in this window.' }) : null,
        h('div', { cls: 'buttons' }, [btn('Back to the title', 'toTitle', null, 'primary')]),
      ];
    },
    clockOut(m) {
      return [
        h('h2', { text: 'Clock out?' }),
        h('p', { text: m.text }),
        h('div', { cls: 'buttons' }, [btn('Clock out', 'clockOut', null, 'primary'), btn(m.onFoot ? 'Keep walking' : 'Keep driving', 'close')]),
      ];
    },
    confirmEnd(m) {
      return [
        h('h2', { text: m.quit ? 'Quit to title?' : 'Clock out now?' }),
        h('p', { text: "You're paid for the time you worked." }),
        h('div', { cls: 'buttons' }, [
          btn(m.quit ? 'Yes, quit to title' : 'Yes, clock out', m.quit ? 'quit' : 'endEarly'),
          h('button', { cls: 'btn primary', text: m.onFoot ? 'Keep walking' : 'Keep driving', attrs: { type: 'button', 'data-autofocus': '1' }, on: { click: act('close') } }),
        ]),
      ];
    },
    credits() {
      return [h('h2', { text: 'Credits' }), ...CREDIT_LINES.map((l) => h('p', { text: l })), h('div', { cls: 'buttons' }, [btn('Back', 'back', null, 'primary')])];
    },
    error(m) {
      return [h('h2', { text: m.title || 'Something went wrong' }), h('p', { text: m.text }), m.retry ? h('div', { cls: 'buttons' }, [btn('Retry', 'retry', null, 'primary')]) : null];
    },
    map(m) {
      return [
        h('div', { cls: 'map-wrap' }, [m.canvas]),
        h('p', { cls: 'small map-hint', text: m.touch ? 'Paper map. Drag to move it, pinch or use + and - to zoom. The car coasts while you read.' : 'Paper map. Plus and minus zoom, arrow keys move it. The car coasts while you read. M or Escape closes it.' }),
        h('ul', { cls: 'sr-only', attrs: { 'aria-label': 'Street index' } }, (m.index || []).map((s) => h('li', { text: `${s.name}: ${s.refs.join(', ')}` }))),
        h('p', { cls: 'sr-only', text: CREDIT }),
        h('div', { cls: 'buttons row map-buttons' }, [btn('Close map', 'closeMap', null, 'primary'), m.touch ? btn('+', 'mapZoom', { d: 0.5 }) : null, m.touch ? btn('-', 'mapZoom', { d: -0.5 }) : null]),
      ];
    },
  };

  function focusables() { return [...panel.querySelectorAll('button:not([disabled]), input')]; }
  panel.addEventListener('keydown', (e) => {
    if (capture) {
      e.preventDefault(); e.stopPropagation();
      const a = capture; capture = null;
      if (e.code === 'Escape') onAction('controlsRefresh');
      else onAction('remap', { action: a, code: e.code });
      return;
    }
    const list = focusables();
    const i = list.indexOf(document.activeElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !(document.activeElement && document.activeElement.type === 'range'))) {
      if (current === 'map') return;
      e.preventDefault(); e.stopPropagation();
      const d = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : -1;
      if (list.length) list[(i + d + list.length) % list.length].focus();
    } else if (e.key === 'Escape') {
      e.preventDefault(); e.stopPropagation();
      onAction('back', { from: current });
    }
  });

  return {
    get current() { return current; },
    get capturing() { return capture; },
    panel,
    show(name, model = {}) {
      const build = screens[name];
      if (!build) throw new Error(`no menu ${name}`);
      const keepFocusIdx = name === current ? focusables().indexOf(document.activeElement) : -1;
      if (name !== 'controls') capture = null;
      current = name;
      panel.replaceChildren(...build(model).filter(Boolean));
      panel.className = `panel panel-${name}`;
      panel.setAttribute('aria-label', name);
      panel.hidden = false;
      const list = focusables();
      const target = keepFocusIdx >= 0 && list[keepFocusIdx] ? list[keepFocusIdx] : (panel.querySelector('[data-autofocus]') || list[0]);
      if (target) target.focus({ preventScroll: true });
      if (keepFocusIdx < 0) say(panel.querySelector('h1, h2') ? panel.querySelector('h1, h2').textContent : name);
    },
    hide() { current = null; capture = null; panel.hidden = true; panel.replaceChildren(); },
    banner(text) { banner.hidden = !text; banner.textContent = text || ''; },
  };
}
