// tests/spec_ab111.spec.js
// Spec pass for AB#111 (REQ-9). The other three REQ-9 scenarios are already recorded
// by tests/round_navigation.spec.js; this records the one the item extends.
const { test, expect } = require('@playwright/test');

class Actor {
  constructor(name, page) { this.name = name; this.page = page; }
  async attemptsTo(...tasks) { for (const task of tasks) await task(this); }
  async asksFor(question) { return question(this); }
}
const theOrganizer = (page) => new Actor('the Organizer', page);

const StartTheTournament = (name) => async ({ page }) => {
  await page.fill('#tournamentName', name);
  await page.click('#startTournamentBtn');
};
const GoToTheNextRound = async ({ page }) => {
  await page.getByRole('button', { name: 'NEXT ROUND' }).click();
};
// Puts keyboard focus on the control (as Tab would; macOS WebKit's Tab skips buttons).
const FocusTheNextRoundControl = async ({ page }) => {
  await page.getByRole('button', { name: 'NEXT ROUND', exact: true }).focus();
};
const PressesEnter = async ({ page }) => { await page.keyboard.press('Enter'); };

const DisplayedRoundTitle = async ({ page }) =>
  (await page.locator('.round-header .left').textContent()).trim();

test.describe('R-ROUND-NAV: spec pass AB#111', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
  });

  // @verifies REQ-9
  test('R-ROUND-NAV: Keyboard navigation keeps the Organizer\'s place - control used, or the round title when it is gone', async ({ page }) => {
    const organizer = theOrganizer(page);
    const next = page.getByRole('button', { name: 'NEXT ROUND', exact: true });

    // Given a tournament in progress at round 2.
    await organizer.attemptsTo(StartTheTournament('Spec AB111 Keys'), GoToTheNextRound);
    expect(await organizer.asksFor(DisplayedRoundTitle)).toBe('Round 2');

    // When the Organizer goes to the next round using the keyboard,
    await organizer.attemptsTo(FocusTheNextRoundControl, PressesEnter);

    // Then keyboard focus shall be on the control used (round 3's).
    await expect(page.locator('.round-header .left')).toHaveText('Round 3');
    await expect(page.locator('.round[data-round="3"]').getByRole('button', { name: 'NEXT ROUND', exact: true })).toBeFocused();

    // When the Organizer keeps going by keyboard to the last round,
    let round = 3;
    while (await next.count() > 0) {
      expect(round).toBeLessThan(30);
      await expect(next).toBeFocused();
      await page.keyboard.press('Enter');
      round += 1;
      await expect(page.locator('.round-header .left')).toHaveText(`Round ${round}`);
    }
    // Then, the control being gone, focus shall be on the round title.
    await expect(page.getByRole('heading', { name: `Round ${round}`, level: 2, exact: true })).toBeFocused();
  });
});
