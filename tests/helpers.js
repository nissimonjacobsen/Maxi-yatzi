// Hjælpere til Figurspil-tests.
// Instrumenterer siden før spillets kode kører: logger tale og al lydafspilning,
// så testen ved hvilket dyr/instrument der blev spillet, og simulerer en dansk stemme
// med realistisk tempo (headless Chromium har ingen talestemmer).
const INIT = `(() => {
  const L = window.__log = [];
  const T0 = performance.now(), now = () => Math.round(performance.now() - T0);
  window.__now = now;
  speechSynthesis.speak = function (u) {
    const ms = 350 + u.text.length * 75;
    L.push({ t: now(), k: 'say', text: u.text });
    clearTimeout(window.__ttsT);
    window.__ttsT = setTimeout(() => { L.push({ t: now(), k: 'sayEnd', text: u.text }); u.onend && u.onend(); }, ms);
  };
  const cancel = speechSynthesis.cancel.bind(speechSynthesis);
  speechSynthesis.cancel = function () { clearTimeout(window.__ttsT); return cancel(); };
  const bufKey = new WeakMap(), abUrl = new WeakMap();
  // den indtalte stemme hentes som filer: husk hvilken fil et ArrayBuffer kom fra
  const f0 = window.fetch;
  window.fetch = (...a) => f0(...a).then(r => { const url = String(a[0]); if (!/stemme\\//.test(url)) return r;
    const ab = r.arrayBuffer.bind(r); r.arrayBuffer = () => ab().then(x => { abUrl.set(x, url); return x; }); return r; });
  const dec = AudioContext.prototype.decodeAudioData;
  // genkend lyden på indholdet (længde + bytes fra flere steder); flere lyde kan have samme filstørrelse
  const fp = (n, at) => [n, ...[.3, .45, .6, .75, .9].map(f => at(Math.floor(n * f)))].join(',');
  AudioContext.prototype.decodeAudioData = function (ab, ...r) {
    const u = new Uint8Array(ab), key = fp(u.length, i => u[i]), url = abUrl.get(ab);
    return dec.call(this, ab, ...r).then(b => {
      if (url) { const h = url.match(/stemme\\/(\\w+)\\.mp3/)[1]; bufKey.set(b, 'say:' + Object.keys(VOX).find(t => VOX[t] === h)); return b; }
      if (!window.__fpMap && typeof SNDS !== 'undefined') { window.__fpMap = {}; for (const k in SNDS) { const s = atob(SNDS[k]); window.__fpMap[fp(s.length, i => s.charCodeAt(i))] = k; } }
      bufKey.set(b, window.__fpMap && window.__fpMap[key]); return b;
    });
  };
  const sv = AudioParam.prototype.setValueAtTime;
  AudioParam.prototype.setValueAtTime = function (v, t) { if (this.__first === undefined) this.__first = v; return sv.call(this, v, t); };
  const os = OscillatorNode.prototype.start;
  OscillatorNode.prototype.start = function () {
    L.push({ t: now(), k: 'osc', type: this.type, f: Math.round(this.frequency.__first ?? this.frequency.value) });
    return os.apply(this, arguments);
  };
  const bs = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function () {
    const b = this.buffer, key = b && bufKey.get(b);
    if (key && key.startsWith('say:')) { const text = key.slice(4); L.push({ t: now(), k: 'say', text, vox: true });
      this.addEventListener('ended', () => L.push({ t: now(), k: 'sayEnd', text })); return bs.apply(this, arguments); }
    const kind = key ? 'mp3' : !b || b.length === 1 ? 'unlock' : Math.abs(b.duration - 2) < .01 ? 'noise' : Math.abs(b.duration - 1.8) < .01 ? 'guitar' : 'other';
    L.push({ t: now(), k: 'buf', kind, key });
    return bs.apply(this, arguments);
  };
})();`;

// Fingeraftryk for de kodegenererede lyde (første oscillator)
const SYN = [['sine', 176, 'tromme'], ['sine', 523, 'xylofon'], ['sawtooth', 392, 'trompet'], ['sine', 659, 'klokke'], ['square', 440, 'brandbil'], ['sawtooth', 82, 'skib']];
function identify(entries) {
  for (const e of entries) {
    if (e.k === 'buf' && e.kind === 'mp3') return e.key;
    if (e.k === 'buf' && e.kind === 'guitar') return 'guitar';
    if (e.k === 'osc') { const m = SYN.find(s => s[0] === e.type && s[1] === e.f); if (m) return m[2]; }
  }
  if (entries.filter(e => e.k === 'buf' && e.kind === 'noise').length >= 8 && !entries.some(e => e.k === 'osc')) return 'rasleaeg';
  return null;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
const log = page => page.evaluate(() => window.__log);
const mark = page => page.evaluate(() => window.__log.length);
const since = (page, i) => page.evaluate(i => window.__log.slice(i), i);

async function open(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.addInitScript(INIT);
  await page.goto('/figurspil/');
  return errors;
}

// Forældremenu: langt tryk på tandhjulet, vælg indstilling, luk
async function setOpt(page, set, v) {
  const b = await page.locator('#gear').boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down(); await sleep(1700); await page.mouse.up();
  await page.locator(`#parent .seg[data-set="${set}"] button[data-v="${v}"]`).click();
  await page.locator('#pclose').click();
}

// Venter til spillet har spurgt og spillet lyden; returnerer figurens id
async function waitTarget(page, from = 0) {
  for (let k = 0; k < 120; k++) {
    await sleep(100);
    const s = await since(page, from);
    const i = s.map(e => e.k === 'say' && /sådan/.test(e.text)).lastIndexOf(true);
    if (i >= 0) { const id = identify(s.slice(i + 1)); if (id) return id; }
  }
  throw new Error('Ingen lyd efter spørgsmålet');
}

async function cardIds(page) {
  const map = await page.evaluate(() => Object.fromEntries(ITEMS.map(i => [i.ub, i.id])));
  return (await page.$$eval('.card', b => b.map(x => x.getAttribute('aria-label')))).map(l => map[l]);
}

const stars = page => page.locator('.screen:not(.hide) .stars path[fill="#ffcf4a"]').count();

// --- touch (rigtige touch-hændelser via CDP; kræver hasTouch) ---
async function cdp(page) { return page.context().newCDPSession(page); }
async function touchDrag(c, a, b, steps = 14) {
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: a.x, y: a.y, id: 1 }] });
  const mx = (a.x + b.x) / 2 + 40, my = (a.y + b.y) / 2 - 40; // bue, så korte flyt ikke tolkes som tryk
  for (let s = 1; s <= steps; s++) {
    const t = s / steps, x = (1 - t) ** 2 * a.x + 2 * (1 - t) * t * mx + t * t * b.x, y = (1 - t) ** 2 * a.y + 2 * (1 - t) * t * my + t * t * b.y;
    await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y, id: 1 }] }); await sleep(16);
  }
  await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
async function touchTap(c, a) {
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: a.x, y: a.y, id: 1 }] }); await sleep(60);
  await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
// Træk én finger i en bue rundt om et centrum (til drejehåndtaget)
async function touchArc(c, center, start, deg, steps = 16) {
  const r = Math.hypot(start.x - center.x, start.y - center.y), a0 = Math.atan2(start.y - center.y, start.x - center.x);
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: start.x, y: start.y, id: 1 }] });
  for (let s = 1; s <= steps; s++) {
    const a = a0 + (deg * Math.PI / 180) * s / steps;
    await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: center.x + r * Math.cos(a), y: center.y + r * Math.sin(a), id: 1 }] }); await sleep(16);
  }
  await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
// Brikkernes tilstand: centrum, vinkel, størrelse og centrum af brikkens hul
const pieces = page => page.evaluate(() => [...document.querySelectorAll('.piece')].map(el => {
  const r = el.getBoundingClientRect(), h = document.getElementById('h' + el.dataset.i).getBoundingClientRect();
  const m = /rotate\((-?[\d.]+)deg/.exec(el.style.transform);
  return { i: +el.dataset.i, a: m ? +m[1] : 0, done: el.classList.contains('done'), S: parseFloat(el.style.width),
    c: { x: r.left + r.width / 2, y: r.top + r.height / 2 }, hole: { x: h.left + h.width / 2, y: h.top + h.height / 2 } };
}));

const VIEWPORTS = {
  'telefon stående': { width: 390, height: 844 },
  'telefon liggende': { width: 844, height: 390 },
  'lille android': { width: 360, height: 640 },
  'lille android liggende': { width: 640, height: 360 },
  'ipad stående': { width: 820, height: 1180 },
  'ipad liggende': { width: 1180, height: 820 },
};
const CATS = { gaard: 'Dyr på gården', vild: 'Vilde dyr', trafik: 'Biler, tog og fly', musik: 'Musik', jul: 'Jul', alle: 'Det hele' };

module.exports = { INIT, identify, sleep, log, mark, since, open, setOpt, waitTarget, cardIds, stars, cdp, touchDrag, touchTap, touchArc, pieces, VIEWPORTS, CATS };
