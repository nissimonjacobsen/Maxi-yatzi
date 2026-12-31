// Nytårs-Jeopardy 2026: ét spil på én enhed, 3 hold, værtsrollen går på skift.
const { test, expect } = require('@playwright/test');
test.use({ viewport: { width: 390, height: 844 } });

test('Nytårs-Jeopardy: hold, felt, rigtigt/forkert, stjæl, fortryd og spillet huskes', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', d => d.accept());
  await page.goto('/nytaar/');
  await page.locator('[data-n="0"]').fill('Raketterne');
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
  await expect(page.locator('.banner.o')).toContainText('stjæle');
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
  await page.goto('/nytaar/');
  await page.locator('#go').click();
  const cats = await page.locator('.ch').allTextContents();
  await page.locator('[data-k="0-0"]').click();
  const q = await page.locator('.qtext').textContent();
  await page.goto('/nytaar/?prove');
  await expect(page.locator('.banner.o')).toContainText('PRØVESPIL');
  await page.locator('#go').click();
  expect(await page.locator('.ch').allTextContents()).toEqual(cats);
  await page.locator('[data-k="0-0"]').click();
  expect(await page.locator('.qtext').textContent()).not.toBe(q);
  // aftenens spil er ikke rørt: det står stadig på samme spørgsmål
  await page.goto('/nytaar/');
  expect(await page.locator('.qtext').textContent()).toBe(q);
  expect(errors).toEqual([]);
});
