// tests/spec_ab143.spec.js
// Spec pass for AB#143 (REQ-47, R-MEXICANO-ROUNDS). The scenario is already anchored; this
// file attributes, it does not duplicate:
//   "Generating asks the Organizer to confirm the scores it locks"
//     -> tests/spec_ab113.spec.js
//          'R-MEXICANO-ROUNDS: Generating asks the Organizer to confirm the scores it locks'
//        tests/mexicano_rounds.spec.js
//          'R-MEXICANO-ROUNDS: Confirming locks exactly the scores shown and pairs the next round from them'
//          'R-MEXICANO-ROUNDS: Going back from the confirmation, by button or Escape, generates nothing and returns to Generate'
//          'R-MEXICANO-ROUNDS: The confirmation shows every match of the round, both teams and both scores'
// The one lean anchor below binds the same contract at this item's geometry: a 390x844
// phone with many courts (12 players, 3 courts), where the confirmation has to scroll.
// Contract-level only: the button row, labels and focus return are not asserted here.
const { test, expect } = require('@playwright/test');
const { STATE_KEY } = require('./storage-keys');
const { theConfirmation, askForTheNextRound, confirmTheScores } = require('./generate-confirmation');

class Actor {
  constructor(name, page) { this.name = name; this.page = page; }
  async attemptsTo(...tasks) { for (const task of tasks) await task(this); }
  async asksFor(question) { return question(this); }
}
const theOrganizer = (page) => new Actor('the Organizer', page);

const StartAMexicanoTournament = (name) => async ({ page }) => {
  await page.selectOption('#formatSelect', 'mexicano');
  await page.selectOption('#playerCountSelect', '12');
  await page.fill('#tournamentName', name);
  await page.click('#startTournamentBtn');
};
const CompleteTheRound = (left) => async ({ page }) => {
  const matches = page.locator('.matches-container .match');
  const count = await matches.count();
  for (let index = 0; index < count; index++) {
    const input = matches.nth(index).locator('.result-overlay-left input');
    await input.fill(String(left));
    await input.blur();
  }
};
const AskForTheNextRound = async ({ page }) => askForTheNextRound(page);
const ConfirmTheScores = async ({ page }) => confirmTheScores(page);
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

test.describe('R-MEXICANO-ROUNDS: spec pass AB#143', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
  });

  // @verifies REQ-47
  test('R-MEXICANO-ROUNDS: Generating asks the Organizer to confirm the scores it locks - on a phone with many courts', async ({ page }) => {
    const organizer = theOrganizer(page);

    // Given a completed Mexicano round of three courts on a phone,
    await organizer.attemptsTo(StartAMexicanoTournament('Spec AB143 Phone Confirm'), CompleteTheRound(18));
    await expect(page.locator('#generateNextRoundBtn')).toHaveAttribute('aria-disabled', 'false');

    // When the Organizer asks for the next round,
    await organizer.attemptsTo(AskForTheNextRound);

    // Then the scores that will be locked are shown,
    expect(await organizer.asksFor(TheScoresToBeLocked)).toEqual([['18', '6'], ['18', '6'], ['18', '6']]);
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
