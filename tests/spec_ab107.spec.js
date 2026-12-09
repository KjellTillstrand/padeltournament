// tests/spec_ab107.spec.js
// Spec pass for AB#107 (REQ-10). The literal 390px scenario is recorded by
// tests/spec_ab140.spec.js ("R-SCORE-ENTRY: Scores can be recorded on a phone"; widths in
// tests/phone-layout.spec.js). This anchors the same scenario's fit on a phone held sideways.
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

const ScoreEntryBoxes = async ({ page }) => page.evaluate(() => ({
  width: document.documentElement.clientWidth,
  boxes: [...document.querySelectorAll('.matches-container .result-overlay-container input')]
    .filter((el) => el.getClientRects().length > 0)
    .map((el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, w: r.width }; }),
}));
const PageScrollsSideways = async ({ page }) => page.evaluate(
  () => document.documentElement.scrollWidth > document.documentElement.clientWidth);

test.describe('R-SCORE-ENTRY: spec pass AB#107', () => {
  test.use({ viewport: { width: 844, height: 390 } });

  // @verifies REQ-10
  test('R-SCORE-ENTRY: Scores can be recorded on a phone - held sideways', async ({ page }) => {
    const organizer = theOrganizer(page);
    // Given a tournament in progress on a screen 844 CSS pixels wide and 390 high
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await organizer.attemptsTo(StartTheTournament('Landscape Spec Cup'));

    // When the Organizer reviews the current round
    await expect(page.locator('.matches-container .court').first()).toBeVisible();

    // Then every court's score entry shall lie within the screen width
    const { width, boxes } = await organizer.asksFor(ScoreEntryBoxes);
    expect(boxes.length).toBeGreaterThan(0);
    for (const box of boxes) {
      expect(box.w).toBeGreaterThan(0);
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(width);
    }
    // And the page shall not scroll sideways
    expect(await organizer.asksFor(PageScrollsSideways)).toBe(false);
  });
});
