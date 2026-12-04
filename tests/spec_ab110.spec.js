// Spec pass for AB#110: R-SCORE-ENTRY's two amended scenarios ("An entry that can
// still grow does not complete the score", "An entry that cannot grow completes at
// once") and the R-SCOREBOARD aspect that the standings follow only a recorded
// result. Written against the build before the implementation: the can-still-grow
// tests are expected to be red today, because a first typed digit completes at once.
const { test, expect } = require('@playwright/test');
const { STATE_KEY } = require('./storage-keys');

const left = (page) => page.locator('.result-overlay-left input').first();
const right = (page) => page.locator('.result-overlay-right input').first();

// Given the points total is <total>: through the real settings UI, then Start.
async function startWithPointsTotal(page, total) {
  await page.goto('/');
  await page.fill('#tournamentName', 'Slow Typing ' + total);
  await page.selectOption('#globalTotalPoints', String(total));
  await page.click('#startTournamentBtn');
  await expect(page.locator('.result-overlay-container').first()).toBeVisible();
}

// The Organizer types into the first match's left score, digit by digit, staying in the field.
async function typeIntoLeftScore(page, digits) {
  await left(page).click();
  await left(page).pressSequentially(digits);
}

// What is stored for the first match of round 1: null / both scores empty is "no result recorded".
async function storedResultOfFirstMatch(page) {
  const state = JSON.parse(await page.evaluate((key) => localStorage.getItem(key), STATE_KEY));
  return state.schedule.rounds[0].matches[0].result;
}
async function expectNoResultRecorded(page) {
  const result = await storedResultOfFirstMatch(page);
  if (result !== null && result !== undefined) expect(result).toEqual({ left: '', right: '' });
}

// The listed points, then zeros up to the number of players.
const padded = (top, players) => top.concat(Array(players - top.length).fill(0));

// The standings' points column, in listed order.
const standingsPoints = (page) =>
  page.locator('.scoreboard-container table tr').evaluateAll((rows) =>
    rows.slice(1).map((row) => Number(row.cells[1].textContent)));

test.describe('AB#110: a slowly typed score completes only when it can no longer grow', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
  });

  // Scenario Outline: An entry that can still grow does not complete the score.
  const growing = [
    { total: 24, typed: '1', finishes: 'types 2, making 12', complement: 12 },
    { total: 24, typed: '1', finishes: 'leaves the score field', complement: 23 },
    { total: 32, typed: '2', finishes: 'types 0, making 20', complement: 12 },
  ];
  for (const { total, typed, finishes, complement } of growing) {
    // @verifies REQ-10
    test(`R-SCORE-ENTRY: an entry that can still grow does not complete the score (total ${total}, typed ${typed}, then the Organizer ${finishes})`, async ({ page }) => {
      await startWithPointsTotal(page, total);

      // When the Organizer types <typed> and stays in the score field,
      await typeIntoLeftScore(page, typed);
      await expect(left(page)).toBeFocused();
      await expect(left(page)).toHaveValue(typed);
      // Then the opposing team's score is empty, and no result is recorded.
      await expect(right(page)).toHaveValue('');
      await expectNoResultRecorded(page);

      // When the Organizer finishes the entry,
      if (finishes.startsWith('types')) {
        await left(page).pressSequentially(finishes.match(/types (\d)/)[1]);
      } else {
        await page.keyboard.press('Tab');
        await expect(left(page)).not.toBeFocused();
      }
      // Then the opposing team's score reads the complement.
      await expect(right(page)).toHaveValue(String(complement));
    });
  }

  // Scenario Outline: An entry that cannot grow completes at once.
  const settled = [
    { total: 24, typed: '3', complement: 21 },
    { total: 24, typed: '12', complement: 12 },
    { total: 24, typed: '0', complement: 24 },
  ];
  for (const { total, typed, complement } of settled) {
    // @verifies REQ-10
    test(`R-SCORE-ENTRY: an entry that cannot grow completes at once (total ${total}, typed ${typed})`, async ({ page }) => {
      await startWithPointsTotal(page, total);

      await typeIntoLeftScore(page, typed);

      // Then the opposing score reads the complement, without leaving the field.
      await expect(left(page)).toBeFocused();
      await expect(right(page)).toHaveValue(String(complement));
    });
  }

  // R-SCOREBOARD: the standings follow only a recorded result.
  // @verifies REQ-12
  test('R-SCOREBOARD: while an entry can still grow the standings do not move on the partial digit', async ({ page }) => {
    await startWithPointsTotal(page, 24);
    const delay = await page.evaluate(() => STANDINGS_REDRAW_DELAY_MS);
    const before = await standingsPoints(page);
    expect(before.length).toBeGreaterThan(0);
    expect(before.every((points) => points === 0)).toBe(true);

    // When the Organizer types 1 and stays in the field, past the standings' redraw delay,
    await typeIntoLeftScore(page, '1');
    await page.waitForTimeout(2 * delay);
    // Then nothing is recorded and the standings still read as before.
    await expect(right(page)).toHaveValue('');
    await expectNoResultRecorded(page);
    expect(await standingsPoints(page)).toEqual(before);

    // When the Organizer types 2, the 12-12 result is recorded and ranked.
    await left(page).pressSequentially('2');
    await expect(right(page)).toHaveValue('12');
    await expect.poll(() => standingsPoints(page)).toEqual(padded([12, 12, 12, 12], before.length));
  });

  // @verifies REQ-12
  test('R-SCOREBOARD: leaving the field records the partial digit and the standings then rank by it', async ({ page }) => {
    await startWithPointsTotal(page, 24);
    await typeIntoLeftScore(page, '1');
    const before = await standingsPoints(page);
    expect(before.every((points) => points === 0)).toBe(true);

    await page.keyboard.press('Tab');
    await expect(right(page)).toHaveValue('23');
    // Four players now hold the 1-23 game: two with 23, two with 1, ranked in that order.
    await expect.poll(() => standingsPoints(page)).toEqual(padded([23, 23, 1, 1], before.length));
  });
});
