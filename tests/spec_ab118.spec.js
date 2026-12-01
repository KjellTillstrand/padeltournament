// tests/spec_ab118.spec.js
// Spec-pass record (AB#118) of R-START-LOCK and the R-TOURNAMENT-STORE Delete
// scenario, written from the Requirements' Behavior alone. The other three
// R-TOURNAMENT-STORE scenarios are recorded by tests/spec_ab104.spec.js.
const { test, expect } = require('@playwright/test');
const { SAVED_TOURNAMENTS_KEY } = require('./storage-keys');

const savedNames = (page) =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]').map((t) => t.tournamentName),
    SAVED_TOURNAMENTS_KEY);

test.describe('AB#118 spec pass', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
  });

  // @verifies REQ-8
  test('R-START-LOCK: Starting the tournament begins play and hides setup', async ({ page }) => {
    await page.fill('#tournamentName', 'Lock Test');
    await page.click('#startTournamentBtn');

    await expect(page.locator('.round-header .left')).toHaveText('Round 1');
    await expect(page.locator('.match').first()).toBeVisible();
    await expect(page.locator('#settingsContainer')).toBeHidden();
    await expect(page.locator('#scheduleSelect')).toBeDisabled();
    await expect(page.locator('#globalTotalPoints')).toBeDisabled();
    await expect(page.locator('#startTournamentBtn')).toBeDisabled();
  });

  // @verifies REQ-11
  test('R-TOURNAMENT-STORE: Deleting removes a saved tournament', async ({ page }) => {
    page.on('dialog', (d) => d.accept());
    await page.fill('#tournamentName', 'Spring Cup');
    await page.click('#startTournamentBtn');
    await expect(page.locator('.round-header .left')).toHaveText('Round 1');
    await page.click('#saveTournamentBtn');
    await expect.poll(() => savedNames(page)).toContain('Spring Cup');

    // The Organizer deletes "Spring Cup" (today: by the name field, via the settings panel).
    await page.click('#toggleSettingsBtn');
    await expect(page.locator('#deleteTournamentBtn')).toBeVisible();
    await page.click('#deleteTournamentBtn');

    await expect.poll(() => savedNames(page)).not.toContain('Spring Cup');
    await expect(page.locator('#savedTournamentSelect option', { hasText: 'Spring Cup' })).toHaveCount(0);
  });
});
