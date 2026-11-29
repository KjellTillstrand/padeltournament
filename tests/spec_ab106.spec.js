// Spec pass for AB#106: R-STATE-PERSIST's two retry scenarios, through the
// cross-tab path (another tab's storage change that frees room triggers the retry).
const { test, expect } = require('@playwright/test');
const { STATE_KEY } = require('./storage-keys');

const WARNING_TEXT = 'not being saved';
const OTHER_KEY = 'another-app-on-this-origin';

const leftScore = (page, i) => page.locator('.result-overlay-left input').nth(i);
const rightScore = (page, i) => page.locator('.result-overlay-right input').nth(i);

// Storage that refuses the tournament state while window.failStateWrites is set.
async function refuseStateWritesOnDemand(page) {
  await page.addInitScript((stateKey) => {
    window.failStateWrites = false;
    window.refusedStateWrites = 0;
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === stateKey && window.failStateWrites) {
        window.refusedStateWrites++;
        throw new DOMException('Storage is full', 'QuotaExceededError');
      }
      return setItem.call(this, key, value);
    };
  }, STATE_KEY);
}
const setStateWritesFailing = (page, failing) =>
  page.evaluate((f) => { window.failStateWrites = f; }, failing);
const refusedStateWrites = (page) => page.evaluate(() => window.refusedStateWrites);
const storedState = (page) => page.evaluate((k) => localStorage.getItem(k), STATE_KEY);

const expectTheWarning = async (page) => {
  await expect(page.locator('#autoSaveWarning')).toBeVisible();
  await expect(page.locator('#autoSaveWarning')).toContainText(WARNING_TEXT);
};
const expectNoWarning = (page) => expect(page.locator('#autoSaveWarning')).toHaveText('');

// A failing tab (first page) and a second tab of the same app holding a long
// value of another app on this origin; the first tab shows the warning.
async function openAFailingTabAndAnotherTab(context, scores) {
  const page = await context.newPage();
  await refuseStateWritesOnDemand(page);
  await page.goto('/');
  await page.fill('#tournamentName', 'Cross Tab Cup');
  await page.click('#startTournamentBtn');
  await expect(page.locator('.round-header .left')).toHaveText('Round 1');
  const other = await context.newPage();
  await other.goto('/');
  await other.evaluate((k) => localStorage.setItem(k, 'x'.repeat(100)), OTHER_KEY);
  await setStateWritesFailing(page, true);
  for (const [i, v] of scores.entries()) {
    const before = await refusedStateWrites(page);
    await leftScore(page, i).fill(v);
    await expect.poll(() => refusedStateWrites(page)).toBeGreaterThan(before);
  }
  await expectTheWarning(page);
  return { page, other };
}

test.describe('R-STATE-PERSIST (AB#106)', () => {
  // @verifies REQ-5
  test('R-STATE-PERSIST: A failed save is retried without a further change - another tab freeing room triggers the retry', async ({ context }) => {
    // Given a failed auto-save is being announced
    const { page, other } = await openAFailingTabAndAnotherTab(context, ['10']);
    const stateBefore = await storedState(page);
    // And the browser accepts storage again
    await setStateWritesFailing(page, false);
    // When another tab frees room, the Organizer changing nothing
    await other.evaluate((k) => localStorage.setItem(k, 'x'), OTHER_KEY);
    // Then progress shall be saved
    await expect.poll(() => storedState(page)).not.toBe(stateBefore);
    // And the warning shall no longer be shown
    await expectNoWarning(page);
  });

  // @verifies REQ-5
  test('R-STATE-PERSIST: The warning clears once progress is saved again - the save triggered by another tab restores every change made while saves failed', async ({ context }) => {
    // Given a failed auto-save is being announced (two changes refused)
    const { page, other } = await openAFailingTabAndAnotherTab(context, ['10', '7']);
    // And the browser accepts storage again
    await setStateWritesFailing(page, false);
    // When the next auto-save succeeds (the retry another tab's freed room triggers)
    await other.evaluate((k) => localStorage.removeItem(k), OTHER_KEY);
    // Then the warning shall no longer be shown
    await expectNoWarning(page);
    // And reopening the app shall restore every change made while saves were failing
    await other.close();
    await page.reload();
    await expect(page.locator('.round-header .left')).toHaveText('Round 1');
    await expect(leftScore(page, 0)).toHaveValue('10');
    await expect(rightScore(page, 0)).toHaveValue('14');
    await expect(leftScore(page, 1)).toHaveValue('7');
    await expect(rightScore(page, 1)).toHaveValue('17');
  });
});
