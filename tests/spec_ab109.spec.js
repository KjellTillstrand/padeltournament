// tests/spec_ab109.spec.js
// Spec-pass record (AB#109) of R-TOURNAMENT-STORE's "Starting anew offers to
// keep the current tournament", written from the Requirement's Behavior alone.
// The other R-TOURNAMENT-STORE scenarios are recorded by spec_ab104.spec.js and
// spec_ab118.spec.js; R-STATE-PERSIST's by spec_ab105.spec.js and spec_ab106.spec.js.
const { test, expect } = require('@playwright/test');
const { SAVED_TOURNAMENTS_KEY } = require('./storage-keys');

const savedNames = (page) =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]').map((t) => t.tournamentName),
    SAVED_TOURNAMENTS_KEY);

test.describe('AB#109 spec pass', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
  });

  // @verifies REQ-11
  test('R-TOURNAMENT-STORE: Starting anew offers to keep the current tournament', async ({ page }) => {
    await page.fill('#tournamentName', 'Summer Open');
    await page.click('#startTournamentBtn');
    await expect(page.locator('.round-header .left')).toHaveText('Round 1');
    expect(await savedNames(page)).not.toContain('Summer Open');

    await page.click('#newTournamentBtn');

    // The Organizer was offered to save the current tournament: an in-page
    // dialog (AB#109 replaced the native confirm), answered with its Save option.
    const offer = page.getByRole('dialog', { name: /new tournament/i });
    await expect(offer).toBeVisible();
    const save = offer.getByRole('button', { name: /save/i });
    await expect(save).toBeVisible();
    await save.click();
    await expect(offer).toBeHidden();

    // Choosing to keep it preserved the tournament in the saved list...
    await expect.poll(() => savedNames(page)).toContain('Summer Open');
    // ...(it was not saved before the offer, asserted above) and the new tournament replaced it.
    await expect(page.locator('#tournamentName')).toHaveValue('');
    await expect(page.locator('#startTournamentBtn')).toBeEnabled();
  });
});
