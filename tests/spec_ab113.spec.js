// tests/spec_ab113.spec.js
// Spec pass for AB#113 (REQ-47, R-MEXICANO-ROUNDS). Every scenario of the Requirement is
// already pinned by tests/mexicano_rounds.spec.js (none carries an @verifies tag there):
//   "The next round is offered only when the current one is complete"
//     -> 'R-MEXICANO-ROUNDS: The next round is offered only when the current one is complete'
//   "Generating the next round locks the current one"
//     -> 'R-MEXICANO-ROUNDS: Generating the next round locks the current one'
//        (and tests/spec_ab131.spec.js 'R-MEXICANO-ROUNDS: Generating the next round locks the current one - by keyboard')
//   "An Americano tournament is unaffected"
//     -> 'R-MEXICANO-ROUNDS: An Americano tournament is unaffected'
//   "Generating asks the Organizer to confirm the scores it locks"
//     -> 'R-MEXICANO-ROUNDS: Confirming locks exactly the scores shown and pairs the next round from them',
//        'R-MEXICANO-ROUNDS: Going back from the confirmation, by button or Escape, generates nothing and returns to Generate',
//        'R-MEXICANO-ROUNDS: The confirmation shows every match of the round, both teams and both scores'
// The one lean anchor below records the named scenario compactly, with the REQ-47 tag the
// existing tests lack. Contract-level only: the guard internals are not asserted.
const { test, expect } = require('@playwright/test');
const { STATE_KEY } = require('./storage-keys');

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
const AskForTheNextRound = async ({ page }) => {
  await page.click('#generateNextRoundBtn');
  await expect(theConfirmation(page)).toBeVisible();
};
// A click on Confirm is not taken right as the scores appear: wait the app's guard out.
const ConfirmTheScores = async ({ page }) => {
  await page.waitForFunction(
    () => performance.now() - generateConfirmationShownAt >= CONFIRM_ACTIVATION_GUARD_MS, null, { polling: 50 });
  await theConfirmation(page).getByRole('button', { name: 'Confirm and generate', exact: true }).click();
  await expect(theConfirmation(page)).toBeHidden();
};
const KeepTheScores = async ({ page }) => {
  await theConfirmation(page).getByRole('button', { name: 'Back to scores', exact: true }).click();
  await expect(theConfirmation(page)).toBeHidden();
};

// Questions
const TheScoresToBeLocked = async ({ page }) =>
  theConfirmation(page).locator('li').evaluateAll((items) => items.map((item) =>
    [item.querySelector('.confirm-score-left').textContent, item.querySelector('.confirm-score-right').textContent]));
const TheStoredRoundCount = async ({ page }) =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key)).schedule.rounds.length, STATE_KEY);
const ScoreInputsAreEditable = async ({ page }) =>
  page.locator('.result-overlay-container input').evaluateAll((inputs) =>
    inputs.length > 0 && inputs.every((el) => !el.disabled));

test.describe('R-MEXICANO-ROUNDS: spec pass AB#113', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
  });

  // @verifies REQ-47
  test('R-MEXICANO-ROUNDS: Generating asks the Organizer to confirm the scores it locks', async ({ page }) => {
    const organizer = theOrganizer(page);

    // Given a completed Mexicano round,
    await organizer.attemptsTo(StartAMexicanoTournament('Spec AB113 Confirm'), CompleteTheRound([18, 7]));
    await expect(page.locator('#generateNextRoundBtn')).toHaveAttribute('aria-disabled', 'false');

    // When the Organizer asks for the next round,
    await organizer.attemptsTo(AskForTheNextRound);

    // Then the scores that will be locked are shown,
    expect(await organizer.asksFor(TheScoresToBeLocked)).toEqual([['18', '6'], ['7', '17']]);
    // and no round is generated until the Organizer confirms:
    await expect(page.locator('.round-header .left')).toHaveText('Round 1');
    expect(await organizer.asksFor(TheStoredRoundCount)).toBe(1);

    // keeping the scores generates nothing and leaves them editable,
    await organizer.attemptsTo(KeepTheScores);
    await expect(page.locator('.round-header .left')).toHaveText('Round 1');
    expect(await organizer.asksFor(TheStoredRoundCount)).toBe(1);
    expect(await organizer.asksFor(ScoreInputsAreEditable)).toBe(true);

    // and confirming generates the next round.
    await organizer.attemptsTo(AskForTheNextRound, ConfirmTheScores);
    await expect(page.locator('.round-header .left')).toHaveText('Round 2');
    expect(await organizer.asksFor(TheStoredRoundCount)).toBe(2);
  });
});
