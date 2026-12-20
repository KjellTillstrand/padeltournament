// tests/spec_ab121.spec.js
// Spec pass for AB#121 (REQ-2 R-SCHEDULE-SELECT; also satisfies R-POINTS-TOTAL, R-POINT-POOLS,
// R-TIEBREAK-H2H as trace hygiene). Everything is already pinned by R- tests; this file
// attributes them and adds one lean anchor whose value is the @verifies tag (none of the
// existing R- tests below carries one). Expected GREEN on the base.
//   REQ-2, "The Organizer selects a schedule" (rows 8/12/16/20/24)
//     -> tests/default_schedule.spec.js
//          'R-SCHEDULE-SELECT: the 8-player schedule presents 2 courts, so every player competes simultaneously'
//          'R-SCHEDULE-SELECT: the 12-player schedule presents 3 courts, so every player competes simultaneously'
//          'R-SCHEDULE-SELECT: the 16-player schedule presents 4 courts, so every player competes simultaneously'
//          'R-SCHEDULE-SELECT: the 20-player schedule presents 5 courts, so every player competes simultaneously'
//          'R-SCHEDULE-SELECT: the 24-player schedule presents 6 courts, so every player competes simultaneously'
//   R-POINTS-TOTAL -> tests/score_auto_calculation.spec.js
//          'R-SCORE-ENTRY, R-POINTS-TOTAL: should auto-calculate opponent score based on global total'
//          and the 24/32 rows of the 'R-POINT-POOLS' / 'R-POINT-POOLS, R-POINTS-TOTAL' table there
//   R-POINT-POOLS -> tests/score_auto_calculation.spec.js
//          'R-POINT-POOLS: the Organizer can choose 16, 21, 24 or 32, with 24 as the default'
//          'R-POINT-POOLS: with a points total of 21 the two teams never score equally'
//          (plus the persistence variants there, in tests/state-handling.spec.js and
//          tests/mexicano_rounds.spec.js)
//   R-TIEBREAK-H2H -> tests/scoreboard_ranking.spec.js, describe
//          'R-TIEBREAK-H2H: Head-to-head tiebreak, then shared placement' (eight tests, e.g.
//          'R-TIEBREAK-H2H: a two-way tie with a mutual game resolves head-to-head')
// The anchor binds REQ-2's 12-player row end to end. Its value is the @verifies tag. Not
// asserted here: the item's polish gaps (oracle independence, constant checks, feature-file
// wording).
const { test, expect } = require('@playwright/test');

class Actor {
  constructor(name, page) { this.name = name; this.page = page; }
  async attemptsTo(...tasks) { for (const task of tasks) await task(this); }
  async asksFor(question) { return question(this); }
}
const theOrganizer = (page) => new Actor('the Organizer', page);

// Task
const SelectTheSchedule = (file) => async ({ page }) => page.selectOption('#scheduleSelect', file);

// Questions
const TheLoadedPlayers = async ({ page }) => page.locator('[id^="playerInput_"]').count();
const ThePresentedCourts = async ({ page }) => page.locator('[id^="courtNameInput_"]').count();

test.describe('R-SCHEDULE-SELECT: spec pass AB#121', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
  });

  // @verifies REQ-2
  test('REQ-2: The Organizer selects a schedule - 12 players, 3 courts', async ({ page }) => {
    const organizer = theOrganizer(page);

    // Given the app is at tournament setup, When the Organizer selects the 12-player schedule,
    await organizer.attemptsTo(SelectTheSchedule('12p11r.js'));

    // Then a schedule for 12 players is loaded
    await expect.poll(() => organizer.asksFor(TheLoadedPlayers)).toBe(12);
    // and 3 courts are presented, so every player competes simultaneously.
    expect(await organizer.asksFor(ThePresentedCourts)).toBe(3);
    expect(3 * 4).toBe(12);
  });
});
