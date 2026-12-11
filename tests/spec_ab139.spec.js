// tests/spec_ab139.spec.js
// Spec pass for AB#139 (R-SCORE-ENTRY #10). Every scenario is already anchored;
// attribution, not duplication:
//   "One entry completes the match score"
//     -> tests/score_auto_calculation.spec.js
//        'R-SCORE-ENTRY: with a points total of ${total}, entering ${entered} makes the opposing score ${complement}'
//   "An entry that can still grow does not complete the score"
//     -> tests/spec_ab110.spec.js
//        'R-SCORE-ENTRY: an entry that can still grow does not complete the score (total ${total}, typed ${typed}, then the Organizer ${finishes})'
//   "An entry that cannot grow completes at once"
//     -> tests/spec_ab110.spec.js
//        'R-SCORE-ENTRY: an entry that cannot grow completes at once (total ${total}, typed ${typed})'
//   "Scores can be recorded on a phone"
//     -> tests/spec_ab140.spec.js 'R-SCORE-ENTRY: Scores can be recorded on a phone'
//        tests/phone-layout.spec.js 'R-SCORE-ENTRY: on a ${width}px-wide screen, every court's score entry of ${view.title} is on screen without sideways scrolling, and a score recorded there is credited'
//        tests/spec_ab107.spec.js 'R-SCORE-ENTRY: Scores can be recorded on a phone - held sideways'
// The one test below restates the phone scenario at this item's context, the court
// layout of a round at 390 CSS pixels: contract facts only.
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
  await expect(page.locator('.round-header .left')).toHaveText('Round 1');
};

const CourtLayoutBoxes = async ({ page }) => page.evaluate(() => {
  const box = (el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, w: r.width }; };
  const visible = (el) => el.getClientRects().length > 0;
  return {
    width: document.documentElement.clientWidth,
    courts: [...document.querySelectorAll('.matches-container .court')].filter(visible).map(box),
    inputs: [...document.querySelectorAll('.matches-container .result-overlay-container input')]
      .filter(visible).map(box),
  };
});
const PageScrollsSideways = async ({ page }) => page.evaluate(
  () => document.documentElement.scrollWidth > document.documentElement.clientWidth);

test.describe('R-SCORE-ENTRY: spec pass AB#139', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  // @verifies REQ-10
  test('R-SCORE-ENTRY: Scores can be recorded on a phone - on the court layout of the round', async ({ page }) => {
    const organizer = theOrganizer(page);
    // Given a tournament in progress on a screen 390 CSS pixels wide
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await organizer.attemptsTo(StartTheTournament('Court Layout Cup'));

    // When the Organizer reviews the current round
    await expect(page.locator('.matches-container .court').first()).toBeVisible();

    // Then every court's score entry shall lie within the screen width
    const { width, courts, inputs } = await organizer.asksFor(CourtLayoutBoxes);
    expect(courts.length).toBeGreaterThan(0);
    expect(inputs.length).toBe(2 * courts.length);
    for (const box of [...courts, ...inputs]) {
      expect(box.w).toBeGreaterThan(0);
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(width);
    }
    // And the page shall not scroll sideways
    expect(await organizer.asksFor(PageScrollsSideways)).toBe(false);
  });
});
