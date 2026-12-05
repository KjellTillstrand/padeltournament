const { test, expect } = require('@playwright/test');
const { DISCARD_AND_START_NEW, startANewTournament } = require('./new-tournament');
const { SAVED_TOURNAMENTS_KEY, STATE_KEY } = require('./storage-keys');

test.describe('Score Auto-Calculation', () => {
  test('R-SCORE-ENTRY, R-POINTS-TOTAL: should auto-calculate opponent score based on global total', async ({ page }) => {
    await page.goto('/');
    // Set up with a tournament name and choose global total points 24.
    await page.fill('#tournamentName', 'Score Test');
    await page.selectOption('#globalTotalPoints', '24');
    await page.click('#startTournamentBtn');
    
    // Wait for the round to load and get the first match's score inputs.
    const leftInput = page.locator('.result-overlay-left input').first();
    const rightInput = page.locator('.result-overlay-right input').first();
    await leftInput.fill('10');
    // Allow for auto-calculation.
    await page.waitForTimeout(500);
    const rightScore = await rightInput.inputValue();
    expect(rightScore).toBe('14'); // 24 - 10 = 14
  });
});

// Start a tournament with the given points total and wait for its first round.
async function startWithPointsTotal(page, total) {
  await page.goto('/');
  await page.fill('#tournamentName', 'Point Pool ' + total);
  await page.selectOption('#globalTotalPoints', String(total));
  await page.click('#startTournamentBtn');
  await expect(page.locator('.result-overlay-container').first()).toBeVisible();
}

test.describe('Point pools', () => {
  test('R-POINT-POOLS: the Organizer can choose 16, 21, 24 or 32, with 24 as the default', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#globalTotalPoints option')).toHaveText(['16', '21', '24', '32']);
    await expect(page.locator('#globalTotalPoints')).toHaveValue('24');
  });

  // Scenario Outline: The selected pool governs every match. The 24 and 32 rows
  // are also the example rows of R-POINTS-TOTAL ("The selected total governs
  // every match"), so they carry its tag too.
  const examples = [
    { total: 16, entered: 9, complement: 7, tags: 'R-POINT-POOLS' },
    { total: 21, entered: 13, complement: 8, tags: 'R-POINT-POOLS' },
    { total: 24, entered: 15, complement: 9, tags: 'R-POINT-POOLS, R-POINTS-TOTAL' },
    { total: 32, entered: 20, complement: 12, tags: 'R-POINT-POOLS, R-POINTS-TOTAL' },
  ];
  for (const { total, entered, complement, tags } of examples) {
    test(`${tags}: with a points total of ${total}, entering ${entered} makes the opposing score ${complement}`, async ({ page }) => {
      await startWithPointsTotal(page, total);
      const matches = page.locator('.result-overlay-container');
      expect(await matches.count()).toBeGreaterThan(1);

      // Recorded for the left team of the first match...
      const first = matches.first();
      await first.locator('.result-overlay-left input').fill(String(entered));
      await expect(first.locator('.result-overlay-right input')).toHaveValue(String(complement));
      await expect(first.locator('.error-message')).toHaveText('');

      // ...and for the right team of another match: the pool governs every match.
      const last = matches.last();
      await last.locator('.result-overlay-right input').fill(String(entered));
      await expect(last.locator('.result-overlay-left input')).toHaveValue(String(complement));
      await expect(last.locator('.error-message')).toHaveText('');
    });
  }

  // Scenario: An odd pool cannot draw. The two scores always sum to the total, so a
  // draw would need 2 * score = 21, which no whole number satisfies. Exercised
  // through the UI for every score a team can reach in a game to 21, on both sides.
  // Each score is entered and the input left: 1 and 2 could still grow (to 1x or
  // 2x), so they complete only then (AB#110).
  test('R-POINT-POOLS: with a points total of 21 the two teams never score equally', async ({ page }) => {
    await startWithPointsTotal(page, 21);
    const matches = page.locator('.result-overlay-container');
    const first = matches.first();
    const last = matches.last();
    for (let entered = 0; entered <= 21; entered++) {
      await first.locator('.result-overlay-left input').fill(String(entered));
      await first.locator('.result-overlay-left input').blur();
      await expect(first.locator('.result-overlay-right input')).toHaveValue(String(21 - entered));
      await last.locator('.result-overlay-right input').fill(String(entered));
      await last.locator('.result-overlay-right input').blur();
      await expect(last.locator('.result-overlay-left input')).toHaveValue(String(21 - entered));

      for (const match of [first, last]) {
        const left = await match.locator('.result-overlay-left input').inputValue();
        const right = await match.locator('.result-overlay-right input').inputValue();
        expect(Number(left) + Number(right)).toBe(21);
        expect(left).not.toBe(right);
      }
    }
  });
});

// AB#62: the points total is part of the tournament, so a resumed or loaded
// tournament keeps completing scores against its own pool, not the default 24.
test.describe('A resumed tournament keeps its points total', () => {
  // Enter a score for the left team of a match and expect the pool's complement.
  async function expectComplement(match, entered, complement) {
    await match.locator('.result-overlay-left input').fill(String(entered));
    await expect(match.locator('.result-overlay-right input')).toHaveValue(String(complement));
    await expect(match.locator('.error-message')).toHaveText('');
  }

  test('R-STATE-PERSIST, R-POINT-POOLS: a tournament played to 21 still completes scores to 21 after a reload', async ({ page }) => {
    await startWithPointsTotal(page, 21);
    await expectComplement(page.locator('.result-overlay-container').first(), 13, 8);

    await page.reload();

    const matches = page.locator('.result-overlay-container');
    await expect(matches.first()).toBeVisible();
    await expect(page.locator('#globalTotalPoints')).toHaveValue('21');
    await expect(page.locator('#globalTotalPoints')).toBeDisabled();
    // The recorded score is intact...
    await expect(matches.first().locator('.result-overlay-left input')).toHaveValue('13');
    await expect(matches.first().locator('.result-overlay-right input')).toHaveValue('8');
    // ...and a new score is completed against 21, not 24.
    await expectComplement(matches.last(), 13, 8);
  });

  test('R-STATE-PERSIST, R-POINT-POOLS: a tournament played to 16 completes scores to 16 when the app is reopened', async ({ page, context }) => {
    await startWithPointsTotal(page, 16);
    await expectComplement(page.locator('.result-overlay-container').first(), 9, 7);
    await page.close();

    const reopened = await context.newPage();
    await reopened.goto('/');
    const matches = reopened.locator('.result-overlay-container');
    await expect(matches.first()).toBeVisible();
    await expect(reopened.locator('#globalTotalPoints')).toHaveValue('16');
    await expectComplement(matches.last(), 9, 7);
  });

  test('R-POINT-POOLS: a saved tournament played to 32 loads with its points total of 32', async ({ page }) => {
    page.on('dialog', (dialog) => dialog.dismiss());
    await startWithPointsTotal(page, 32);
    await page.click('#saveTournamentBtn');
    const savedOption = page.locator('#savedTournamentSelect option', { hasText: 'Point Pool 32' });
    await expect(savedOption).toHaveCount(1);

    // A new tournament set up at 24 (the running one is not saved again).
    await startANewTournament(page, DISCARD_AND_START_NEW);
    await page.selectOption('#globalTotalPoints', '24');

    await page.selectOption('#savedTournamentSelect', await savedOption.getAttribute('value'));
    await page.click('#loadTournamentBtn');

    const matches = page.locator('.result-overlay-container');
    await expect(matches.first()).toBeVisible();
    await expect(page.locator('#globalTotalPoints')).toHaveValue('32');
    await expectComplement(matches.first(), 20, 12);
  });
});

// AB#69: one score rule everywhere. A score is a whole number from 0 to the
// points total; anything else completes nothing, shows an error on its match
// and is never credited on the scoreboard.
test.describe('One score rule for entry, validation and completion', () => {
  // The points column of the scoreboard on screen, as numbers.
  async function scoreboardPoints(page) {
    const cells = await page.locator('.scoreboard-container tr td:nth-child(2)').allTextContents();
    return cells.map(Number);
  }

  // Scenario Outline: One entry completes the match score.
  const examples = [
    { total: 24, entered: 15, complement: 9 },
    { total: 24, entered: 0, complement: 24 },
    { total: 32, entered: 20, complement: 12 },
  ];
  for (const { total, entered, complement } of examples) {
    test(`R-SCORE-ENTRY: with a points total of ${total}, entering ${entered} makes the opposing score ${complement}`, async ({ page }) => {
      await startWithPointsTotal(page, total);
      const match = page.locator('.result-overlay-container').first();
      await match.locator('.result-overlay-left input').fill(String(entered));
      await expect(match.locator('.result-overlay-right input')).toHaveValue(String(complement));
      await expect(match.locator('.error-message')).toHaveText('');
    });
  }

  test('R-SCORE-ENTRY, R-POINT-POOLS: a score above the total completes nothing and shows an error', async ({ page }) => {
    await startWithPointsTotal(page, 24);
    const match = page.locator('.result-overlay-container').first();
    const left = match.locator('.result-overlay-left input');
    const right = match.locator('.result-overlay-right input');

    // A valid score first, then one above the total on the same side...
    await left.fill('15');
    await expect(right).toHaveValue('9');
    await left.fill('30');
    // ...leaves no negative (or stale) complement, says why, and credits nobody.
    await expect(right).toHaveValue('');
    await expect(match.locator('.error-message')).toContainText('whole number from 0 to 24');
    expect((await scoreboardPoints(page)).every((p) => p === 0)).toBe(true);

    // The same from the other side.
    await right.fill('25');
    await expect(left).toHaveValue('');
    await expect(match.locator('.error-message')).toContainText('whole number from 0 to 24');

    // And correcting it completes the match again.
    await right.fill('24');
    await expect(left).toHaveValue('0');
    await expect(match.locator('.error-message')).toHaveText('');
  });

  // Text a number input cannot parse reports an empty value; it is still an
  // invalid entry, not a missing one. ("+5" is not used: Chromium drops the
  // "+" keystroke, so it types as a valid 5.)
  for (const typed of ['1e', '-']) {
    test(`R-SCORE-ENTRY: typing the unparseable ${typed} shows the range error`, async ({ page }) => {
      await startWithPointsTotal(page, 24);
      const match = page.locator('.result-overlay-container').first();
      await match.locator('.result-overlay-left input').pressSequentially(typed);

      await expect(match.locator('.error-message')).toContainText('whole number from 0 to 24');
      await expect(match.locator('.result-overlay-right input')).toHaveValue('');
      expect((await scoreboardPoints(page)).every((p) => p === 0)).toBe(true);
    });
  }

  test('R-SCORE-ENTRY: typing the unparseable 1e into the right-hand score shows the range error', async ({ page }) => {
    await startWithPointsTotal(page, 24);
    const match = page.locator('.result-overlay-container').first();
    // A valid score first, so the left side holds a complement to clear.
    await match.locator('.result-overlay-left input').fill('15');
    await expect(match.locator('.result-overlay-right input')).toHaveValue('9');
    await match.locator('.result-overlay-right input').fill('');
    await match.locator('.result-overlay-right input').pressSequentially('1e');

    await expect(match.locator('.error-message')).toContainText('whole number from 0 to 24');
    await expect(match.locator('.result-overlay-left input')).toHaveValue('');
    expect((await scoreboardPoints(page)).every((p) => p === 0)).toBe(true);
  });

  for (const entered of ['12.5', '1e1', '-3']) {
    test(`R-SCORE-ENTRY, R-POINT-POOLS: the entry ${entered} shows an error and is not credited`, async ({ page }) => {
      await startWithPointsTotal(page, 24);
      const match = page.locator('.result-overlay-container').first();
      await match.locator('.result-overlay-left input').fill(entered);

      await expect(match.locator('.error-message')).toContainText('whole number from 0 to 24');
      await expect(match.locator('.result-overlay-right input')).toHaveValue('');
      const points = await scoreboardPoints(page);
      expect(points.length).toBeGreaterThan(0);
      expect(points.every((p) => p === 0)).toBe(true);
    });
  }
});

// AB#110: an entry that could still grow is held until it ends. Besides a
// further digit and leaving the input, it ends on Enter, and on a round-header
// button activated without leaving the input (a tap on some touch browsers
// moves no focus): that button then acts on the score typed.
test.describe('Ending a held score entry', () => {
  test('pressing Enter in the score input completes a held entry', async ({ page }) => {
    await startWithPointsTotal(page, 24);
    const left = page.locator('.result-overlay-left input').first();
    const right = page.locator('.result-overlay-right input').first();
    await left.click();
    await left.pressSequentially('1');
    await expect(right).toHaveValue('');

    await left.press('Enter');
    await expect(left).toBeFocused();
    await expect(right).toHaveValue('23');
  });

  test('Save Tournament activated without leaving the score input saves the score typed', async ({ page }) => {
    await startWithPointsTotal(page, 24);
    page.on('dialog', (dialog) => dialog.accept());
    const left = page.locator('.result-overlay-left input').first();
    const right = page.locator('.result-overlay-right input').first();
    await left.click();
    await left.pressSequentially('2');
    await expect(right).toHaveValue('');

    await page.locator('#saveTournamentBtn').evaluate((button) => button.click());
    await expect(left).toBeFocused();
    await expect(right).toHaveValue('22');
    const saved = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), SAVED_TOURNAMENTS_KEY);
    expect(saved).toHaveLength(1);
    expect(saved[0].schedule.rounds[0].matches[0].result).toEqual({ left: '2', right: '22' });
  });
});

// AB#110 binding: the other routes by which a held entry ends, and the one edit
// after completing that is deliberate.
test.describe('Binding pins for the held score entry', () => {
  const left = (page) => page.locator('.result-overlay-left input').first();
  const right = (page) => page.locator('.result-overlay-right input').first();
  const storedResult = async (page, roundIndex) => {
    const state = JSON.parse(await page.evaluate((key) => localStorage.getItem(key), STATE_KEY));
    return state.schedule.rounds[roundIndex].matches[0].result;
  };

  // @verifies REQ-10
  test('R-SCORE-ENTRY: NEXT ROUND activated without leaving the score input records the held digit', async ({ page }) => {
    await startWithPointsTotal(page, 24);
    await left(page).click();
    await left(page).pressSequentially('1');
    await expect(right(page)).toHaveValue('');

    // A click that moves no focus (as a tap on some touch browsers).
    await page.locator('[data-round-step="next"]').evaluate((button) => button.click());
    await expect.poll(() => storedResult(page, 0)).toEqual({ left: '1', right: '23' });
  });

  // @verifies REQ-10
  test('R-SCORE-ENTRY: PREVIOUS ROUND activated without leaving the score input records the held digit', async ({ page }) => {
    await startWithPointsTotal(page, 24);
    await page.locator('[data-round-step="next"]').evaluate((button) => button.click());
    await expect(page.locator('[data-round-step="previous"]')).toBeVisible();
    await left(page).click();
    await left(page).pressSequentially('1');
    await expect(right(page)).toHaveValue('');

    await page.locator('[data-round-step="previous"]').evaluate((button) => button.click());
    await expect.poll(() => storedResult(page, 1)).toEqual({ left: '1', right: '23' });
  });

  // @verifies REQ-10
  test('R-SCORE-ENTRY: a typed 0 records 0-24 at once and a following digit edits it to 5-19', async ({ page }) => {
    await startWithPointsTotal(page, 24);
    await left(page).click();
    await left(page).pressSequentially('0');
    await expect(right(page)).toHaveValue('24');
    expect(await storedResult(page, 0)).toEqual({ left: '0', right: '24' });

    await left(page).pressSequentially('5');
    await expect(left(page)).toHaveValue('05');
    await expect(right(page)).toHaveValue('19');
    expect(await storedResult(page, 0)).toEqual({ left: '05', right: '19' });
  });
});

// AB#110 round 2: a held entry is never completed into a tournament other than
// its own, nor by leaving the page, and the result recorded before it stays.
test.describe('A held score entry that never ends is dropped', () => {
  const left = (page) => page.locator('.result-overlay-left input').first();
  const right = (page) => page.locator('.result-overlay-right input').first();
  const storedResult = async (page) => {
    const state = JSON.parse(await page.evaluate((key) => localStorage.getItem(key), STATE_KEY));
    return state.schedule.rounds[0].matches[0].result;
  };

  // Type into the first match's left score and stay in the field.
  async function typeAndStay(page, digit) {
    await left(page).click();
    await left(page).pressSequentially(digit);
  }

  // @verifies REQ-10
  test('R-SCORE-ENTRY: deleting the running tournament\'s save while a digit is held stores no result for the new setup', async ({ page }) => {
    page.on('dialog', (dialog) => dialog.accept());
    await page.goto('/');
    await page.fill('#tournamentName', 'Held Then Deleted');
    await page.click('#startTournamentBtn');
    await page.click('#saveTournamentBtn');
    await expect(page.locator('#savedTournamentSelect option', { hasText: 'Held Then Deleted' })).toHaveCount(1);
    await typeAndStay(page, '1');
    await expect(right(page)).toHaveValue('');

    // Delete activated without leaving the score field (as assistive technology
    // can): the round is removed from the screen with the digit still held.
    await page.evaluate(() => { document.getElementById('settingsContainer').style.display = 'block'; });
    await page.locator('#deleteTournamentBtn').evaluate((button) => button.click());
    await expect(page.locator('#startTournamentBtn')).toBeEnabled();
    expect(await storedResult(page)).toBeNull();

    // The next tournament starts with no score on its first match.
    await page.fill('#tournamentName', 'Next One');
    await page.click('#startTournamentBtn');
    await expect(left(page)).toHaveValue('');
    await expect(right(page)).toHaveValue('');
    expect(await storedResult(page)).toEqual({ left: '', right: '' });
  });

  // @verifies REQ-10
  test('R-SCORE-ENTRY: reloading the page while a digit is held records nothing for it', async ({ page }) => {
    await startWithPointsTotal(page, 24);
    await typeAndStay(page, '1');
    await expect(right(page)).toHaveValue('');

    await page.reload();
    await expect(page.locator('.result-overlay-container').first()).toBeVisible();
    await expect(left(page)).toHaveValue('');
    await expect(right(page)).toHaveValue('');
    expect(await storedResult(page)).toEqual({ left: '', right: '' });
  });

  // @verifies REQ-10
  test('R-SCORE-ENTRY: reloading the page while a recorded score is emptied keeps the recorded score', async ({ page }) => {
    await startWithPointsTotal(page, 24);
    await typeAndStay(page, '5');
    await expect(right(page)).toHaveValue('19');
    await left(page).press('Backspace');
    await expect(left(page)).toHaveValue('');
    await expect(right(page)).toHaveValue('');

    await page.reload();
    await expect(page.locator('.result-overlay-container').first()).toBeVisible();
    await expect(left(page)).toHaveValue('5');
    await expect(right(page)).toHaveValue('19');
    expect(await storedResult(page)).toEqual({ left: '5', right: '19' });
  });

  // @verifies REQ-10
  test('R-SCORE-ENTRY: while a recorded score is emptied the recorded score stays saved', async ({ page }) => {
    await startWithPointsTotal(page, 24);
    await typeAndStay(page, '5');
    await expect(right(page)).toHaveValue('19');
    await left(page).press('Backspace');
    await expect(right(page)).toHaveValue('');

    // The save made on leaving the page, without leaving it.
    await page.evaluate(() => window.dispatchEvent(new Event('beforeunload')));
    expect(await storedResult(page)).toEqual({ left: '5', right: '19' });
  });
});
