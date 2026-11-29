// Spec pass for AB#105: the expectations of R-STATE-PERSIST, one lean test per scenario.
const { test, expect } = require('@playwright/test');
const { STATE_KEY } = require('./storage-keys');

const WARNING_TEXT = 'not being saved';

const leftScore = (page, i) => page.locator('.result-overlay-left input').nth(i);
const rightScore = (page, i) => page.locator('.result-overlay-right input').nth(i);

// Storage that refuses the tournament state while window.failStateWrites is set
// (cleared again by every page load); each refused write is counted.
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

async function startTournament(page, name) {
  await page.fill('#tournamentName', name);
  await page.click('#startTournamentBtn');
  await expect(page.locator('.round-header .left')).toHaveText('Round 1');
}

async function expectTheWarning(page) {
  await expect(page.locator('#autoSaveWarning')).toBeVisible();
  await expect(page.locator('#autoSaveWarning')).toContainText(WARNING_TEXT);
}
async function expectNoWarning(page) {
  await expect(page.locator('#autoSaveWarning')).toHaveText('');
}

// A running tournament whose next score entry is refused by storage, with the warning shown.
async function openAFailingTournament(page) {
  await refuseStateWritesOnDemand(page);
  await page.goto('/');
  await startTournament(page, 'Spec Cup');
  await setStateWritesFailing(page, true);
  const before = await refusedStateWrites(page);
  await leftScore(page, 0).fill('10');
  await expect.poll(() => refusedStateWrites(page)).toBeGreaterThan(before);
  await expectTheWarning(page);
}

test.describe('R-STATE-PERSIST (AB#105)', () => {
  // @verifies REQ-5
  test('R-STATE-PERSIST: A tournament in progress survives a reload', async ({ page }) => {
    // Given a tournament in progress at round 3 with recorded scores and custom player and court names
    await page.goto('/');
    await page.fill('#playerInput_0', 'Ada');
    await page.fill('#courtNameInput_1', 'Centre');
    await startTournament(page, 'Spec Cup');
    await leftScore(page, 0).fill('15');
    await expect(rightScore(page, 0)).toHaveValue('9');
    await page.getByRole('button', { name: 'NEXT ROUND' }).click();
    await expect(page.locator('.round-header .left')).toHaveText('Round 2');
    await page.getByRole('button', { name: 'NEXT ROUND' }).click();
    await expect(page.locator('.round-header .left')).toHaveText('Round 3');
    await leftScore(page, 0).fill('12');
    await expect(rightScore(page, 0)).toHaveValue('12');

    // When the returning Organizer reopens the app
    await page.reload();

    // Then the tournament resumes at round 3, scores intact, names restored
    await expect(page.locator('.round-header .left')).toHaveText('Round 3');
    await expect(leftScore(page, 0)).toHaveValue('12');
    await expect(rightScore(page, 0)).toHaveValue('12');
    await page.getByRole('button', { name: 'PREVIOUS ROUND' }).click();
    await page.getByRole('button', { name: 'PREVIOUS ROUND' }).click();
    await expect(page.locator('.round-header .left')).toHaveText('Round 1');
    await expect(leftScore(page, 0)).toHaveValue('15');
    await expect(rightScore(page, 0)).toHaveValue('9');
    await expect(page.locator('#tournamentTitle')).toHaveText('Spec Cup');
    await expect(page.locator('#courtNameInput_1')).toHaveValue('Centre');
    await expect(page.locator('.scoreboard-container')).toContainText('Ada');
  });

  // @verifies REQ-5
  test('R-STATE-PERSIST: A fresh visit starts clean', async ({ page }) => {
    // Given no tournament state exists in the browser (a fresh context)
    // When the Organizer opens the app
    await page.goto('/');
    // Then the tournament setup is presented
    await expect(page.locator('#settingsContainer')).toBeVisible();
    await expect(page.locator('#playerInputsContainer')).toBeVisible();
    await expect(page.locator('.round')).toHaveCount(0);
    await expect(page.locator('#autoSaveWarning')).toHaveText('');
  });

  // @verifies REQ-5
  test('R-STATE-PERSIST: A failed auto-save is announced', async ({ page }) => {
    // Given a tournament in progress and storage that refuses the state,
    // when the Organizer records a score,
    await openAFailingTournament(page);
    // then the warning is shown and the score stays on screen.
    await expect(leftScore(page, 0)).toHaveValue('10');
    await expect(rightScore(page, 0)).toHaveValue('14');
  });

  // @verifies REQ-5
  test('R-STATE-PERSIST: The warning clears once progress is saved again', async ({ page }) => {
    // Given a failed auto-save is being announced and storage accepts again,
    await openAFailingTournament(page);
    await setStateWritesFailing(page, false);
    // when the next auto-save succeeds,
    await leftScore(page, 1).fill('11');
    // then the warning is gone,
    await expectNoWarning(page);
    // and reopening the app restores every change made while saves were failing.
    await page.reload();
    await expectNoWarning(page);
    await expect(leftScore(page, 0)).toHaveValue('10');
    await expect(rightScore(page, 0)).toHaveValue('14');
    await expect(leftScore(page, 1)).toHaveValue('11');
  });

  // @verifies REQ-5
  test('R-STATE-PERSIST: A failed save is retried without a further change', async ({ page }) => {
    // Given a failed auto-save is being announced and storage accepts again,
    await openAFailingTournament(page);
    await setStateWritesFailing(page, false);
    // when the Organizer returns to the app without changing anything,
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    // then progress is saved and the warning is gone.
    await expectNoWarning(page);
    await expect.poll(() => page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key)).schedule.rounds[0].matches[0].result, STATE_KEY,
    )).toEqual({ left: '10', right: '14' });
  });

  // @verifies REQ-5
  test('R-STATE-PERSIST: Leaving while saves are failing asks first', async ({ page }) => {
    const prompts = [];
    page.on('dialog', (dialog) => {
      prompts.push(dialog.type());
      if (dialog.type() === 'beforeunload') dialog.dismiss(); else dialog.accept();
    });
    // Given a failed auto-save is being announced,
    await openAFailingTournament(page);
    // when the Organizer leaves or reloads the app,
    await page.close({ runBeforeUnload: true });
    // then the Organizer is asked to confirm leaving.
    await expect.poll(() => prompts).toEqual(['beforeunload']);
  });

  // @verifies REQ-5
  test('R-STATE-PERSIST: Stored progress is never overwritten before it is restored', async ({ page }) => {
    // Given a tournament in progress is stored in the browser
    await page.goto('/');
    await startTournament(page, 'Stored Cup');
    await leftScore(page, 0).fill('15');
    await expect(rightScore(page, 0)).toHaveValue('9');
    const stored = await page.evaluate((key) => localStorage.getItem(key), STATE_KEY);
    expect(JSON.parse(stored).tournamentName).toBe('Stored Cup');

    // When, before the app has finished opening (its load held back), the
    // Organizer changes a setup option and leaves
    let release;
    const released = new Promise((resolve) => { release = resolve; });
    let held = false;
    await page.route('**/sites/default/courts.js', async (route) => {
      if (held) return route.continue();
      held = true;
      await released;
      await route.continue().catch(() => {});
    });
    await page.reload({ waitUntil: 'domcontentloaded' });
    expect(await page.evaluate(() => document.readyState)).toBe('interactive');
    await page.selectOption('#globalTotalPoints', '32');
    await page.evaluate(() => window.dispatchEvent(new Event('beforeunload')));
    expect(await page.evaluate((key) => localStorage.getItem(key), STATE_KEY)).toBe(stored);
    release();
    await page.waitForLoadState('load');

    // Then reopening the app restores the stored tournament
    await page.unroute('**/sites/default/courts.js');
    await page.reload();
    await expect(page.locator('#tournamentTitle')).toHaveText('Stored Cup');
    await expect(page.locator('.round-header .left')).toHaveText('Round 1');
    await expect(leftScore(page, 0)).toHaveValue('15');
    await expect(rightScore(page, 0)).toHaveValue('9');
  });

  // @verifies REQ-5
  test('R-STATE-PERSIST: A tournament starts even when storage is blocked', async ({ page }) => {
    // Given the browser refuses all storage
    await page.addInitScript(() => {
      for (const method of ['getItem', 'setItem', 'removeItem', 'key', 'clear']) {
        Storage.prototype[method] = function () { throw new DOMException('The operation is insecure.', 'SecurityError'); };
      }
    });
    await page.goto('/');
    await expect(page.locator('#settingsContainer')).toBeVisible();
    // When the Organizer starts a tournament
    await startTournament(page, 'Blocked Cup');
    // Then the tournament starts and the warning is shown
    await expect(page.locator('#tournamentTitle')).toHaveText('Blocked Cup');
    await expect(page.locator('.court').first()).toBeVisible();
    await expectTheWarning(page);
  });
});
