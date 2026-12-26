// Spiltests for Figurspil (Hvem siger? og Puslespil).
// Testene spiller spillet i en rigtig browser med touch og lytter (via instrumentering) efter,
// hvilken lyd spillet afspiller, så de kan svare rigtigt og forkert med vilje.
const { test, expect } = require('@playwright/test');
const H = require('./helpers');

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

async function startLyt(page, cat) {
  await page.getByRole('button', { name: 'Hvem siger?' }).tap();
  await page.getByRole('button', { name: H.CATS[cat] }).tap();
}
async function startPuz(page, cat) {
  await page.getByRole('button', { name: 'Puslespil' }).tap();
  await page.getByRole('button', { name: H.CATS[cat] }).tap();
  await expect(page.locator('.piece').first()).toBeVisible();
  await H.sleep(300);
}

test('siden indlæses uden fejl', async ({ page }) => {
  const errors = await H.open(page);
  await expect(page.getByRole('button', { name: 'Hvem siger?' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Puslespil' })).toBeVisible();
  expect(errors).toEqual([]);
});

for (const cat of Object.keys(H.CATS)) {
  test(`Hvem siger? (${cat}): forkert svar giver ingen stjerne, rigtigt svar giver en`, async ({ page }) => {
    const errors = await H.open(page);
    await startLyt(page, cat);
    const target = await H.waitTarget(page);
    const ids = await H.cardIds(page);
    expect(ids).toContain(target);
    const wrong = ids.findIndex(id => id !== target);
    await page.locator('.card').nth(wrong).tap();
    await expect(page.locator('.card').nth(wrong)).toHaveClass(/wig/);
    await H.sleep(500);
    expect(await H.stars(page)).toBe(0);
    await page.locator('.card').nth(ids.indexOf(target)).tap();
    await expect(page.locator('.card').nth(ids.indexOf(target))).toHaveClass(/good/);
    await expect.poll(() => H.stars(page), { timeout: 10_000 }).toBe(1);
    expect(errors).toEqual([]);
  });
}

test('Hvem siger?: fem rigtige svar giver fest, og derefter flere billeder', async ({ page }) => {
  await H.open(page);
  await startLyt(page, 'vild');
  let from = 0;
  for (let r = 0; r < 5; r++) {
    const t = await H.waitTarget(page, from);
    const ids = await H.cardIds(page);
    from = await H.mark(page);
    await page.locator('.card').nth(ids.indexOf(t)).tap();
    if (r < 4) await expect.poll(() => H.stars(page), { timeout: 10_000 }).toBe(r + 1);
  }
  await expect(page.locator('#party')).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('#party')).toBeHidden({ timeout: 10_000 });
  await expect.poll(async () => (await H.cardIds(page)).length, { timeout: 15_000 }).toBe(3);
});

test('fejl F2: tilbage midt i rosen giver ingen stjerne eller tale i den nye kategori', async ({ page }) => {
  await H.open(page);
  await startLyt(page, 'gaard');
  const t = await H.waitTarget(page);
  const ids = await H.cardIds(page);
  await page.locator('.card').nth(ids.indexOf(t)).tap();
  await H.sleep(300);
  await page.locator('#lyt [data-back]').tap();
  const from = await H.mark(page);
  await page.getByRole('button', { name: 'Musik' }).tap();
  await H.sleep(8000);
  expect(await H.stars(page)).toBe(0);
  const said = (await H.since(page, from)).filter(e => e.k === 'say').map(e => e.text);
  expect(said.filter(x => /^Ja!/.test(x))).toEqual([]);            // ingen gammel ros
  expect(said.filter(x => /sådan/.test(x)).length).toBe(1);        // kun én ny runde
});

test('fejl F3: mange hurtige forkerte tryk giver ikke en lydlavine', async ({ page }) => {
  await H.open(page);
  await H.setOpt(page, 'n', '4');
  await startLyt(page, 'gaard');
  const t = await H.waitTarget(page);
  await H.sleep(2500);
  const ids = await H.cardIds(page);
  const wrong = ids.map((id, i) => (id !== t ? i : -1)).filter(i => i >= 0);
  const from = await H.mark(page);
  for (let k = 0; k < 8; k++) { await page.locator('.card').nth(wrong[k % wrong.length]).tap(); await H.sleep(120); }
  await H.sleep(4500);
  const s = await H.since(page, from);
  const boings = s.filter(e => e.k === 'osc' && e.f === 320).length;
  const rep = await page.evaluate(id => ITEMS.find(i => i.id === id).rep, t);
  const targetPlays = s.filter(e => e.k === 'buf' && e.kind === 'mp3' && e.key === t).length;
  expect(boings).toBeLessThanOrEqual(2);
  expect(targetPlays).toBeLessThanOrEqual(rep);   // målet gentages højst én gang
});

for (const [name, viewport] of Object.entries(H.VIEWPORTS)) {
  test.describe(name, () => {
    test.use({ viewport });

    test('fejl F1: alle kategorier kan ses og trykkes på', async ({ page }) => {
      await H.open(page);
      await page.getByRole('button', { name: 'Hvem siger?' }).tap();
      for (const label of Object.values(H.CATS))
        await expect(page.getByRole('button', { name: label })).toBeInViewport({ ratio: 1 });
    });

    test('puslespil: brikker er store nok og ligger på skærmen', async ({ page }) => {
      await H.open(page);
      await H.setOpt(page, 'n', '4');
      await startPuz(page, 'trafik');
      const P = await H.pieces(page);
      for (const p of P) {
        expect(p.S).toBeGreaterThanOrEqual(110);
        expect(p.c.x - p.S / 2).toBeGreaterThanOrEqual(-1);
        expect(p.c.y - p.S / 2).toBeGreaterThanOrEqual(-1);
        expect(p.c.x + p.S / 2).toBeLessThanOrEqual(viewport.width + 1);
        expect(p.c.y + p.S / 2).toBeLessThanOrEqual(viewport.height + 1);
      }
    });
  });
}

for (const cat of Object.keys(H.CATS)) {
  test(`puslespil (${cat}): forkert hul sender brikken hjem, rigtigt hul snapper`, async ({ page }) => {
    const errors = await H.open(page);
    await startPuz(page, cat);
    const c = await H.cdp(page);
    let P = await H.pieces(page);
    const [a, b] = P;
    await H.touchDrag(c, a.c, b.hole);
    await H.sleep(600);
    const a2 = (await H.pieces(page)).find(p => p.i === a.i);
    expect(a2.done).toBe(false);
    expect(Math.hypot(a2.c.x - a.c.x, a2.c.y - a.c.y)).toBeLessThan(3);
    for (const p of P) {
      const q = (await H.pieces(page)).find(x => x.i === p.i);
      await H.touchDrag(c, q.c, q.hole);
      await expect.poll(async () => (await H.pieces(page)).find(x => x.i === p.i).done).toBe(true);
      await H.sleep(300);
    }
    await expect.poll(() => H.stars(page), { timeout: 15_000 }).toBe(P.length);
    expect(errors).toEqual([]);
  });
}

test('puslespil: brikker ligger lige som standard, og et tryk drejer dem ikke', async ({ page }) => {
  await H.open(page);
  await startPuz(page, 'gaard');
  const c = await H.cdp(page);
  for (let board = 0; board < 2; board++) {
    const P = await H.pieces(page);
    expect(P.every(p => p.a === 0)).toBe(true);
    await H.touchTap(c, P[0].c);
    await H.sleep(500);
    expect((await H.pieces(page))[0].a).toBe(0);
    for (const p of P) {
      const q = (await H.pieces(page)).find(x => x.i === p.i);
      await H.touchDrag(c, q.c, q.hole);
      await H.sleep(3500);
    }
    await expect.poll(async () => (await H.pieces(page)).some(p => !p.done), { timeout: 15_000 }).toBe(true);
  }
});

async function solveBoard(page, c) {
  for (const p of await H.pieces(page)) {
    const q = (await H.pieces(page)).find(x => x.i === p.i);
    await H.touchDrag(c, q.c, q.hole);
    await H.sleep(3500);
  }
  await expect.poll(async () => (await H.pieces(page)).some(p => !p.done), { timeout: 15_000 }).toBe(true);
}

test('puslespil: festen kommer først, når hele pladen er lagt', async ({ page }) => {
  await H.open(page);
  await H.setOpt(page, 'n', '4');
  await startPuz(page, 'gaard');
  const c = await H.cdp(page);
  const P = await H.pieces(page);
  expect(P.length).toBe(4);
  await expect(page.locator('#starsP b')).toHaveCount(4);      // én stjerne pr. brik
  for (const [k, p] of P.entries()) {
    const q = (await H.pieces(page)).find(x => x.i === p.i);
    await H.touchDrag(c, q.c, q.hole);
    await expect.poll(() => H.stars(page)).toBe(k + 1);
    if (k < P.length - 1) { await H.sleep(3500); await expect(page.locator('#party')).toBeHidden(); }
  }
  await expect(page.locator('#party')).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('#party')).toBeHidden({ timeout: 10_000 });
  await expect.poll(async () => (await H.pieces(page)).every(p => !p.done), { timeout: 5000 }).toBe(true);
  expect(await H.stars(page)).toBe(0);
});

test('puslespil: et tryk lidt ved siden af brikken griber den alligevel', async ({ page }) => {
  await H.open(page);
  await startPuz(page, 'vild');
  const c = await H.cdp(page);
  const p = (await H.pieces(page))[0];
  const vh = page.viewportSize().height, dy = p.c.y + p.S * 0.62 < vh - 5 ? p.S * 0.62 : -p.S * 0.62;
  const off = { x: p.c.x, y: p.c.y + dy };                       // uden for brikkens firkant
  await H.touchDrag(c, off, { x: p.hole.x, y: p.hole.y + dy });
  await expect.poll(async () => (await H.pieces(page)).find(x => x.i === p.i).done).toBe(true);
});

const norm = a => ((a % 360) + 540) % 360 - 180;

test('puslespil: en skæv brik drejer, mens man trækker i den, uden håndtag', async ({ page }) => {
  await H.open(page);
  await H.setOpt(page, 'rot', '1');
  await startPuz(page, 'gaard');
  const c = await H.cdp(page);
  await solveBoard(page, c);                                     // første plade er lige
  await expect(page.locator('.rh')).toHaveCount(0);              // intet håndtag
  const p = (await H.pieces(page))[0];
  expect(p.a).not.toBe(0);
  // grib nær et hjørne og træk væk fra hullet: brikken svinger efter fingeren
  const g = { x: p.c.x + p.S * .35, y: p.c.y + p.S * .35 };
  const away = { x: g.x + (p.c.x < 200 ? 120 : -120), y: g.y - 40 };
  await H.touchDrag(c, g, away);
  await H.sleep(300);
  const q = (await H.pieces(page)).find(x => x.i === p.i);
  expect(q.done).toBe(false);
  expect(Math.abs(norm(q.a - p.a))).toBeGreaterThan(5);
});

test('puslespil: en skæv brik retter sig op og falder på plads, når den trækkes hen på hullet', async ({ page }) => {
  await H.open(page);
  await H.setOpt(page, 'rot', '1');
  await startPuz(page, 'gaard');
  const c = await H.cdp(page);
  await solveBoard(page, c);
  for (const p0 of await H.pieces(page)) {
    const p = (await H.pieces(page)).find(x => x.i === p0.i);
    expect(p.a).not.toBe(0);
    const g = { x: p.c.x + p.S * .3, y: p.c.y - p.S * .3 };       // grib skævt, ikke i midten
    // fingeren ender dér, hvor grebspunktet sidder, når brikken står lige på hullet
    const r = -p.a * Math.PI / 180, ox = p.S * .3, oy = -p.S * .3;
    await H.touchDrag(c, g, { x: p.hole.x + ox * Math.cos(r) - oy * Math.sin(r), y: p.hole.y + ox * Math.sin(r) + oy * Math.cos(r) });
    await expect.poll(async () => (await H.pieces(page)).find(x => x.i === p.i).done).toBe(true);
    expect((await H.pieces(page)).find(x => x.i === p.i).a).toBe(0);
    await H.sleep(3500);
  }
});

test('puslespil: uden skæve brikker drejer et træk i hjørnet ikke brikken', async ({ page }) => {
  await H.open(page);
  await startPuz(page, 'vild');
  const c = await H.cdp(page);
  const p = (await H.pieces(page))[0];
  await H.touchDrag(c, { x: p.c.x + p.S * .35, y: p.c.y + p.S * .35 }, { x: p.c.x + p.S * .35 + (p.c.x < 200 ? 100 : -100), y: p.c.y });
  await H.sleep(300);
  expect((await H.pieces(page)).find(x => x.i === p.i).a).toBe(0);
});

test('langt tryk (fingeren holdes 1,5 s) vælger spil, kategori og billede', async ({ page }) => {
  await H.open(page);
  const c = await H.cdp(page);
  const hold = async loc => {
    const b = await loc.boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2;
    await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
    await H.sleep(1500);
    await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  await hold(page.getByRole('button', { name: 'Hvem siger?' }));
  await expect(page.locator('#cats')).toBeVisible();
  await hold(page.getByRole('button', { name: 'Dyr på gården' }));
  await expect(page.locator('#lyt')).toBeVisible();
  const t = await H.waitTarget(page);
  const ids = await H.cardIds(page);
  await hold(page.locator('.card').nth(ids.indexOf(t)));
  await expect(page.locator('.card').nth(ids.indexOf(t))).toHaveClass(/good/);
  await hold(page.locator('#lyt [data-back]'));
  await expect(page.locator('#cats')).toBeVisible();
});

test('puslespil: en brik kan ikke trækkes ud til skærmkanten', async ({ page }) => {
  await H.open(page);
  await startPuz(page, 'gaard');
  const c = await H.cdp(page);
  const p = (await H.pieces(page))[0];
  const W = page.viewportSize().width;
  await H.touchDrag(c, p.c, { x: W - 2, y: p.c.y });
  await H.sleep(500);
  const q = (await H.pieces(page)).find(x => x.i === p.i);
  expect(q.c.x + q.S / 2).toBeLessThanOrEqual(W - 4);
});

test('forældremenu har indstilling for fuld skærm, og den huskes', async ({ page }) => {
  await H.open(page);
  await H.setOpt(page, 'fs', '0');
  await page.reload();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('figurspil')).fs)).toBe(0);
});

test.describe('forældremenu på telefon', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  const gearAt = async page => { const b = await page.locator('#gear').boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };

  test('åbner, når man holder fingeren på tandhjulet', async ({ page }) => {
    await H.open(page);
    const c = await H.cdp(page), a = await gearAt(page);
    await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...a, id: 1 }] });
    await H.sleep(1700);
    await expect(page.locator('#parent')).toBeVisible();
    await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(page.locator('#parent')).toBeVisible();
  });

  test('åbner, selv om telefonen afbryder det lange tryk undervejs', async ({ page }) => {
    await H.open(page);
    const c = await H.cdp(page), a = await gearAt(page);
    await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...a, id: 1 }] });
    await H.sleep(300);
    // sådan som Android gør, når den selv overtager et langt tryk
    await page.evaluate(() => document.getElementById('gear').dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerType: 'touch' })));
    await H.sleep(1400);
    await expect(page.locator('#parent')).toBeVisible();
    await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  });

  test('et kort tryk åbner ikke menuen', async ({ page }) => {
    await H.open(page);
    const c = await H.cdp(page);
    await H.touchTap(c, await gearAt(page));
    await H.sleep(1800);
    await expect(page.locator('#parent')).toBeHidden();
  });
});

test('lyden spiller aldrig flere gange oven i sig selv, når man trykker på højttaleren mange gange', async ({ page }) => {
  await H.open(page);
  await startLyt(page, 'gaard');
  const id = await H.waitTarget(page);
  await H.sleep(2500);
  const rep = await page.evaluate(id => ITEMS.find(i => i.id === id).rep || 1, id);
  const b = await page.locator('#spk').boundingBox(), c = await H.cdp(page);
  const m = await H.mark(page);
  for (let k = 0; k < 5; k++) { await H.touchTap(c, { x: b.x + b.width / 2, y: b.y + b.height / 2 }); await H.sleep(150); }
  await H.sleep(5000);
  const starts = (await H.since(page, m)).filter(e => e.k === 'buf' && e.kind === 'mp3' && e.key === id).length;
  expect(starts / rep).toBe(1);
});

test('alle figurer har tegning, lyd og navn, og hver kategori har mindst 14', async ({ page }) => {
  await H.open(page);
  const r = await page.evaluate(() => {
    const per = {}; ITEMS.forEach(i => per[i.cat] = (per[i.cat] || 0) + 1);
    const SYNTH = ['tromme', 'guitar', 'xylofon', 'trompet', 'klokke', 'rasleaeg', 'brandbil', 'skib'];
    return { per, n: ITEMS.length, uden: ITEMS.filter(i => !FIGS[i.id] || !(SNDS[i.id] || SYNTH.includes(i.id)) || !i.ub || !i.be).map(i => i.id),
      dubletter: ITEMS.length - new Set(ITEMS.map(i => i.id)).size };
  });
  expect(r.uden).toEqual([]);
  expect(r.dubletter).toBe(0);
  for (const c of ['gaard', 'vild', 'trafik', 'musik']) expect(r.per[c]).toBeGreaterThanOrEqual(14);
});

test('stemme: spillet bruger den indtalte stemme, og alle sætninger har en lydfil', async ({ page }) => {
  await H.open(page);
  const r = await page.evaluate(async () => {
    const cap = s => s[0].toUpperCase() + s.slice(1), pr = i => SIG[i.id] || (i.ord ? `${cap(i.be)} siger ${i.ord}!` : `Det er ${i.ub}!`);
    const need = ['Hvem siger sådan?', 'Hvad lyder sådan?', 'Godt klaret!', 'Hvem siger?', 'Puslespil', 'Dyr på gården', 'Vilde dyr', 'Biler, tog og fly', 'Musik', 'Det hele', 'Saml billedet', 'Farvelæg', 'Rød', 'Gul', 'Grøn', 'Blå', 'Orange', 'Lilla', 'Lyserød', 'Brun', 'Turkis', 'Lyseblå', 'Grå', 'Sort', 'Viskelæder', 'Sikke flotte farver!', 'Huskespil', 'Kan du finde to ens?', 'Jul', 'Loppespil',
      ...ITEMS.flatMap(i => [pr(i), 'Ja! ' + pr(i), 'Hvor er ' + i.be + '?'])];
    const mangler = need.filter(t => !VOX[t]);
    const st = await Promise.all(Object.values(VOX).map(h => fetch('stemme/' + h + '.mp3', { method: 'HEAD' }).then(x => x.status)));
    return { mangler, fejl: st.filter(s => s !== 200).length };
  });
  expect(r.mangler).toEqual([]);
  expect(r.fejl).toBe(0);
  await startLyt(page, 'gaard');
  await H.waitTarget(page);
  const said = (await H.log(page)).filter(e => e.k === 'say');
  expect(said.length).toBeGreaterThan(0);
  expect(said.every(e => e.vox)).toBe(true);            // ingen telefonoplæsning
});

test('stemme: mangler en lydfil, bruges telefonens stemme i stedet', async ({ page }) => {
  await page.route('**/stemme/**', r => r.abort());
  await H.open(page);
  await startLyt(page, 'gaard');
  await H.waitTarget(page);
  const said = (await H.log(page)).filter(e => e.k === 'say');
  expect(said.some(e => !e.vox && /sådan/.test(e.text))).toBe(true);
});

// ---------- Saml billedet ----------
async function startSam(page, cat) {
  await page.getByRole('button', { name: 'Saml billedet' }).tap();
  await page.getByRole('button', { name: H.CATS[cat] }).tap();
  await expect(page.locator('.spc').first()).toBeVisible();
  await H.sleep(300);
}
// brikkernes centrum og deres rigtige plads (beregnet ud fra pladen og gitteret)
const samPieces = page => page.evaluate(() => {
  const G = { 2: [1, 2], 3: [1, 3], 4: [2, 2], 6: [2, 3], 8: [2, 4] }, els = [...document.querySelectorAll('.spc')], [r, c] = G[els.length];
  const f = document.querySelector('#sframe svg').getBoundingClientRect();
  return els.map(e => { const k = +e.dataset.k, i = Math.floor(k / c), j = k % c, a = e.getBoundingClientRect();
    return { k, done: e.classList.contains('done'), c: { x: a.left + a.width / 2, y: a.top + a.height / 2 },
      t: { x: f.left + (j + .5) * f.width / c, y: f.top + (i + .5) * f.height / r }, cell: Math.min(f.width / c, f.height / r) }; });
});

test('Saml billedet: billedet samles, giver stjerne og ros, og næste billede har flere brikker', async ({ page }) => {
  const errors = await H.open(page);
  await startSam(page, 'gaard');
  const c = await H.cdp(page);
  let P = await samPieces(page);
  expect(P.length).toBe(2);
  for (const p of P) { await H.touchDrag(c, p.c, p.t); await H.sleep(250); }
  await expect.poll(async () => (await samPieces(page)).every(p => p.done)).toBe(true);
  await expect(page.locator('#sframe')).toHaveClass(/whole/);
  await expect.poll(() => H.stars(page), { timeout: 12_000 }).toBe(1);
  expect((await H.log(page)).some(e => e.k === 'say' && /siger|Det er/.test(e.text))).toBe(true);
  await expect.poll(async () => (await samPieces(page)).length, { timeout: 8000 }).toBe(3);
  expect(errors).toEqual([]);
});

test('Saml billedet: en brik tæt på sin plads klikker på plads, en langt væk gør ikke', async ({ page }) => {
  await H.open(page);
  await startSam(page, 'vild');
  const c = await H.cdp(page);
  const [a, b] = await samPieces(page);
  await H.touchDrag(c, a.c, { x: b.t.x, y: b.t.y + 1 });          // på den andens plads
  await H.sleep(500);
  expect((await samPieces(page)).find(p => p.k === a.k).done).toBe(false);
  const a2 = (await samPieces(page)).find(p => p.k === a.k);
  await H.touchDrag(c, a2.c, { x: a.t.x + a.cell * .25, y: a.t.y - a.cell * .2 }); // upræcist, men tæt på
  await expect.poll(async () => (await samPieces(page)).find(p => p.k === a.k).done).toBe(true);
});

test('Saml billedet: forældremenuen kan låse antallet af brikker', async ({ page }) => {
  await H.open(page);
  await H.setOpt(page, 'sn', '3');
  await startSam(page, 'trafik');
  expect((await samPieces(page)).length).toBe(3);
});

for (const [name, vp] of Object.entries(H.VIEWPORTS)) {
  test.describe(name, () => {
    test.use({ viewport: vp });
    test('Saml billedet med 4 brikker: alle brikker ligger synligt på skærmen og dækker ikke for hinanden', async ({ page }) => {
      await H.open(page);
      await page.evaluate(() => localStorage.setItem('figurspil', JSON.stringify({ sn: 8 })));   // gammel indstilling fra før grænsen: giver stadig kun 4
      await page.reload();
      await startSam(page, 'musik');
      const r = await page.evaluate(() => {
        const s = document.getElementById('sam').getBoundingClientRect();
        const pcs = [...document.querySelectorAll('.spc')].map(e => { const a = e.getBoundingClientRect(), k = a.width * .12;
          return { l: a.left + k, r: a.right - k, t: a.top + k, b: a.bottom - k, w: a.width - 2 * k, h: a.height - 2 * k }; });
        let ov = 0; for (let i = 0; i < pcs.length; i++) for (let j = i + 1; j < pcs.length; j++) { const a = pcs[i], c = pcs[j];
          ov = Math.max(ov, Math.max(0, Math.min(a.r, c.r) - Math.max(a.l, c.l)) * Math.max(0, Math.min(a.b, c.b) - Math.max(a.t, c.t)) / (a.w * a.h)); }
        return { n: pcs.length, ov, ude: pcs.filter(a => a.l < s.left - 1 || a.r > s.right + 1 || a.t < s.top - 1 || a.b > s.bottom + 1).length, min: Math.min(...pcs.map(a => a.w)) };
      });
      expect(r.n).toBe(4);
      expect(r.ude).toBe(0);
      expect(r.ov).toBeLessThan(.1);
      expect(r.min).toBeGreaterThan(50);
    });
  });
}

for (const [w, h] of [[320, 480], [360, 560], [375, 553], [412, 780], [640, 300], [1024, 700]]) {
  test.describe(`forside ${w}x${h}`, () => {
    test.use({ viewport: { width: w, height: h } });
    test('forside: alle seks spil-knapper kan ses hele på skærmen', async ({ page }) => {
      await page.goto('/figurspil/');
      const r = await page.evaluate(() => [...document.querySelectorAll('#home .big')].map(e => {
        const b = e.getBoundingClientRect(), q = e.querySelector('.pic').getBoundingClientRect();
        return { top: b.top, bottom: b.bottom, left: b.left, right: b.right, pw: q.width, ph: q.height };
      }));
      expect(r.length).toBe(6);
      for (const x of r) {
        expect(x.top).toBeGreaterThanOrEqual(0);
        expect(x.bottom).toBeLessThanOrEqual(h);
        expect(x.left).toBeGreaterThanOrEqual(0);
        expect(x.right).toBeLessThanOrEqual(w);
        expect(x.pw).toBeGreaterThan(50);
        expect(Math.abs(x.pw - x.ph)).toBeLessThan(2);
      }
    });
  });
}

// ---------- Farvelæg ----------
async function startFar(page, cat) {
  await page.getByRole('button', { name: 'Farvelæg' }).tap();
  await page.getByRole('button', { name: H.CATS[cat] }).tap();
  await expect(page.locator('#fpaper [data-r]').first()).toBeAttached();
  await H.sleep(300);
}
// et punkt på skærmen, hvor flade r ligger øverst (ikke under et øje eller en anden flade)
const farPoint = (page, r) => page.evaluate(r => {
  const els = [...document.querySelectorAll(`#fpaper [data-r="${r}"]`)];
  for (const e of els) { const b = e.getBoundingClientRect();
    for (let i = 1; i < 10; i++) for (let j = 1; j < 10; j++) { const x = b.left + b.width * i / 10, y = b.top + b.height * j / 10, h = document.elementFromPoint(x, y);
      const q = h && h.closest('[data-r]'); if (q && +q.dataset.r === r) return { x, y }; } }
  return null }, r);
// en flades farve (en hale/snabel er farvet på stregen)
const farFills = page => page.evaluate(() => { const o = {}; document.querySelectorAll('#fpaper [data-r][fill]:not(.fbg)').forEach(e => { o[e.dataset.r] = e.dataset.st ? e.style.stroke.replace(/rgb\((\d+), (\d+), (\d+)\)/, (m, a, b, c) => '#' + [a, b, c].map(x => (+x).toString(16).padStart(2, '0')).join('')).replace('#ffffff', '#fff') : e.getAttribute('fill') }); return o });
const farRegions = async page => Object.keys(await farFills(page)).map(Number);
async function farTapSwatch(page, label) { await page.locator(`#ftools [aria-label="${label}"]`).tap(); await H.sleep(150); }

test('Farvelæg: mal en flade, så farves den; når alt er farvet, kommer lyd, ros, stjerne og tegningen i galleriet', async ({ page }) => {
  await H.open(page);
  await page.evaluate(() => localStorage.removeItem('figurspil-galleri'));
  await startFar(page, 'gaard');
  const c = await H.cdp(page), regs = await farRegions(page), names = ['Rød', 'Gul', 'Grøn', 'Blå', 'Orange', 'Lilla', 'Lyserød', 'Brun'];
  expect(regs.length).toBeGreaterThanOrEqual(3);
  expect(Object.values(await farFills(page)).every(f => f === '#fff')).toBe(true);
  const m = await H.mark(page);
  for (const r of regs) {
    await farTapSwatch(page, names[r % 8]);
    await farPaintRegion(page, c, r);
  }
  const fills = await farFills(page);
  expect(Object.values(fills).every(f => f !== '#fff')).toBe(true);
  await expect.poll(() => H.stars(page), { timeout: 15000 }).toBe(1);
  const said = (await H.since(page, m)).filter(e => e.k === 'say').map(e => e.text);
  expect(said).toContain('Rød');
  expect(said).toContain('Sikke flotte farver!');
  await expect(page.locator('#fnext')).toHaveClass(/pulse/);
  const gal = await page.evaluate(() => JSON.parse(localStorage.getItem('figurspil-galleri')));
  expect(gal.length).toBe(1);
  expect(gal[0].c.slice(0, regs.length).every(x => x)).toBe(true);
  // galleriet viser tegningen med de samme farver
  await page.locator('#galBtn').tap();
  await expect(page.locator('.gthumb')).toHaveCount(1);
  const tf = await page.evaluate(() => [...document.querySelectorAll('.gthumb [data-r]:not(.fbg)')].map(e => e.getAttribute('fill')));
  expect(tf.every(f => f !== '#fff')).toBe(true);
  await page.locator('.gthumb').tap();
  await expect(page.locator('#gbig')).toBeVisible();
  await H.sleep(600);                                   // et tryk lige efter åbning lukker den ikke igen
  await page.locator('#gbig').tap();
  await expect(page.locator('#gbig')).toBeHidden();
  // tilbage til tegningen, og pilen giver en ny tom tegning
  await page.locator('#galS [data-back]').tap();
  await expect(page.locator('#farS')).toBeVisible();
  const nb = await page.locator('#fnext').boundingBox();   // pilen pulserer, så tryk direkte
  await H.touchTap(c, { x: nb.x + nb.width / 2, y: nb.y + nb.height / 2 }); await H.sleep(300);
  expect(Object.values(await farFills(page)).every(f => f === '#fff')).toBe(true);
});

test('Farvelæg: fortryd og viskelæder gør fladen hvid igen; en halv tegning kommer ikke i galleriet', async ({ page }) => {
  await H.open(page);
  await page.evaluate(() => localStorage.removeItem('figurspil-galleri'));
  await startFar(page, 'vild');
  const c = await H.cdp(page), [r0, r1] = await farRegions(page);
  await farTapSwatch(page, 'Rød');
  await farPaintRegion(page, c, r0);
  expect((await farFills(page))[r0]).toBe('#e8453c');
  await page.locator('#fundo').tap(); await H.sleep(150);
  expect((await farFills(page))[r0]).toBe('#fff');
  await farTapSwatch(page, 'Blå');
  await farPaintRegion(page, c, r1);
  expect((await farFills(page))[r1]).toBe('#3b7dd8');
  await farTapSwatch(page, 'Viskelæder');
  await farPaintRegion(page, c, r1);
  expect((await farFills(page))[r1]).toBe('#fff');
  // øjne og andre detaljer bliver ikke farvet
  const details = await page.evaluate(() => [...document.querySelectorAll('#fpaper svg [fill]:not([data-r])')].filter(e => !['none', '#fff', '#ffffff'].includes(e.getAttribute('fill').toLowerCase())).length);
  expect(details).toBeGreaterThan(0);
  expect(await page.evaluate(() => localStorage.getItem('figurspil-galleri'))).toBeNull();
});

test('Farvelæg: forældremenuen kan vælge 4 farver; alle figurer i spillet har mindst 3 flader', async ({ page }) => {
  await H.open(page);
  await H.setOpt(page, 'fc', '4');
  await startFar(page, 'musik');
  await expect(page.locator('#ftools .sw[data-c]')).toHaveCount(5);   // 4 farver + viskelæder
  await expect(page.locator('#fundo')).toHaveCount(1);
  // tegn mange figurer: aldrig cykel, trekant, slange, rasleæg eller xylofon (for få flader)
  const seen = new Set();
  for (let k = 0; k < 12; k++) {
    const n = await page.evaluate(() => new Set([...document.querySelectorAll('#fpaper [data-r]')].map(e => e.dataset.r)).size);
    expect(n).toBeGreaterThanOrEqual(3);
    seen.add(await page.locator('#fpaper').innerHTML());
    await page.locator('#fnext').tap(); await H.sleep(80);
  }
  expect(seen.size).toBeGreaterThan(3);
});

for (const [name, vp] of Object.entries(H.VIEWPORTS)) {
  test.describe(name, () => {
    test.use({ viewport: vp });
    test('Farvelæg: tegningen og alle farver kan ses og rammes på skærmen', async ({ page }) => {
      await H.open(page);
      await startFar(page, 'trafik');
      const r = await page.evaluate(() => {
        const R = e => e.getBoundingClientRect();
        return { p: R(document.getElementById('fpaper')), n: R(document.getElementById('fnext')), sw: [...document.querySelectorAll('#ftools .sw')].map(R), W: innerWidth, H: innerHeight };
      });
      const inside = b => b.left >= 0 && b.top >= 0 && b.right <= r.W + 0.5 && b.bottom <= r.H + 0.5;
      const ov = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
      expect(inside(r.p)).toBe(true);
      expect(r.p.width).toBeGreaterThan(150);
      expect(r.sw.length).toBe(14);   // 12 farver + viskelæder + fortryd
      for (const b of r.sw) { expect(inside(b)).toBe(true); expect(b.width).toBeGreaterThanOrEqual(36); expect(ov(b, r.p)).toBe(0); }
      expect(inside(r.n)).toBe(true);
      for (const b of r.sw) expect(ov(b, r.n)).toBe(0);
    });
  });
}

async function farPaintRegion(page, c, r) {
  let pts = await farGrid(page, r, 8); if (pts.length < 3) pts = await farGrid(page, r, 3);
  if (!pts.length) { const p = await farPoint(page, r); pts = [p, { x: p.x + 1, y: p.y }]; }
  await touchPath(c, pts); await H.sleep(500);
}
// punkter (skærm) inde i flade r, hvor fladen ligger øverst – til at male hen over den
const farGrid = (page, r, step = 8) => page.evaluate(([r, step]) => {
  const out = [], b = [...document.querySelectorAll(`#fpaper [data-r="${r}"][fill]`)].map(e => e.getBoundingClientRect())
    .reduce((a, x) => ({ l: Math.min(a.l, x.left), t: Math.min(a.t, x.top), r: Math.max(a.r, x.right), b: Math.max(a.b, x.bottom) }), { l: 1e9, t: 1e9, r: -1e9, b: -1e9 });
  for (let y = b.t + step / 2, k = 0; y < b.b; y += step, k++) {
    const row = []; for (let x = b.l + step / 2; x < b.r; x += step) { const h = document.elementFromPoint(x, y), q = h && h.closest('[data-r]'); if (q && +q.dataset.r === r) row.push({ x, y }) }
    out.push(...(k % 2 ? row.reverse() : row));
  }
  return out }, [r, step]);
async function touchPath(c, pts) {
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pts[0].x, y: pts[0].y, id: 1 }] });
  for (const p of pts.slice(1)) { await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: p.x, y: p.y, id: 1 }] }); await H.sleep(8); }
  await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
const strokes = page => page.evaluate(() => [...document.querySelectorAll('#fpaper g[clip-path] path')].filter(e => e.style.opacity !== '0').map(e => ({ r: +e.parentNode.dataset.r, col: e.getAttribute('stroke') })));

test('Farvelæg: man maler med fingeren inden for stregerne, og fladen fyldes ud, når det meste er malet', async ({ page }) => {
  await H.open(page);
  await startFar(page, 'gaard');
  const c = await H.cdp(page), regs = await farRegions(page);
  // størst flade (kroppen)
  const sizes = await Promise.all(regs.map(async r => (await farGrid(page, r)).length));
  const r = regs[sizes.indexOf(Math.max(...sizes))];
  const pts = await farGrid(page, r);
  await farTapSwatch(page, 'Blå');
  // et kort strøg: maling, men fladen er ikke fyldt
  await touchPath(c, pts.slice(0, 4)); await H.sleep(150);
  let s = await strokes(page);
  expect(s.length).toBeGreaterThan(0);
  expect(s.every(x => x.r === r && x.col === '#3b7dd8')).toBe(true);
  expect((await farFills(page))[r]).toBe('#fff');
  // fortryd fjerner strøget
  await page.locator('#fundo').tap(); await H.sleep(150);
  expect((await strokes(page)).length).toBe(0);
  // mal hen over hele fladen: den fyldes ud med farven, og strøgene forsvinder
  await touchPath(c, pts); await H.sleep(600);
  expect((await farFills(page))[r]).toBe('#3b7dd8');
  expect((await strokes(page)).length).toBe(0);
  // ingen andre flader har fået farve
  const f = await farFills(page);
  expect(regs.filter(x => x !== r).every(x => f[x] === '#fff')).toBe(true);
});

test('Farvelæg: en farve kan trækkes direkte fra paletten ind i tegningen og male', async ({ page }) => {
  await H.open(page);
  await startFar(page, 'gaard');
  const c = await H.cdp(page), [r0, r1] = await farRegions(page);
  const sw = await page.locator('#ftools [aria-label="Grøn"]').boundingBox();
  const end = await farPoint(page, r0);
  await H.touchDrag(c, { x: sw.x + sw.width / 2, y: sw.y + sw.height / 2 }, end);
  await H.sleep(200);
  const s = await strokes(page), f = await farFills(page);
  expect(s.some(x => x.col === '#5cbf4a') || Object.values(f).includes('#5cbf4a')).toBe(true);   // farven ender i den første flade, fingeren rammer
  await expect(page.locator('#ftools [aria-label="Grøn"]')).toHaveClass(/on/);
  await expect(page.locator('.fdrag')).toHaveCount(0);
  // slippes farven uden for tegningen, sker der intet med tegningen
  const before = (await strokes(page)).length;
  const sw2 = await page.locator('#ftools [aria-label="Lilla"]').boundingBox();
  await H.touchDrag(c, { x: sw2.x + sw2.width / 2, y: sw2.y + sw2.height / 2 }, { x: 4, y: sw2.y + sw2.height });
  await H.sleep(200);
  expect((await strokes(page)).length).toBe(before);
  await expect(page.locator('.fdrag')).toHaveCount(0, { timeout: 5000 });
  // og man kan stadig vælge en farve og male en flade
  await farTapSwatch(page, 'Gul');
  await farPaintRegion(page, c, r1);
  expect((await farFills(page))[r1]).toBe('#ffd93b');
});

test('Farvelæg: løftes fingeren, mens en farve trækkes, bliver farven liggende, så man kan tage fat igen', async ({ page }) => {
  await H.open(page);
  await startFar(page, 'gaard');
  const c = await H.cdp(page), [r0] = await farRegions(page);
  const sw = await page.locator('#ftools [aria-label="Blå"]').boundingBox(), pp = await page.locator('#fpaper').boundingBox();
  // træk et stykke op mod tegningen, men slip før den
  const mid = { x: sw.x + sw.width / 2 + 20, y: pp.y + pp.height + 25 };
  await H.touchDrag(c, { x: sw.x + sw.width / 2, y: sw.y + sw.height / 2 }, mid);
  await H.sleep(300);
  await expect(page.locator('.fdrag.wait')).toHaveCount(1);
  // tag fat i klatten igen og træk den ind i tegningen
  const g = await page.locator('.fdrag').boundingBox();
  await H.touchDrag(c, { x: g.x + g.width / 2, y: g.y + g.height / 2 }, await farPoint(page, r0));
  await H.sleep(200);
  const s = await strokes(page), f = await farFills(page);
  expect(s.some(x => x.col === '#3b7dd8') || Object.values(f).includes('#3b7dd8')).toBe(true);
  await expect(page.locator('.fdrag')).toHaveCount(0);
  // slippes den igen og ingen tager den, flyver den hjem efter et par sekunder
  await H.touchDrag(c, { x: sw.x + sw.width / 2, y: sw.y + sw.height / 2 }, mid);
  await expect(page.locator('.fdrag')).toHaveCount(1);
  await expect(page.locator('.fdrag')).toHaveCount(0, { timeout: 5000 });
});

test('Farvelæg: et strøg bliver i den flade, det startede i, og en ring i farven vises om fingeren', async ({ page }) => {
  await H.open(page);
  await startFar(page, 'gaard');
  const c = await H.cdp(page), regs = await farRegions(page);
  const sizes = await Promise.all(regs.map(async r => (await farGrid(page, r)).length));
  const r = regs[sizes.indexOf(Math.max(...sizes))];
  const inside = (await farGrid(page, r))[0];
  await farTapSwatch(page, 'Rød');
  // fingeren ned: ring i den valgte farve
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: inside.x, y: inside.y, id: 1 }] }); await H.sleep(100);
  await expect(page.locator('.fdrag.ring')).toHaveCount(1);
  expect(await page.locator('.fdrag.ring').evaluate(e => e.style.getPropertyValue('--col'))).toBe('#e8453c');
  // kør hen over hele tegningen (også andre flader)
  const pp = await page.locator('#fpaper').boundingBox();
  for (let i = 0; i <= 30; i++) { const x = pp.x + pp.width * (0.1 + 0.8 * i / 30), y = pp.y + pp.height * (0.3 + 0.4 * ((i % 6) / 6));
    await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y, id: 1 }] }); await H.sleep(10); }
  await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await H.sleep(500);
  await expect(page.locator('.fdrag')).toHaveCount(0);
  const s = await strokes(page), f = await farFills(page);
  expect(s.every(x => x.r === r)).toBe(true);
  expect(regs.filter(x => x !== r).every(x => f[x] === '#fff')).toBe(true);
  // et hurtigt tryk på en stor flade fylder den ikke
  const other = regs.filter(x => x !== r).sort((a, b) => sizes[regs.indexOf(b)] - sizes[regs.indexOf(a)])[0];
  await H.touchTap(c, await farPoint(page, other)); await H.sleep(300);
  if (sizes[regs.indexOf(other)] > 20) expect((await farFills(page))[other]).toBe('#fff');
});

for (const fc of ['alle', 'jul']) test(`Farvelæg (${fc}): tegningerne er rene malebogstegninger – kun sort og hvidt, før man farver`, async ({ page }) => {
  await H.open(page);
  await startFar(page, fc);
  const bad = new Set(), seen = new Set();
  for (let k = 0; k < 40; k++) {
    const r = await page.evaluate(() => {
      const col = s => { const m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)/.exec(s); if (!m) return 'ok';
        const v = [+m[1], +m[2], +m[3]], l = (.2126 * v[0] + .7152 * v[1] + .0722 * v[2]) / 255, sat = (Math.max(...v) - Math.min(...v)) / 255;
        return l > .95 || (l < .32 && sat < .25) ? 'ok' : s };
      const sv = document.querySelector('#fpaper svg'), out = [];
      for (const e of sv.querySelectorAll('path,rect,circle,ellipse,polygon,polyline,line')) {
        if (e.closest('defs,#frip,g[clip-path]') || e.getClientRects().length === 0) continue;
        const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden') continue;
        for (const v of [cs.fill === 'none' ? 'ok' : col(cs.fill), cs.stroke === 'none' ? 'ok' : col(cs.stroke)]) if (v !== 'ok') out.push(e.outerHTML.slice(0, 90) + ' → ' + v);
      }
      return { id: sv.innerHTML.length, out };
    });
    seen.add(r.id); r.out.forEach(x => bad.add(x));
    const nb = await page.locator('#fnext').boundingBox(), c = await H.cdp(page);
    await H.touchTap(c, { x: nb.x + nb.width / 2, y: nb.y + nb.height / 2 }); await H.sleep(60);
  }
  expect(seen.size).toBeGreaterThan(fc === 'jul' ? 5 : 15);
  expect([...bad]).toEqual([]);
});

// ---------- Huskespil ----------
async function startMem(page, cat) {
  await page.getByRole('button', { name: 'Huskespil' }).tap();
  await page.getByRole('button', { name: H.CATS[cat] }).tap();
  await expect(page.locator('#mem .mc').first()).toBeAttached();
  await H.sleep(300);
}
// kortenes forsider (for at finde par) og hvilke der vender op / er fundet
const memState = page => page.evaluate(() => [...document.querySelectorAll('#mem .mc')].map(e => ({
  f: e.querySelector('.fr').innerHTML, up: e.classList.contains('up'), done: e.classList.contains('done') })));
async function memTap(page, i) {
  const b = await page.locator('#mem .mc').nth(i).boundingBox(), c = await H.cdp(page);
  await H.touchTap(c, { x: b.x + b.width / 2, y: b.y + b.height / 2 });
}
const memPairsOf = st => { const m = {}; st.forEach((c, i) => (m[c.f] = m[c.f] || []).push(i)); return Object.values(m); };

test('Huskespil: man vender to kort ad gangen, et par bliver liggende, og alle par giver en stjerne og flere kort', async ({ page }) => {
  const errors = await H.open(page);
  await startMem(page, 'gaard');
  let st = await memState(page);
  expect(st.length).toBe(4);                                   // første runde: 2 par
  expect(st.every(c => !c.up)).toBe(true);
  const pairs = memPairsOf(st);
  expect(pairs.every(p => p.length === 2)).toBe(true);
  for (const [a, b] of pairs) {
    await memTap(page, a); await H.sleep(200);
    expect((await memState(page))[a].up).toBe(true);
    const n0 = (await H.log(page)).length;
    await memTap(page, b);
    await expect.poll(async () => (await memState(page))[b].done, { timeout: 8000 }).toBe(true);
    // stemmen siger, hvad det er ("Koen siger muh!", "Hesten vrinsker!" …)
    await expect.poll(async () => (await H.log(page)).slice(n0).some(e => e.k === 'say' && /!$/.test(e.text)), { timeout: 6000 }).toBe(true);
    await H.sleep(2500);                                       // stemmen siger, hvad det er
  }
  await expect.poll(() => H.stars(page), { timeout: 15000 }).toBe(1);
  await expect.poll(async () => (await memState(page)).length, { timeout: 8000 }).toBe(6);   // næste runde: 3 par
  expect((await memState(page)).every(c => !c.up && !c.done)).toBe(true);
  expect(errors).toEqual([]);
});

test('Huskespil: to forskellige kort vender om igen – af sig selv eller straks, når man trykker på et nyt', async ({ page }) => {
  await H.open(page);
  await startMem(page, 'vild');
  const pairs = memPairsOf(await memState(page));
  const [a] = pairs[0], [b, b2] = pairs[1];
  await memTap(page, a); await H.sleep(150); await memTap(page, b); await H.sleep(300);
  let st = await memState(page);
  expect(st[a].up && st[b].up).toBe(true);
  expect(st[a].done || st[b].done).toBe(false);
  await H.sleep(2800);                                         // de lægger sig ned igen af sig selv
  st = await memState(page);
  expect(st[a].up || st[b].up).toBe(false);
  // igen, men nu trykkes der straks på et tredje kort
  await memTap(page, a); await H.sleep(150); await memTap(page, b); await H.sleep(300);
  await memTap(page, b2); await H.sleep(200);
  st = await memState(page);
  expect(st[a].up).toBe(false);
  expect(st[b].up).toBe(false);
  expect(st[b2].up).toBe(true);
  // man kan ikke vende et kort, der allerede vender op, "ned" igen ved at trykke på det
  await memTap(page, b2); await H.sleep(200);
  expect((await memState(page))[b2].up).toBe(true);
});

test('Huskespil: forældremenuen vælger antal par, og kortene ligger ikke i samme rækkefølge hver gang', async ({ page }) => {
  await H.open(page);
  await H.setOpt(page, 'mp', '4');
  await startMem(page, 'alle');
  const a = (await memState(page)).map(c => c.f);
  expect(a.length).toBe(8);
  expect(memPairsOf(await memState(page)).every(p => p.length === 2)).toBe(true);
  // i "Det hele" er figurerne helst fra forskellige kategorier
  await page.locator('[data-back]:visible').first().tap();
  await page.getByRole('button', { name: H.CATS.alle }).tap(); await H.sleep(300);
  const b = (await memState(page)).map(c => c.f);
  expect(b.length).toBe(8);
  expect(b.join()).not.toBe(a.join());
});

for (const [name, vp] of Object.entries({ ...H.VIEWPORTS, 'lille telefon': { width: 320, height: 480 }, 'meget lav': { width: 640, height: 300 } })) {
  test.describe(`Huskespil ${name}`, () => {
    test.use({ viewport: vp });
    test('Huskespil med 4 par (højst 8 kort): alle kort ligger synligt på skærmen, tilfældigt spredt og uden at dække for hinanden', async ({ page }) => {
      const errors = await H.open(page);
      await page.evaluate(() => localStorage.setItem('figurspil', JSON.stringify({ mp: 6 })));
      await page.reload();
      await startMem(page, 'alle');
      await H.sleep(500);                                  // kortene glider på plads (0,3 s)
      const r = await page.evaluate(() => {
        const cs = [...document.querySelectorAll('#mem .mc')].map(e => { const a = e.getBoundingClientRect(), k = a.width * .12;
          return { l: a.left + k, r: a.right - k, t: a.top + k, b: a.bottom - k, w: a.width - 2 * k, h: a.height - 2 * k, rot: e.style.transform }; });
        let ov = 0; for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) { const a = cs[i], c = cs[j];
          ov = Math.max(ov, Math.max(0, Math.min(a.r, c.r) - Math.max(a.l, c.l)) * Math.max(0, Math.min(a.b, c.b) - Math.max(a.t, c.t)) / (a.w * a.h)); }
        return { n: cs.length, ov, ude: cs.filter(a => a.l < 0 || a.t < 0 || a.r > innerWidth || a.b > innerHeight).length,
          min: Math.min(...cs.map(a => a.w)), skaev: new Set(cs.map(a => /rotate\(([-\d.]+)/.exec(a.rot)[1])).size };
      });
      expect(r.n).toBe(8);
      expect(r.ude).toBe(0);
      expect(r.ov).toBeLessThan(.05);
      expect(r.min).toBeGreaterThan(45);
      expect(r.skaev).toBeGreaterThan(6);
      expect(errors).toEqual([]);
    });
  });
}

// ---------- Jul ----------
test('Jul: kun julefigurer i Jul, og "Det hele" har ingen julefigurer', async ({ page }) => {
  await H.open(page);
  const jul = await page.evaluate(() => ITEMS.filter(i => i.cat === 'jul').map(i => i.id));
  expect(jul.length).toBe(7);
  await startLyt(page, 'jul');
  const t = await H.waitTarget(page);
  expect(jul).toContain(t);
  expect((await H.cardIds(page)).every(id => jul.includes(id))).toBe(true);
  // julemanden og drillenissen "siger" noget; de andre "lyder"
  const q = (await H.log(page)).filter(e => e.k === 'say').map(e => e.text);
  expect(q).toContain(['julemand', 'drillenisse'].includes(t) ? 'Hvem siger sådan?' : 'Hvad lyder sådan?');
  for (let k = 0; k < 4; k++) {
    await page.goto('/figurspil/'); await startLyt(page, 'alle'); await H.waitTarget(page);
    expect((await H.cardIds(page)).some(id => jul.includes(id))).toBe(false);
  }
});

async function memSolve(page) {
  const pairs = memPairsOf(await memState(page));
  for (const [a, b] of pairs) {
    // spillet ignorerer tryk, mens det roser det forrige par – prøv igen, til parret er fundet
    for (let k = 0; k < 6 && !(await memState(page))[b].done; k++) {
      await memTap(page, a); await H.sleep(150); await memTap(page, b);
      await expect.poll(async () => (await memState(page))[b].done, { timeout: 4000 }).toBe(true).catch(() => {});
    }
    expect((await memState(page))[b].done).toBe(true);
    await H.sleep(2600);
  }
  return pairs.length;
}
test('Huskespil: højst 8 kort – 2, 3 og 4 par; 8 kort klaret = vundet og forfra; ny kategori starter forfra', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = await H.open(page);
  await startMem(page, 'gaard');
  const n = [];
  for (let r = 0; r < 3; r++) {
    n.push((await memState(page)).length);
    await memSolve(page);
    if (r < 2) await expect.poll(async () => (await memState(page)).length, { timeout: 15000 }).toBe(n[r] + 2);
  }
  expect(n).toEqual([4, 6, 8]);
  await expect(page.locator('#party')).toBeVisible({ timeout: 15000 });          // vundet: fest
  await expect.poll(async () => (await memState(page)).length, { timeout: 30000 }).toBe(4);   // forfra med 2 par
  // én runde mere, så skift kategori: starter forfra med 2 par
  await memSolve(page);
  await expect.poll(async () => (await memState(page)).length, { timeout: 15000 }).toBe(6);
  await page.locator('[data-back]:visible').first().tap();
  await page.getByRole('button', { name: H.CATS.vild }).tap(); await H.sleep(300);
  expect((await memState(page)).length).toBe(4);
  expect(errors).toEqual([]);
});

test('Farvelæg: tykke streger (snabel, hale, arme) kan farves – et tryk farver hele delen', async ({ page }) => {
  const errors = await H.open(page);
  await startFar(page, 'vild');
  const c = await H.cdp(page);
  for (let k = 0; k < 30 && !(await page.locator('#fpaper [data-st]').count()); k++) {
    const nb = await page.locator('#fnext').boundingBox();
    await H.touchTap(c, { x: nb.x + nb.width / 2, y: nb.y + nb.height / 2 }); await H.sleep(120);
  }
  expect(await page.locator('#fpaper [data-st]').count()).toBeGreaterThan(0);
  await farTapSwatch(page, 'Blå');
  // et punkt midt på stregen, hvor den ligger øverst
  const pt = await page.evaluate(() => { for (const e of document.querySelectorAll('#fpaper [data-st]')) { const L = e.getTotalLength(), m = e.getScreenCTM();
    for (let f = .3; f <= .7; f += .05) { const q = new DOMPoint(e.getPointAtLength(L * f).x, e.getPointAtLength(L * f).y).matrixTransform(m), h = document.elementFromPoint(q.x, q.y);
      if (h && h.closest('[data-st]') === e) return { x: q.x, y: q.y, r: e.dataset.r }; } } return null });
  expect(pt).not.toBeNull();
  await H.touchTap(c, pt); await H.sleep(400);
  const col = await page.evaluate(r => getComputedStyle(document.querySelector(`#fpaper [data-st][data-r="${r}"]`)).stroke, pt.r);
  expect(col).toBe('rgb(59, 125, 216)');
  expect(errors).toEqual([]);
});


// ---------- Loppespil ----------
async function startLop(page, cat) {
  await page.getByRole('button', { name: 'Loppespil' }).tap();
  await page.getByRole('button', { name: H.CATS[cat] }).tap();
  await expect(page.locator('#loppe')).toBeAttached();
  await H.sleep(300);
}
const center = r => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
// loppens og skålenes midtpunkter og figurer
const lopState = page => page.evaluate(() => {
  const c = e => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width }; };
  const l = document.getElementById('loppe'), f = document.getElementById('lop').getBoundingClientRect();
  return { id: l.dataset.id, f: c(l), field: { x: f.x, y: f.y, w: f.width, h: f.height },
    bowls: [...document.querySelectorAll('#lop .skal')].map(b => ({ id: b.dataset.id, ...c(b), glow: b.classList.contains('glow') })) };
});
// lige træk med én finger (rigtige touch-hændelser)
async function swipe(page, a, b, steps = 10) {
  const c = await H.cdp(page);
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: a.x, y: a.y, id: 1 }] });
  for (let s = 1; s <= steps; s++) { const t = s / steps;
    await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, id: 1 }] }); await H.sleep(16); }
  await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
// træk tilbage og slip, så loppen lander præcis på punktet p (+ forskydning)
async function sling(page, st, p, off = { x: 0, y: 0 }) {
  const t = { x: p.x + off.x, y: p.y + off.y };
  await swipe(page, st.f, { x: st.f.x - (t.x - st.f.x) / 3.2, y: st.f.y - (t.y - st.f.y) / 3.2 });
}
async function waitHome(page, st) {   // loppen er tilbage på sin plads
  await expect.poll(async () => { const s = await lopState(page); return Math.hypot(s.f.x - st.f.x, s.f.y - st.f.y) < 2; }, { timeout: 8000 }).toBe(true);
  await H.sleep(150);
}

test('Loppespil: loppen spørger "Hvor er …?", rigtig skål giver lyd, ros, stjerne og en ny loppe', async ({ page }) => {
  const errors = await H.open(page);
  await startLop(page, 'gaard');
  let st = await lopState(page);
  expect(st.bowls.length).toBe(2);
  expect(st.bowls.map(b => b.id)).toContain(st.id);
  const be = await page.evaluate(id => ITEMS.find(i => i.id === id).be, st.id);
  await expect.poll(async () => (await H.log(page)).some(e => e.k === 'say' && e.text === `Hvor er ${be}?`), { timeout: 8000 }).toBe(true);
  const m = await H.mark(page);
  await sling(page, st, st.bowls.find(b => b.id === st.id));
  await expect.poll(() => H.stars(page), { timeout: 10000 }).toBe(1);
  const s = await H.since(page, m);
  expect(H.identify(s)).toBe(st.id);                                        // figurens lyd
  expect(s.some(e => e.k === 'say' && /^Ja! /.test(e.text))).toBe(true);
  await expect.poll(async () => { const n = await lopState(page); return n.id !== st.id || n.bowls.map(b => b.id).join() !== st.bowls.map(b => b.id).join(); }, { timeout: 8000 }).toBe(true);
  expect(errors).toEqual([]);
});

test('Loppespil: forkert skål siger hvad den er, loppen hopper tilbage, og efter to forsøg lyser den rigtige skål', async ({ page }) => {
  const errors = await H.open(page);
  await startLop(page, 'vild');
  const st = await lopState(page);
  const wrong = st.bowls.find(b => b.id !== st.id);
  const tbe = await page.evaluate(id => ITEMS.find(i => i.id === id).be, st.id);
  await H.sleep(1500);
  const m = await H.mark(page);
  await sling(page, st, wrong);
  await expect.poll(async () => (await H.since(page, m)).filter(e => e.k === 'say').map(e => e.text).join('|'), { timeout: 10000 })
    .toMatch(new RegExp(`\\|Hvor er ${tbe}\\?`));
  await waitHome(page, st);
  expect(await H.stars(page)).toBe(0);
  expect((await lopState(page)).bowls.some(b => b.glow)).toBe(false);
  // forbi alle skåle: loppen triller tilbage
  await swipe(page, st.f, { x: st.f.x + 3, y: st.f.y + 30 });          // kort træk tilbage = kort skud
  await expect.poll(async () => (await lopState(page)).bowls.find(b => b.id === st.id).glow, { timeout: 8000 }).toBe(true);
  const s2 = await lopState(page);
  expect(s2.bowls.filter(b => b.glow).length).toBe(1);
  expect(errors).toEqual([]);
});

test('Loppespil: man kan også stryge mod skålen, og hjælpen trækker et næsten-ramt skud ind (uden hjælp tæller det ikke)', async ({ page }) => {
  const errors = await H.open(page);
  await startLop(page, 'gaard');
  let st = await lopState(page);
  let t = st.bowls.find(b => b.id === st.id);
  // kort stryg i retning af skålen
  const d = Math.hypot(t.x - st.f.x, t.y - st.f.y);
  await swipe(page, st.f, { x: st.f.x + (t.x - st.f.x) / 2.4 * .85, y: st.f.y + (t.y - st.f.y) / 2.4 * .85 });   // lidt for kort
  await expect.poll(() => H.stars(page), { timeout: 10000 }).toBe(1);
  // næsten ramt (lidt ved siden af kanten) med hjælp: tæller
  await H.sleep(2500);
  st = await lopState(page); t = st.bowls.find(b => b.id === st.id);
  await sling(page, st, t, { x: 0, y: t.w * .6 });
  await expect.poll(() => H.stars(page), { timeout: 10000 }).toBe(2);
  // uden hjælp: samme skud er forbi
  await page.locator('[data-back]:visible').first().tap();
  await page.locator('[data-back]:visible').first().tap();
  await H.setOpt(page, 'lh', 0);
  await startLop(page, 'gaard');
  st = await lopState(page); t = st.bowls.find(b => b.id === st.id);
  await sling(page, st, t, { x: 0, y: t.w * .6 });
  await H.sleep(1800);
  await waitHome(page, st);
  expect(await H.stars(page)).toBe(0);
  expect(errors).toEqual([]);
});

test('Loppespil: også med hjælp kan man skyde forbi – et skud godt ved siden af alle skåle tæller ikke', async ({ page }) => {
  const errors = await H.open(page);
  await startLop(page, 'gaard');
  for (const k of [0, 1]) {
    const st = await lopState(page), t = st.bowls.find(b => b.id === st.id);
    // langt ud til siden af skålen, i højde med den
    const side = t.x > st.field.x + st.field.w / 2 ? 1 : -1;   // udad, væk fra de andre skåle
    await sling(page, st, { x: t.x + side * t.w * 1.3, y: t.y + t.w * .9 });
    await H.sleep(1500);
    await waitHome(page, st);
  }
  expect(await H.stars(page)).toBe(0);
  expect(errors).toEqual([]);
});

test('Loppespil: 2, 3 og 4 skåle efterhånden, og forældremenuen kan vælge antal', async ({ page }) => {
  await H.open(page);
  await H.setOpt(page, 'lb', 4);
  await startLop(page, 'musik');
  expect((await lopState(page)).bowls.length).toBe(4);
  await page.locator('[data-back]:visible').first().tap();
  await page.locator('[data-back]:visible').first().tap();
  await H.setOpt(page, 'lb', 3);
  await startLop(page, 'trafik');
  expect((await lopState(page)).bowls.length).toBe(3);
});

for (const [name, vp] of Object.entries(H.VIEWPORTS)) {
  test.describe(`Loppespil ${name}`, () => {
    test.use({ viewport: vp });
    test('Loppespil med 4 skåle: alt ses på skærmen, intet overlapper, og loppen er ikke oven på en skål', async ({ page }) => {
      await H.open(page);
      await H.setOpt(page, 'lb', 4);
      await page.getByRole('button', { name: 'Loppespil' }).click();
      await page.getByRole('button', { name: H.CATS.alle }).click();
      await H.sleep(400);
      const st = await lopState(page), F = st.field;
      const all = [...st.bowls, { ...st.f, flea: true }];
      for (const b of all) {
        expect(b.x - b.w / 2).toBeGreaterThanOrEqual(F.x - 1); expect(b.x + b.w / 2).toBeLessThanOrEqual(F.x + F.w + 1);
        expect(b.y - b.w / 2).toBeGreaterThanOrEqual(F.y - 1); expect(b.y + b.w / 2).toBeLessThanOrEqual(F.y + F.h + 1);
      }
      for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++)
        expect(Math.hypot(all[i].x - all[j].x, all[i].y - all[j].y)).toBeGreaterThan((all[i].w + all[j].w) / 2);
      expect(Math.min(...st.bowls.map(b => b.w))).toBeGreaterThan(Math.min(vp.width, vp.height) * .2);
    });
  });
}


test('Farvelæg: baggrunden kan males, og farverne blandes som maling (gul på blå = grøn, rød på blå = lilla, rød på gul = orange) uden at male figuren', async ({ page }) => {
  const errors = await H.open(page);
  await page.evaluate(() => localStorage.removeItem('figurspil-galleri'));
  await startFar(page, 'gaard');
  const c = await H.cdp(page), regs = await farRegions(page), pb = await page.locator('#fpaper').boundingBox();
  const X = f => pb.x + pb.width * f, Y = f => pb.y + pb.height * f;
  const line = async (col, a, b, y) => { await farTapSwatch(page, col); await swipeLine(c, { x: X(a), y: Y(y) }, { x: X(b), y: Y(y) }); };
  // baggrundens farve et sted (i papirets brøkdele)
  const px = (fx, fy) => page.evaluate(([fx, fy]) => { const cv = document.querySelector('#fpaper .fbgc');
    return [...cv.getContext('2d').getImageData(Math.round(cv.width * fx), Math.round(cv.height * fy), 1, 1).data]; }, [fx, fy]);
  await line('Blå', .04, .96, .07);
  await line('Gul', .04, .45, .07);
  await line('Rød', .6, .96, .07);
  await line('Gul', .04, .96, .93);
  await line('Rød', .6, .96, .93);
  await line('Lilla', .04, .96, .5);                     // tværs over figuren
  await H.sleep(300);
  const [gron, lilla, orange, gul] = [await px(.2, .07), await px(.85, .07), await px(.85, .93), await px(.08, .93)];
  expect(gron[1]).toBeGreaterThan(gron[0] + 30); expect(gron[1]).toBeGreaterThan(gron[2] + 30);          // grøn
  expect(lilla[0]).toBeGreaterThan(lilla[1] + 15); expect(lilla[2]).toBeGreaterThan(lilla[1] + 15);       // lilla
  expect(orange[0]).toBeGreaterThan(200); expect(orange[1]).toBeGreaterThan(70); expect(orange[1]).toBeLessThan(170); expect(orange[2]).toBeLessThan(110);
  expect(gul).toEqual([255, 217, 59, 255]);                // på hvidt papir: penslens farve
  // figuren er stadig hvid
  expect(Object.values(await farFills(page)).every(f => f === '#fff')).toBe(true);
  // fortryd tager det sidste strøg; viskelæderet giver hvidt papir igen
  await page.locator('#fundo').tap(); await H.sleep(200);
  await farTapSwatch(page, 'Viskelæder'); await swipeLine(c, { x: X(.04), y: Y(.93) }, { x: X(.3), y: Y(.93) }); await H.sleep(200);
  expect((await px(.08, .93))[3]).toBe(0);
  // baggrunden alene giver ingen stjerne
  await H.sleep(600);
  expect(await H.stars(page)).toBe(0);
  // når figuren er farvet, er tegningen færdig – også selvom baggrunden ikke er helt malet
  const names = ['Rød', 'Gul', 'Grøn', 'Blå', 'Orange', 'Lilla', 'Lyserød', 'Brun'];
  for (const r of regs) { await farTapSwatch(page, names[r % 8]); await farPaintRegion(page, c, r); }
  await expect.poll(() => H.stars(page), { timeout: 15000 }).toBe(1);
  // baggrunden kommer med i galleriet
  await line('Grøn', .04, .5, .3);
  await H.sleep(300);
  const gal = await page.evaluate(() => JSON.parse(localStorage.getItem('figurspil-galleri')));
  expect(gal.length).toBe(1);
  expect(gal[0].b.u).toMatch(/^data:image\/jpeg/);
  await page.locator('#galBtn').tap();
  await expect(page.locator('.gthumb image')).toHaveCount(1);
  expect(errors).toEqual([]);
});
// lige træk med én finger
async function swipeLine(c, a, b, steps = 12) {
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: a.x, y: a.y, id: 1 }] });
  for (let s = 1; s <= steps; s++) { const t = s / steps;
    await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, id: 1 }] }); await H.sleep(16); }
  await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await H.sleep(60);
}
