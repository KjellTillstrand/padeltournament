// tests/spec_ab120.spec.js
// Spec pass for AB#120 (REQ-46, R-MEXICANO-PAIRING). Five of the six scenarios are already
// pinned; this file attributes them, it does not duplicate them:
//   "The first round is drawn at random"
//     -> tests/mexicano_pairing.spec.js
//          'R-MEXICANO-PAIRING: round 1 puts every fielded Player in exactly one match, for 8..24 Players'
//          'R-MEXICANO-PAIRING: round 1 ignores the standings'
//          'R-MEXICANO-PAIRING: round 1 differs between seeds'
//   "Later rounds pair by standings"
//     -> tests/mexicano_pairing.spec.js
//          'R-MEXICANO-PAIRING: later rounds meet each group of four in rank order, 1st and 4th against 2nd and 3rd'
//          'R-MEXICANO-PAIRING: with 8 Players the top four share court 1 and the rest court 2'
//   "Sit-outs rotate to the least rested"
//     -> tests/mexicano_pairing.spec.js
//          'R-MEXICANO-PAIRING: with 10 Players the two resting are those with the fewest rests so far'
//   "Pairing is reproducible"
//     -> tests/mexicano_pairing.spec.js
//          'R-MEXICANO-PAIRING: the same standings and seed give an identical round, twice'
//   "Fewest rests decide who rests, before rank"
//     -> tests/mexicano_pairing.spec.js
//          'R-MEXICANO-PAIRING: with 10 Players the two with the fewest rests both rest, even the 1st-ranked, and the other eight are grouped by rank'
//   "Among equally rested Players the lowest-ranked rests first" (Scheduler level)
//     -> tests/mexicano_pairing.spec.js
//          'R-MEXICANO-PAIRING: among equally rested Players the lowest-ranked rests first'
//        (and, in the browser, computed with expectedNextRound) tests/mexicano_rounds.spec.js
//          'R-MEXICANO-ROUNDS, R-FORMAT-SELECT: A 10-player Mexicano is started and played round by round, across a reload and a save/load'
// The one lean anchor below binds that last scenario end to end in the browser, for a Mexicano
// where more equally rested Players exist than rest slots. Contract-level only: the scores
// make the two lowest-scored Players a clean pair at the boundary, so no tie inside a shared
// placement is exercised here (the order of equally rested Players tied on points is not
// asserted).
const { test, expect } = require('@playwright/test');
const { generateTheNextRound } = require('./generate-confirmation');

class Actor {
  constructor(name, page) { this.name = name; this.page = page; }
  async attemptsTo(...tasks) { for (const task of tasks) await task(this); }
  async asksFor(question) { return question(this); }
}
const theOrganizer = (page) => new Actor('the Organizer', page);

// Tasks
const StartAMexicanoTournament = (playerCount, name) => async ({ page }) => {
  await page.selectOption('#formatSelect', 'mexicano');
  await page.selectOption('#playerCountSelect', String(playerCount));
  await page.fill('#tournamentName', name);
  await page.click('#startTournamentBtn');
  await expect(page.locator('.round-header .left')).toHaveText('Round 1');
};
const CompleteTheRound = (lefts) => async ({ page }) => {
  for (const [index, left] of lefts.entries()) {
    const input = page.locator('.matches-container .match').nth(index).locator('.result-overlay-left input');
    await input.fill(String(left));
    await input.blur();
  }
};
const GenerateTheNextRound = async ({ page }) => generateTheNextRound(page);

// Questions
const TheRestingPlayers = async ({ page }) =>
  page.locator('.resting-players .resting-player').allTextContents();
const TheMatchesOnScreen = async ({ page }) =>
  page.locator('.matches-container .match').evaluateAll((matches) =>
    matches.map((m) => [m.dataset.teamLeft.split(','), m.dataset.teamRight.split(',')]));

test.describe('R-MEXICANO-PAIRING: spec pass AB#120', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
  });

  // @verifies REQ-46
  test('R-MEXICANO-PAIRING: among equally rested Players the lowest-ranked rests first, in a played Mexicano', async ({ page }) => {
    const organizer = theOrganizer(page);
    await organizer.attemptsTo(StartAMexicanoTournament(10, 'Rest order'));
    const roundOneResting = await organizer.asksFor(TheRestingPlayers);
    expect(roundOneResting).toHaveLength(2);
    const roundOne = await organizer.asksFor(TheMatchesOnScreen);

    // Court 1: left wins 20-4. Court 2: left wins 15-9. Of the eight who played, none has
    // rested; the two on 4 points are the lowest-ranked of them.
    await organizer.attemptsTo(CompleteTheRound([20, 15]));
    await organizer.attemptsTo(GenerateTheNextRound);
    await expect(page.locator('.round-header .left')).toHaveText('Round 2');

    const roundTwoResting = await organizer.asksFor(TheRestingPlayers);
    expect(roundTwoResting).toHaveLength(2);
    // The lowest-ranked of the equally rested rest...
    expect([...roundTwoResting].sort()).toEqual([...roundOne[0][1]].sort());
    // ...and round 1's resting Players, having rested already, play.
    for (const player of roundOneResting) expect(roundTwoResting).not.toContain(player);
  });
});
