// Nytårs-Jeopardy 2026: ét spil på én enhed, 3 hold, værtsrollen går på skift.
const { test, expect } = require('@playwright/test');
test.use({ viewport: { width: 390, height: 844 } });

test('Nytårs-Jeopardy: hold, felt, rigtigt/forkert, stjæl, fortryd og spillet huskes', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', d => d.accept());
  await page.goto('/nytaar/');
  await page.locator('[data-n="0"]').fill('Raketterne');
  await page.locator('[data-len="lang"]').click();
  await page.locator('#go').click();
  // spørgsmålenes tavle: 4 kategorier × 4 felter
  await expect(page.locator('.tile')).toHaveCount(16);
  await expect(page.locator('.sc').nth(0)).toContainText('Raketterne');
  const score = async i => +(await page.locator('.sc .p').nth(i).textContent()).replace(/\./g, '');
  // første felt (ingen Dobbelt op i runde 1): svaret er skjult, til værten trykker
  await page.locator('[data-k="0-0"]').click();
  await expect(page.locator('.qtext')).not.toBeEmpty();
  await expect(page.locator('.ans')).toHaveCount(0);
  await page.locator('#show').click();
  await expect(page.locator('.ans .a')).not.toBeEmpty();
  // forkert: det sidste hold kan stjæle
  const roleOf = async r => (await page.locator('.sc').evaluateAll((e, r) => e.findIndex(x => x.classList.contains(r)), r));
  const a = await roleOf('a'), s = await roleOf('s');
  await page.locator('#no').click();
  await expect(page.locator('.banner.o')).toContainText('Nu må');
  await page.locator('#yes').click();
  expect(await score(s)).toBe(100);
  expect(await score(a)).toBe(0);
  // fortryd giver pointene tilbage
  await page.locator('#undo').click();
  expect(await score(s)).toBe(0);
  await page.locator('#yes').click();
  await page.locator('#go').click();
  // næste spørgsmål: rollerne er rykket, og den, der svarer rigtigt, får pointene
  const a2 = await roleOf('a');
  expect(a2).not.toBe(a);
  const før = await score(a2);
  await page.locator('[data-k="1-0"]').click();
  await page.locator('#yes').click();
  expect(await score(a2)).toBe(før + 100);
  await page.locator('#go').click();
  // spillet huskes efter genindlæsning
  await page.reload();
  expect(await score(a2)).toBe(før + 100);
  await expect(page.locator('.tile.used')).toHaveCount(2);
  expect(errors).toEqual([]);
});

test('Nytårs-Jeopardy: prøvespillet har samme kategorier med andre spørgsmål og gemmes for sig', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  // aftenens spil spørger, før det starter
  const asked = [];
  page.on('dialog', d => { asked.push(d.message()); d.accept(); });
  await page.goto('/nytaar/');
  await page.locator('#go').click();
  const cats = await page.locator('.ch').allTextContents();
  await page.locator('[data-k="0-0"]').click();
  const q = await page.locator('.qtext').textContent();
  expect(asked.join()).toContain('AFTENENS RIGTIGE');
  await page.goto('/nytaar/?prove');
  await expect(page.locator('.banner.o')).toContainText('PRØVESPIL');
  await page.locator('#go').click();
  expect(await page.locator('.ch').allTextContents()).toEqual(cats);
  expect(asked.length).toBe(1);
  await expect(page.locator('#info')).toContainText('PRØVESPIL 2025');
  await page.locator('[data-k="0-0"]').click();
  expect(await page.locator('.qtext').textContent()).not.toBe(q);
  // aftenens spil er ikke rørt: det står stadig på samme spørgsmål
  await page.goto('/nytaar/');
  expect(await page.locator('.qtext').textContent()).toBe(q);
  expect(errors).toEqual([]);
});

// Tavle + én telefon pr. hold. ?bc forbinder siderne i samme browser (BroadcastChannel) i stedet for over nettet.
test('Nytårs-Jeopardy med telefoner: hele spillet fra tavle og 3 telefoner, svaret kun hos værten', async ({ context }) => {
  test.setTimeout(240_000);
  const errors = [];
  const open = async (url, w, h) => {
    const p = await context.newPage();
    await p.setViewportSize({ width: w, height: h });
    p.on('pageerror', e => errors.push(e.message));
    p.on('dialog', d => d.accept());
    await p.goto(url);
    return p;
  };
  let tv = await open('/nytaar/?bc', 1024, 768);
  await tv.locator('#net').check();
  const code = (await tv.locator('.code').textContent()).trim();
  expect(code).toMatch(/^[A-Z]{4}$/);
  const phones = [];
  for (let i = 0; i < 3; i++) {
    const p = await open(`/nytaar/?hold=${code}&bc`, 390, 844);
    await p.locator(`[data-t="${i}"]`).click();
    phones.push(p);
  }
  await expect(tv.locator('.on')).toHaveCount(3);
  await tv.locator('[data-len="lang"]').click();
  await tv.locator('#go').click();
  const role = async p => {
    const c = (await p.locator('.sc.me').getAttribute('class')) || '';
    return /\bh\b/.test(c) ? 'h' : /\ba\b/.test(c) ? 'a' : 's';
  };
  let questions = 0, reloaded = false;
  for (let step = 0; step < 400; step++) {
    await tv.waitForTimeout(120);
    const ph = await tv.evaluate(() => document.querySelector('.dd') ? 'dd' : document.querySelector('.end') ? 'end'
      : document.querySelector('.tile') ? 'board' : document.querySelector('h1')?.textContent || (document.querySelector('.qcard') ? 'q' : '?'));
    if (ph === 'end') break;
    if (ph.includes('Runde') || ph.includes('slut')) { await tv.locator('#go').click(); continue; }
    if (ph.includes('Uafgjort')) { await tv.locator('button.ok[data-i]').first().click(); continue; }
    if (ph.includes('Nytårsfinalen') && (await tv.locator('#go').isEnabled().catch(() => false)) && await phones[0].locator('#sgo').count() === 0) {
      await tv.locator('#go').click(); continue;
    }
    // finalen: indsats og svar på telefonerne, dom på tavlen
    if (await phones[0].locator('#sgo').count() && ph.includes('Nytårsfinalen')) {
      for (const p of phones) { if (await p.locator('#sgo').count()) { await p.locator('[data-d="500"]').click(); await p.locator('#sgo').click(); } }
      continue;
    }
    if (await phones[0].locator('#fans').count()) {
      for (const [i, p] of phones.entries()) { await p.locator('#fans').fill('Svar ' + i); await p.locator('#cfa').click(); }
      await expect(tv.locator('.fact', { hasText: 'har svaret' })).toHaveCount(3);
      await tv.locator('#go').click();
      await expect(tv.locator('.a', { hasText: 'Svar 2' })).toBeVisible();
      for (let i = 0; i < 3; i++) await tv.locator(`[data-i="${i}"][data-v="${i % 2}"]`).click();
      await tv.locator('#go').click(); continue;
    }
    const R = {};
    for (const p of phones) R[await role(p)] = p;
    if (!R.a || !R.h || !R.s) continue;
    if (ph === 'board') {
      const t = R.a.locator('.tile:not(.used)');
      if (await t.count()) { await t.first().click(); await expect(tv.locator('.tile')).toHaveCount(0); }
      continue;
    }
    if (ph === 'dd') { await R.a.locator('#sgo').click(); continue; }
    if (await R.h.locator('#cnext').count()) {
      if (!reloaded && questions === 6) {
        // tavlen genindlæses midt i spillet: telefonerne finder den igen
        reloaded = true;
        await tv.reload();
        await expect(tv.locator('.sc .n', { hasText: '📱' })).toHaveCount(3, { timeout: 20_000 });
      }
      await R.h.locator('#cnext').click(); questions++; continue;
    }
    if (await R.h.locator('[data-j], [data-c]').count()) {
      // svaret står kun hos værten
      expect(await R.h.locator('.ans').count()).toBe(1);
      expect(await R.a.locator('.ans').count()).toBe(0);
      expect(await R.s.locator('.ans').count()).toBe(0);
      expect(await tv.locator('.ans:visible').count()).toBe(0);
      await R.h.locator(questions % 3 ? '[data-j="1"], [data-c="a"]' : '[data-j="0"], [data-c="b"]').first().click();
      continue;
    }
  }
  await expect(tv.locator('.end')).toBeVisible();
  for (const p of phones) await expect(p.locator('.end')).toBeVisible();
  expect(questions).toBe(80);
  expect(errors).toEqual([]);
});

test('Nytårs-Jeopardy med telefoner: en ny telefon kan overtage et hold', async ({ context }) => {
  const errors = [];
  const open = async url => { const p = await context.newPage(); p.on('pageerror', e => errors.push(e.message)); await p.goto(url); return p; };
  const tv = await open('/nytaar/?bc');
  await tv.locator('#net').check();
  const code = (await tv.locator('.code').textContent()).trim();
  const old = await open(`/nytaar/?hold=${code}&bc`);
  await old.locator('[data-t="0"]').click();
  await expect(old.locator('.sc.me')).toHaveCount(1);
  // en ny telefon vælger samme hold: den overtager, og den gamle får besked
  const neu = await open(`/nytaar/?hold=${code}&bc`);
  await expect(neu.locator('[data-t="0"]')).toContainText('overtage');
  await neu.locator('[data-t="0"]').click();
  await expect(neu.locator('.sc.me')).toHaveCount(1);
  await expect(old.locator('.banner.o')).toContainText('overtaget');
  await expect(old.locator('[data-t="0"]')).toBeVisible();
  await expect(tv.locator('.on')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('Nytårs-Jeopardy: genstart fra tavlen advarer og beholder holdnavne', async ({ page }) => {
  const asked = [];
  page.on('dialog', d => { asked.push(d.message()); d.accept(); });
  await page.goto('/nytaar/?prove');
  await page.locator('[data-n="1"]').fill('Raketterne');
  await page.locator('#go').click();
  await page.locator('[data-k="0-0"]').click();
  await page.locator('#yes').click();
  await page.locator('#go').click();
  await expect(page.locator('.tile.used')).toHaveCount(1);
  await page.locator('#rst').click();
  expect(asked.pop()).toContain('GENSTART PRØVESPILLET');
  await expect(page.locator('[data-n="1"]')).toHaveValue('Raketterne');
  await page.locator('#go').click();
  await expect(page.locator('.tile.used')).toHaveCount(0);
  expect(await page.locator('.sc .p').allTextContents()).toEqual(['0', '0', '0']);
});

test('Nytårs-Jeopardy: grafikken viser kun svarbillede efter afsløring', async ({ page }) => {
  const errors = [], bad = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('response', r => { if (r.status() >= 400) bad.push(r.url()); });
  await page.goto('/nytaar/?prove');
  await page.locator('#go').click();
  await expect(page.locator('.ch[data-gala-cat]')).toHaveCount(4);
  await page.locator('[data-k="0-0"]').click();
  await page.locator('#show').click();
  await expect(page.locator('.gala-reveal-art')).toHaveCount(0);
  await page.locator('#yes').click();
  await expect(page.locator('.gala-reveal-art img')).toHaveCount(1);
  // ?klassisk: ingen grafik
  await page.goto('/nytaar/?prove&klassisk');
  await expect(page.locator('.gala-reveal-art')).toHaveCount(0);
  await expect(page.locator('.ch[data-gala-cat]')).toHaveCount(0);
  expect(errors).toEqual([]);
  expect(bad).toEqual([]);
});

test('Nytårs-Jeopardy: omspillets vinder får guldmedaljen, og svarbilledet ligger under Næste', async ({ page }) => {
  await page.goto('/nytaar/?prove');
  await page.evaluate(() => localStorage.setItem('nytaar-prove', JSON.stringify({ v: 1, ph: 'tie', teams: [
    { name: 'A', players: '', score: 5000, hints: 0 }, { name: 'B', players: '', score: 5000, hints: 0 }, { name: 'C', players: '', score: 100, hints: 0 }],
    r: 5, used: {}, swap: {}, dd: {}, k: 80, off: 0, cur: null, fin: null, tb: 0, win: null, hist: [] })));
  await page.reload();
  await page.locator('button.ok[data-i="1"]').click();
  await expect(page.locator('.end')).toContainText('B vinder');
  await expect(page.locator('.list .fact').first()).toContainText('🥇 B');
  // midnat er et fast tidspunkt
  expect(await page.evaluate(() => MIDNAT.getFullYear() + '-' + MIDNAT.getMonth() + '-' + MIDNAT.getDate())).toBe('2027-0-1');
  // svarbilledet kommer efter Næste-knappen
  await page.evaluate(() => localStorage.removeItem('nytaar-prove'));
  await page.reload();
  await page.locator('#go').click();
  await page.locator('[data-k="0-0"]').click();
  await page.locator('#yes').click();
  await expect(page.locator('#go + .gala-reveal-art img')).toHaveCount(1);
});

test('Nytårs-Jeopardy: spillængde kort/mellem/lang – kort er standard og valget huskes', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', d => d.accept());
  await page.goto('/nytaar/?prove');
  await expect(page.locator('[data-len].gold')).toHaveAttribute('data-len', 'kort');
  for (const [len, n, vals] of [['kort', 8, '100/200'], ['mellem', 12, '100/200/300'], ['lang', 16, '100/200/300/400']]) {
    await page.locator(`[data-len="${len}"]`).click();
    await page.reload();
    await expect(page.locator('[data-len].gold')).toHaveAttribute('data-len', len);
    // runde 5 har stadig højere point end runde 1
    expect(await page.evaluate(() => QUIZ.rounds[0].cats[0].qs.map(q => q.v).join('/'))).toBe(vals);
    expect(await page.evaluate(() => QUIZ.rounds[4].cats[0].qs[0].v)).toBe(500);
    await page.locator('#go').click();
    await expect(page.locator('.tile')).toHaveCount(n);
    await page.reload();
    await expect(page.locator('.tile')).toHaveCount(n);
    await page.evaluate(() => { localStorage.removeItem('nytaar-prove'); });
    await page.reload();
  }
  // facit-siden kan vælge samme længde
  await page.goto('/nytaar/?facit&prove');
  await expect(page.locator('.tile')).toHaveCount(8);
  await page.locator('[data-len="mellem"]').click();
  await expect(page.locator('.tile')).toHaveCount(12);
  expect(errors).toEqual([]);
});
