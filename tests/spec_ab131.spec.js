// tests/spec_ab131.spec.js
// Spec pass for AB#131 (REQ-9, REQ-47). Every scenario of both Requirements is already
// recorded: REQ-9 by tests/round_navigation.spec.js and tests/spec_ab111.spec.js;
// REQ-47 by tests/mexicano_rounds.spec.js. This anchor records the one REQ-47 scenario
// below, keyboard-first, on EVERY project including macOS WebKit (no platform skip).
// Route: macOS WebKit's Tab skips buttons, so no Tab is used. Each control is given
// focus with .focus() (as Tab would) and then activated with a real Enter press.
const { test, expect } = require('@playwright/test');

class Actor {
  constructor(name, page) { this.name = name; this.page = page; }
  async attemptsTo(...tasks) { for (const task of tasks) await task(this); }
  async asksFor(question) { return question(this); }
}
const theOrganizer = (page) => new Actor('the Organizer', page);

const theConfirmation = (page) => page.getByRole('dialog', { name: /^Lock the scores of round \d+\?$/ });

const StartAMexicanoTournament = (name) => async ({ page }) => {
  await page.selectOption('#formatSelect', 'mexicano');
  await page.selectOption('#playerCountSelect', '8');
  await page.fill('#tournamentName', name);
  await page.click('#startTournamentBtn');
};
const CompleteTheRound = (lefts) => async ({ page }) => {
  for (const [index, left] of lefts.entries()) {
    const input = page.locator('.matches-container .match').nth(index).locator('.result-overlay-left input');
    await input.fill(String(left));
    await input.blur();
  }
};
// Focus a button and press Enter on it (Tab is not used; see the header).
const ActivateByKeyboard = (button) => async ({ page }) => {
  await button.focus();
  await expect(button).toBeFocused();
  await page.keyboard.press('Enter');
};
const GenerateTheNextRoundByKeyboard = async ({ page }) => {
  await page.locator('#generateNextRoundBtn').focus();
  await page.keyboard.press('Enter');
  await expect(theConfirmation(page)).toBeVisible();
  // A press on Confirm is not taken right as the scores appear: wait the app's guard out.
  await page.waitForFunction(
    () => performance.now() - generateConfirmationShownAt >= CONFIRM_ACTIVATION_GUARD_MS, null, { polling: 50 });
  await theOrganizer(page).attemptsTo(
    ActivateByKeyboard(theConfirmation(page).getByRole('button', { name: 'Confirm and generate', exact: true })));
  await expect(theConfirmation(page)).toBeHidden();
};
const DisplayedRoundTitle = async ({ page }) =>
  (await page.locator('.round-header .left').textContent()).trim();
const TheScoresOnScreen = async ({ page }) =>
  page.locator('.matches-container .match').evaluateAll((matches) =>
    matches.map((m) => [m.querySelector('.result-overlay-left input').value,
      m.querySelector('.result-overlay-right input').value]));

test.describe('R-MEXICANO-ROUNDS: spec pass AB#131', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
  });

  // @verifies REQ-47
  test('R-MEXICANO-ROUNDS: Generating the next round locks the current one - by keyboard', async ({ page }) => {
    const organizer = theOrganizer(page);

    // Given a completed Mexicano round,
    await organizer.attemptsTo(StartAMexicanoTournament('Spec AB131 Lock'), CompleteTheRound([18, 7]));
    await expect(page.locator('#generateNextRoundBtn')).toHaveAttribute('aria-disabled', 'false');

    // When the Organizer generates the next round (by keyboard),
    await organizer.attemptsTo(GenerateTheNextRoundByKeyboard);
    expect(await organizer.asksFor(DisplayedRoundTitle)).toBe('Round 2');

    // Then the completed round's scores shall no longer be editable,
    await organizer.attemptsTo(ActivateByKeyboard(page.getByRole('button', { name: 'PREVIOUS ROUND', exact: true })));
    await expect(page.locator('.round-header .left')).toHaveText('Round 1');
    const inputs = page.locator('.result-overlay-container input');
    const count = await inputs.count();
    expect(count).toBeGreaterThan(0);
    for (let i = 0; i < count; i++) await expect(inputs.nth(i)).toBeDisabled();
    await expect(page.locator('#generateNextRoundBtn')).toHaveCount(0);
    // and earlier rounds shall remain viewable, scores and all.
    expect(await organizer.asksFor(TheScoresOnScreen)).toEqual([['18', '6'], ['7', '17']]);
  });
});
