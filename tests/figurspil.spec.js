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

test('fejl F8: tryk på en skæv brik, der ligger på sit hul, lægger den på plads', async ({ page }) => {
  await H.open(page);
  await H.setOpt(page, 'rot', '1');
  await startPuz(page, 'gaard');
  const c = await H.cdp(page);
  // første plade er lige – løs den
  for (const p of await H.pieces(page)) {
    const q = (await H.pieces(page)).find(x => x.i === p.i);
    await H.touchDrag(c, q.c, q.hole);
    await H.sleep(3500);
  }
  await expect.poll(async () => (await H.pieces(page)).some(p => !p.done), { timeout: 15_000 }).toBe(true);
  // anden plade er skæv: læg en brik skævt på sit hul (afvises) og tryk så på den
  const p = (await H.pieces(page))[0];
  expect(p.a).not.toBe(0);
  await H.touchDrag(c, p.c, p.hole);
  await H.sleep(700);
  const q = (await H.pieces(page)).find(x => x.i === p.i);
  expect(q.done).toBe(false);
  await H.touchTap(c, q.c);
  await expect.poll(async () => (await H.pieces(page)).find(x => x.i === p.i).done, { timeout: 3000 }).toBe(true);
});
