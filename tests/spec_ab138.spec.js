// tests/spec_ab138.spec.js
// Spec pass for AB#138 (R-STATE-PERSIST #5 warning scenarios, R-SCORE-ENTRY #10 phone scenario).
// Each scenario is already anchored; attribution, not duplication:
//   R-STATE-PERSIST "A failed auto-save is announced"
//     -> tests/spec_ab105.spec.js 'R-STATE-PERSIST: A failed auto-save is announced'
//   R-STATE-PERSIST "The warning clears once progress is saved again"
//     -> tests/spec_ab105.spec.js 'R-STATE-PERSIST: The warning clears once progress is saved again'
//   R-STATE-PERSIST "A tournament starts even when storage is blocked"
//     -> tests/spec_ab105.spec.js 'R-STATE-PERSIST: A tournament starts even when storage is blocked'
//   R-SCORE-ENTRY "Scores can be recorded on a phone"
//     -> tests/spec_ab140.spec.js 'R-SCORE-ENTRY: Scores can be recorded on a phone'
//        (and tests/phone-layout.spec.js)
// The one test below binds the two Requirements at this item's geometry: the warning
// shown on a 390 CSS pixel wide screen.
const { test, expect } = require('@playwright/test');
const { STATE_KEY } = require('./storage-keys');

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
const RecordAScore = (points) => async ({ page }) => {
  await page.locator('.result-overlay-left input').first().fill(points);
};

const ScoreEntryBoxes = async ({ page }) => page.evaluate(() => ({
  width: document.documentElement.clientWidth,
  boxes: [...document.querySelectorAll('.matches-container .result-overlay-container input')]
    .filter((el) => el.getClientRects().length > 0)
    .map((el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, w: r.width }; }),
}));
const PageScrollsSideways = async ({ page }) => page.evaluate(
  () => document.documentElement.scrollWidth > document.documentElement.clientWidth);

test.describe('R-STATE-PERSIST, R-SCORE-ENTRY: spec pass AB#138', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  // @verifies REQ-5
  // @verifies REQ-10
  test('R-STATE-PERSIST, R-SCORE-ENTRY: With the auto-save warning shown on a phone, the score stays on screen within the screen width and the page does not scroll sideways', async ({ page }) => {
    const organizer = theOrganizer(page);
    // Given a tournament in progress on a screen 390 CSS pixels wide,
    // and the browser refuses to store the tournament state
    await page.addInitScript((stateKey) => {
      window.refusedStateWrites = 0;
      const setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === stateKey && window.startedPlay) {
          window.refusedStateWrites++;
          throw new DOMException('Storage is full', 'QuotaExceededError');
        }
        return setItem.call(this, key, value);
      };
    }, STATE_KEY);
    await page.goto('/');
    await organizer.attemptsTo(StartTheTournament('Phone Warning Cup'));
    await page.evaluate(() => { window.startedPlay = true; });

    // When the Organizer records a score
    await organizer.attemptsTo(RecordAScore('10'));
    await expect.poll(() => page.evaluate(() => window.refusedStateWrites)).toBeGreaterThan(0);

    // Then a warning that progress is not being saved is shown
    await expect(page.locator('#autoSaveWarning')).toBeVisible();
    await expect(page.locator('#autoSaveWarning')).toContainText('not being saved');
    // and the recorded score remains on screen
    await expect(page.locator('.result-overlay-left input').first()).toHaveValue('10');
    await expect(page.locator('.result-overlay-right input').first()).toHaveValue('14');

    // and every court's score entry lies within the screen width
    const { width, boxes } = await organizer.asksFor(ScoreEntryBoxes);
    expect(boxes.length).toBeGreaterThan(0);
    for (const box of boxes) {
      expect(box.w).toBeGreaterThan(0);
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(width);
    }
    // and the page does not scroll sideways
    expect(await organizer.asksFor(PageScrollsSideways)).toBe(false);
  });
});
