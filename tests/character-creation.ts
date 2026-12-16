import type { Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';

export async function ensureTestAccount(page: Page) {
  const tokenKey = 'naija-life-3d.account-session';
  const base = new URL(page.url());
  if (!['localhost', '127.0.0.1', '[::1]'].includes(base.hostname)) throw new Error('Test accounts require a local server');
  if (await page.evaluate(() => {
    const guest = JSON.parse(localStorage.getItem('naija-life-3d.offline-profile') ?? 'null');
    const accountId = typeof guest?.id === 'string' && guest.id;
    if (accountId) sessionStorage.setItem('naija-test.save-key', 'naija-life-3d.save.account.' + accountId);
    return Boolean(accountId);
  })) {
    // Guest builds (no accounts) ask a guest's age once before the title screen; the test player is an adult.
    const ageGate = page.getByRole('heading', { name: 'How old are you?' });
    await ageGate.or(page.getByRole('button', { name: /^(Play|New game|Continue)$/ })).first().waitFor({ timeout: 60_000 });
    if (await ageGate.isVisible()) {
      await page.getByLabel('Age').fill('30');
      await page.getByRole('button', { name: 'Continue', exact: true }).click();
      await ageGate.waitFor({ state: 'detached' });
    }
    return;
  }
  if (await page.evaluate(key => !!sessionStorage.getItem(key), tokenKey)) return;
  const response = await page.request.post(new URL('/api/accounts/signup', base).href, { data: {
    username: 'qa_' + randomUUID().replaceAll('-', '').slice(0, 18), password: randomUUID(), fullName: 'Test Citizen',
    age: 30, location: 'Abuja', state: 'Federal Capital Territory',
  } });
  if (!response.ok()) throw new Error('Could not create test account: ' + response.status());
  const session = await response.json();
  await page.evaluate(({ tokenKey, token, id }) => {
    sessionStorage.setItem(tokenKey, token);
    sessionStorage.setItem('naija-test.save-key', 'naija-life-3d.save.account.' + id);
  }, { tokenKey, token: session.token, id: session.account.id });
  await page.reload({ waitUntil: 'domcontentloaded' });
}

export async function startCharacterCreation(page: Page) {
  await ensureTestAccount(page);
  await page.getByRole('button', { name: /^(Play|New game)$/ }).click();
  const confirm = page.getByRole('button', { name: 'Start new game', exact: true });
  if (await confirm.isVisible()) await confirm.click();
}

export async function advanceCreator(page: Page, count = 3) {
  const next = page.getByRole('button', { name: 'Next', exact: true });
  for (let step = 0; step < count; step++) await next.click();
}
