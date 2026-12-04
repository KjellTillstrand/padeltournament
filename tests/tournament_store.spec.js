// tests/tournament_store.spec.js
const { test, expect } = require('@playwright/test');
const { SAVED_TOURNAMENTS_KEY, STATE_KEY } = require('./storage-keys');
const {
  SAVE_AND_START_NEW, DISCARD_AND_START_NEW, KEEP_PLAYING, theNewTournamentOffer, startANewTournament,
} = require('./new-tournament');

// --- Screenplay kernel (Actor / Task / Question) ---
class Actor {
  constructor(name, page) {
    this.name = name;
    this.page = page; // ability: drive the UI
  }
  async attemptsTo(...tasks) {
    for (const task of tasks) await task(this);
  }
  async asksFor(question) {
    return question(this);
  }
}
const theOrganizer = (page) => new Actor('the Organizer', page);

// --- Tasks ---
const StartTheTournament = (tournamentName) => async (actor) => {
  await actor.page.fill('#tournamentName', tournamentName);
  await actor.page.click('#startTournamentBtn');
};

const NameAPlayer = (index, name) => async (actor) => {
  await actor.page.fill(`#playerInput_${index}`, name);
};

const RecordAScore = (leftScore) => async (actor) => {
  await actor.page.locator('.result-overlay-left input').first().fill(String(leftScore));
  await actor.page.waitForTimeout(200);
};

const SaveTheTournament = async (actor) => {
  await actor.page.click('#saveTournamentBtn');
  await actor.page.waitForTimeout(200);
};

const AdvanceToTheNextRound = async (actor) => {
  await actor.page.click('.round-header .center button:has-text("NEXT ROUND")');
  await actor.page.waitForTimeout(200);
};

const GoBackToThePreviousRound = async (actor) => {
  await actor.page.click('.round-header .center button:has-text("PREVIOUS ROUND")');
  await actor.page.waitForTimeout(200);
};

// Discarding the tournament in progress (AB#109: New Tournament asks).
const StartANewTournament = async (actor) => {
  await startANewTournament(actor.page, DISCARD_AND_START_NEW);
  await actor.page.waitForTimeout(200);
};

const OpenTheSettings = async (actor) => {
  await actor.page.click('#toggleSettingsBtn');
};

const DeleteTheTournament = async (actor) => {
  await actor.page.click('#deleteTournamentBtn');
  await actor.page.waitForTimeout(200);
};

const LoadTheTournamentNamed = (tournamentName) => async (actor) => {
  const dropdown = actor.page.locator('#savedTournamentSelect');
  const option = dropdown.locator('option', { hasText: tournamentName });
  const value = await option.getAttribute('value');
  await dropdown.selectOption(value);
  await actor.page.click('#loadTournamentBtn');
  await actor.page.waitForTimeout(200);
};

// --- Questions ---
const SavedTournamentNames = async (actor) => {
  const saved = await actor.page.evaluate((key) =>
    JSON.parse(localStorage.getItem(key) || '[]'), SAVED_TOURNAMENTS_KEY
  );
  return saved.map((t) => t.tournamentName);
};

const TheDisplayedRoundTitle = async (actor) =>
  actor.page.locator('.round-header .left').textContent();

test.describe('R-TOURNAMENT-STORE: Saving, loading and deleting tournaments', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
  });

  // @verifies REQ-11
  test('R-TOURNAMENT-STORE: Saving adds the tournament to the saved list', async ({ page }) => {
    const organizer = theOrganizer(page);
    page.on('dialog', (dialog) => dialog.accept());

    // Given a tournament in progress named "Spring Cup".
    await organizer.attemptsTo(StartTheTournament('Spring Cup'));

    // When the Organizer saves the tournament.
    await organizer.attemptsTo(SaveTheTournament);

    // Then "Spring Cup" shall appear among the saved tournaments.
    expect(await organizer.asksFor(SavedTournamentNames)).toContain('Spring Cup');
  });

  // @verifies REQ-11
  test('R-TOURNAMENT-STORE: Loading restores a saved tournament', async ({ page }) => {
    const organizer = theOrganizer(page);
    page.on('dialog', (dialog) => dialog.dismiss());

    // Given "Spring Cup" is among the saved tournaments, with a custom player name,
    // a recorded score, and advanced to round 2.
    await organizer.attemptsTo(NameAPlayer(0, 'Ada'));
    await organizer.attemptsTo(StartTheTournament('Spring Cup'));
    await organizer.attemptsTo(RecordAScore(10));
    await organizer.attemptsTo(AdvanceToTheNextRound);
    await organizer.attemptsTo(SaveTheTournament);
    await organizer.attemptsTo(StartANewTournament);

    // When the Organizer loads "Spring Cup".
    await organizer.attemptsTo(LoadTheTournamentNamed('Spring Cup'));

    // Then its round, scores and names shall be restored.
    await expect(page.locator('#tournamentTitle')).toHaveText('Spring Cup');
    expect(await organizer.asksFor(TheDisplayedRoundTitle)).toBe('Round 2');
    await expect(page.locator('.scoreboard-container')).toContainText('Ada');

    // And the score recorded back on round 1 is still there.
    await organizer.attemptsTo(GoBackToThePreviousRound);
    const restoredScore = await page.locator('.result-overlay-left input').first().inputValue();
    expect(restoredScore).toBe('10');
  });

  // @verifies REQ-11
  test('R-TOURNAMENT-STORE: Loading a legacy save without a round position starts at round 1', async ({ page }) => {
    const organizer = theOrganizer(page);
    page.on('dialog', (dialog) => dialog.dismiss());

    // Given "Spring Cup" is among the saved tournaments, saved before the round
    // position was tracked (no currentRoundIndex field on the saved entry).
    await organizer.attemptsTo(StartTheTournament('Spring Cup'));
    await organizer.attemptsTo(AdvanceToTheNextRound);
    await organizer.attemptsTo(SaveTheTournament);
    await page.evaluate((key) => {
      const saved = JSON.parse(localStorage.getItem(key) || '[]');
      delete saved[0].currentRoundIndex;
      localStorage.setItem(key, JSON.stringify(saved));
    }, SAVED_TOURNAMENTS_KEY);
    await organizer.attemptsTo(StartANewTournament);

    // When the Organizer loads "Spring Cup".
    await organizer.attemptsTo(LoadTheTournamentNamed('Spring Cup'));

    // Then it shall load at round 1 rather than crash or misbehave.
    expect(await organizer.asksFor(TheDisplayedRoundTitle)).toBe('Round 1');
  });

  // @verifies REQ-11
  test('R-TOURNAMENT-STORE: Deleting removes a saved tournament', async ({ page }) => {
    const organizer = theOrganizer(page);
    page.on('dialog', (dialog) => dialog.accept());

    // Given "Spring Cup" is among the saved tournaments.
    await organizer.attemptsTo(StartTheTournament('Spring Cup'));
    await organizer.attemptsTo(SaveTheTournament);
    expect(await organizer.asksFor(SavedTournamentNames)).toContain('Spring Cup');

    // When the Organizer deletes "Spring Cup".
    await organizer.attemptsTo(OpenTheSettings);
    await organizer.attemptsTo(DeleteTheTournament);

    // Then "Spring Cup" shall no longer appear among the saved tournaments.
    expect(await organizer.asksFor(SavedTournamentNames)).not.toContain('Spring Cup');
  });

  // AB#118: Delete acts on the saved tournament selected in the list, not on
  // the name in the Tournament Name field, and resets the running tournament
  // only when the save it deletes is the running tournament's own.
  // Every native dialog is recorded as "<type>: <message>" and accepted. (New
  // Tournament's offer is in-page, not native: SaveOldCupThenStartANewSetup
  // answers it, declining to save again.)
  const recordDialogs = (page) => {
    const dialogs = [];
    page.on('dialog', (dialog) => {
      dialogs.push(`${dialog.type()}: ${dialog.message()}`);
      dialog.accept();
    });
    return dialogs;
  };
  // "Old Cup" saved, then a new setup (not saving again): its dialogs are the first two.
  const SaveOldCupThenStartANewSetup = (dialogs) => async (actor) => {
    await actor.page.fill('#tournamentName', 'Old Cup');
    await actor.page.click('#startTournamentBtn');
    await expect(actor.page.locator('.round-header .left')).toHaveText('Round 1');
    await actor.page.click('#saveTournamentBtn');
    await expect.poll(() => dialogs.length).toBe(1);
    await startANewTournament(actor.page, DISCARD_AND_START_NEW);
    await expect.poll(() => dialogs.length).toBe(2);
    await expect(actor.page.locator('#startTournamentBtn')).toBeEnabled();
    expect(dialogs).toEqual([
      'alert: Tournament saved!',
      'alert: Ready for a new tournament!',
    ]);
  };
  const StartAndScoreTheTournament = (tournamentName) => async (actor) => {
    await actor.page.fill('#tournamentName', tournamentName);
    await actor.page.click('#startTournamentBtn');
    await expect(actor.page.locator('.round-header .left')).toHaveText('Round 1');
    await actor.page.locator('.result-overlay-left input').first().fill('10');
    await expect(actor.page.locator('.result-overlay-right input').first()).toHaveValue('14');
  };
  const SelectTheSavedTournament = (tournamentName) => async (actor) => {
    const dropdown = actor.page.locator('#savedTournamentSelect');
    const value = await dropdown.locator('option', { hasText: tournamentName }).getAttribute('value');
    await dropdown.selectOption(value);
  };
  const deleteDialogs = (name) => [
    `confirm: Are you sure you want to delete "${name}"? Your secret sauce will vanish forever!`,
    `alert: Tournament "${name}" deleted!`,
  ];
  const expectTheRunningTournament = async (page, name) => {
    await expect(page.locator('#tournamentTitle')).toHaveText(name);
    await expect(page.locator('#tournamentName')).toHaveValue(name);
    await expect(page.locator('.round-header .left')).toHaveText('Round 1');
    await expect(page.locator('.result-overlay-left input').first()).toHaveValue('10');
    await expect(page.locator('.result-overlay-right input').first()).toHaveValue('14');
    await expect(page.locator('#startTournamentBtn')).toBeDisabled();
  };

  // @verifies REQ-11
  test('R-TOURNAMENT-STORE: Delete removes the saved tournament selected in the list, not the one named in the Tournament Name field', async ({ page }) => {
    const organizer = theOrganizer(page);
    const dialogs = recordDialogs(page);
    // Given "Old Cup" is among the saved tournaments,
    await organizer.attemptsTo(SaveOldCupThenStartANewSetup(dialogs));
    // and a tournament "Other Cup" is running, never saved,
    await organizer.attemptsTo(StartAndScoreTheTournament('Other Cup'));

    // when the Organizer selects "Old Cup" in the list and deletes,
    await organizer.attemptsTo(OpenTheSettings, SelectTheSavedTournament('Old Cup'));
    await page.click('#deleteTournamentBtn');

    // then "Old Cup", as confirmed, is deleted,
    await expect.poll(() => dialogs.length).toBe(4);
    await page.evaluate(() => true); // runs only once the click's handler has returned
    expect(dialogs.slice(2)).toEqual(deleteDialogs('Old Cup'));
    expect(await organizer.asksFor(SavedTournamentNames)).toEqual([]);
    await expect(page.locator('#savedTournamentSelect option')).toHaveCount(0);
    // and "Other Cup", which was not deleted, runs on as it was.
    await expectTheRunningTournament(page, 'Other Cup');
  });

  // @verifies REQ-11
  test('R-TOURNAMENT-STORE: Deleting another saved tournament keeps the running tournament and its save', async ({ page }) => {
    const organizer = theOrganizer(page);
    const dialogs = recordDialogs(page);
    // Given "Old Cup" is among the saved tournaments,
    await organizer.attemptsTo(SaveOldCupThenStartANewSetup(dialogs));
    // and a tournament "Running Cup" is running, saved too,
    await organizer.attemptsTo(StartAndScoreTheTournament('Running Cup'));
    await page.click('#saveTournamentBtn');
    await expect.poll(() => dialogs.length).toBe(3);
    expect(dialogs[2]).toBe('alert: Tournament saved!');

    // when the Organizer selects "Old Cup" in the list and deletes,
    await organizer.attemptsTo(OpenTheSettings, SelectTheSavedTournament('Old Cup'));
    await page.click('#deleteTournamentBtn');

    // then only "Old Cup" is deleted,
    await expect.poll(() => dialogs.length).toBe(5);
    await page.evaluate(() => true); // runs only once the click's handler has returned
    expect(dialogs.slice(3)).toEqual(deleteDialogs('Old Cup'));
    expect(await organizer.asksFor(SavedTournamentNames)).toEqual(['Running Cup']);
    await expect(page.locator('#savedTournamentSelect option')).toHaveCount(1);
    await expect(page.locator('#savedTournamentSelect option')).toContainText('Running Cup');
    // and "Running Cup" is not reset: it runs on as it was, stored as started.
    await expectTheRunningTournament(page, 'Running Cup');
    const stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), STATE_KEY);
    expect(stored.tournamentStarted).toBe(true);
    expect(stored.tournamentName).toBe('Running Cup');
  });

  // @verifies REQ-11
  test('R-TOURNAMENT-STORE: Deleting the running tournament\'s own save resets the running tournament', async ({ page }) => {
    const organizer = theOrganizer(page);
    const dialogs = recordDialogs(page);
    // Given "Old Cup" is among the saved tournaments,
    await organizer.attemptsTo(SaveOldCupThenStartANewSetup(dialogs));
    // and a tournament "Running Cup" is running, saved too,
    await organizer.attemptsTo(StartAndScoreTheTournament('Running Cup'));
    await page.click('#saveTournamentBtn');
    await expect.poll(() => dialogs.length).toBe(3);

    // when the Organizer selects "Running Cup" in the list and deletes,
    await organizer.attemptsTo(OpenTheSettings, SelectTheSavedTournament('Running Cup'));
    await page.click('#deleteTournamentBtn');

    // then "Running Cup" is deleted, and "Old Cup" kept,
    await expect.poll(() => dialogs.length).toBe(5);
    await page.evaluate(() => true); // runs only once the click's handler has returned
    expect(dialogs.slice(3)).toEqual(deleteDialogs('Running Cup'));
    expect(await organizer.asksFor(SavedTournamentNames)).toEqual(['Old Cup']);
    // and the running tournament is reset to a setup, stored as not started.
    await expect(page.locator('#startTournamentBtn')).toBeEnabled();
    await expect(page.locator('#tournamentContainer .round')).toHaveCount(0);
    await expect(page.locator('#toggleSettingsBtn')).toBeHidden();
    const stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), STATE_KEY);
    expect(stored.tournamentStarted).toBe(false);
  });

  // AB#118 binding pass: a setup is not a tournament that has started, so no
  // save is its own: Delete never resets it, whatever it is named.
  // @verifies REQ-11
  test('R-TOURNAMENT-STORE: Deleting a saved tournament leaves a setup that has not started as it is, drafts and all', async ({ page }) => {
    const organizer = theOrganizer(page);
    const dialogs = recordDialogs(page);
    // Given "Old Cup" is among the saved tournaments,
    await organizer.attemptsTo(SaveOldCupThenStartANewSetup(dialogs));
    // and a setup not yet started, named "Old Cup" like the save, with a draft in it,
    await page.fill('#tournamentName', 'Old Cup');
    await page.selectOption('#globalTotalPoints', '32');
    await organizer.attemptsTo(NameAPlayer(0, 'Draft Player'));

    // when the Organizer selects "Old Cup" in the list and deletes,
    await organizer.attemptsTo(SelectTheSavedTournament('Old Cup'));
    await page.click('#deleteTournamentBtn');

    // then "Old Cup" is deleted,
    await expect.poll(() => dialogs.length).toBe(4);
    await page.evaluate(() => true); // runs only once the click's handler has returned
    expect(dialogs.slice(2)).toEqual(deleteDialogs('Old Cup'));
    expect(await organizer.asksFor(SavedTournamentNames)).toEqual([]);
    // and the setup is not reset: its drafts stay, and it has not started.
    await expect(page.locator('#tournamentName')).toHaveValue('Old Cup');
    await expect(page.locator('#globalTotalPoints')).toHaveValue('32');
    await expect(page.locator('#playerInput_0')).toHaveValue('Draft Player');
    await expect(page.locator('#startTournamentBtn')).toBeEnabled();
    await expect(page.locator('#tournamentContainer .round')).toHaveCount(0);
  });

  // @verifies REQ-11
  test('R-TOURNAMENT-STORE: Starting anew offers to keep the current tournament', async ({ page }) => {
    const organizer = theOrganizer(page);
    const dialogMessages = [];
    // New Tournament asks in an in-page dialog (AB#109), not a native one: no
    // native dialog is seen before the Organizer answers it.
    page.on('dialog', async (dialog) => {
      dialogMessages.push(dialog.message());
      await dialog.dismiss();
    });

    // Given a tournament in progress.
    await organizer.attemptsTo(StartTheTournament('Autumn Cup'));
    await expect(page.locator('.round-header .left')).toHaveText('Round 1');

    // When the Organizer starts a new tournament.
    await page.click('#newTournamentBtn');

    // Then the Organizer shall be offered to save the current tournament before it is cleared.
    const offer = theNewTournamentOffer(page);
    await expect(offer).toBeVisible();
    await expect(offer.getByRole('button', { name: SAVE_AND_START_NEW, exact: true })).toBeVisible();
    await expect(page.locator('.round-header .left')).toHaveText('Round 1');
    expect(dialogMessages).toEqual([]);
  });
});

// AB#109: New Tournament on a tournament in progress asks what becomes of it,
// in an in-page dialog with three choices. Only the two that start anew clear
// it; "Keep playing" (and Escape, and a click outside the dialog) changes
// nothing. Native dialogs are recorded as "<type>: <message>": a confirm is
// dismissed (the Organizer who reads Cancel as "abort"), an alert accepted.
test.describe('R-TOURNAMENT-STORE: New Tournament asks what becomes of the tournament in progress', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
  });

  const recordNativeDialogs = (page) => {
    const dialogs = [];
    page.on('dialog', (dialog) => {
      dialogs.push(`${dialog.type()}: ${dialog.message()}`);
      if (dialog.type() === 'confirm') dialog.dismiss(); else dialog.accept();
    });
    return dialogs;
  };
  const StartAndScoreAutumnCup = async (actor) => {
    await actor.page.fill('#tournamentName', 'Autumn Cup');
    await actor.page.click('#startTournamentBtn');
    await expect(actor.page.locator('.round-header .left')).toHaveText('Round 1');
    await actor.page.locator('.result-overlay-left input').first().fill('10');
    await expect(actor.page.locator('.result-overlay-right input').first()).toHaveValue('14');
  };
  const storedState = (page) => page.evaluate((key) => localStorage.getItem(key), STATE_KEY);
  // "Autumn Cup" runs on as it was: on screen, in the stored state, and unsaved.
  const expectAutumnCupPlaysOn = async (page, organizer, stateBefore) => {
    await expect(page.locator('#tournamentTitle')).toHaveText('Autumn Cup');
    await expect(page.locator('#tournamentName')).toHaveValue('Autumn Cup');
    await expect(page.locator('.round-header .left')).toHaveText('Round 1');
    await expect(page.locator('.result-overlay-left input').first()).toHaveValue('10');
    await expect(page.locator('.result-overlay-right input').first()).toHaveValue('14');
    await expect(page.locator('#startTournamentBtn')).toBeDisabled();
    expect(await storedState(page)).toBe(stateBefore);
    expect(await organizer.asksFor(SavedTournamentNames)).toEqual([]);
  };
  // A fresh setup: the name cleared, Start usable, no round, stored as not started.
  const expectAFreshSetup = async (page) => {
    await expect(page.locator('#tournamentName')).toHaveValue('');
    await expect(page.locator('#tournamentTitle')).toHaveText('Tournament Title');
    await expect(page.locator('#startTournamentBtn')).toBeEnabled();
    await expect(page.locator('#tournamentContainer .round')).toHaveCount(0);
    const stored = JSON.parse(await storedState(page));
    expect(stored.tournamentStarted).toBe(false);
    expect(stored.tournamentName).toBe('');
  };

  // @verifies REQ-11
  test('R-TOURNAMENT-STORE: Starting anew can be declined: Keep playing changes nothing', async ({ page }) => {
    const organizer = theOrganizer(page);
    const dialogs = recordNativeDialogs(page);
    // Given "Autumn Cup" in progress, a score recorded, never saved,
    await organizer.attemptsTo(StartAndScoreAutumnCup);
    const stateBefore = await storedState(page);

    // when the Organizer clicks New Tournament,
    await page.click('#newTournamentBtn');

    // then the three choices are offered, the safe one, Keep playing, focused,
    const offer = theNewTournamentOffer(page);
    await expect(offer).toBeVisible();
    await expect(offer.getByRole('button')).toHaveText([SAVE_AND_START_NEW, DISCARD_AND_START_NEW, KEEP_PLAYING]);
    await expect(offer.getByRole('button', { name: KEEP_PLAYING, exact: true })).toBeFocused();

    // and when the Organizer chooses Keep playing,
    await offer.getByRole('button', { name: KEEP_PLAYING, exact: true }).click();

    // the offer closes, focus is back on New Tournament,
    await expect(offer).toBeHidden();
    await expect(page.locator('#newTournamentBtn')).toBeFocused();
    // and nothing is reset or saved: "Autumn Cup" plays on as it was,
    await expectAutumnCupPlaysOn(page, organizer, stateBefore);
    // with no native dialog on the way.
    expect(dialogs).toEqual([]);
  });

  // @verifies REQ-11
  test('R-TOURNAMENT-STORE: A second Enter on New Tournament keeps playing: nothing is cleared', async ({ page }) => {
    const organizer = theOrganizer(page);
    const dialogs = recordNativeDialogs(page);
    // Given "Autumn Cup" in progress, a score recorded, never saved,
    await organizer.attemptsTo(StartAndScoreAutumnCup);
    const stateBefore = await storedState(page);

    // when the Organizer activates New Tournament from the keyboard and presses Enter again,
    await page.locator('#newTournamentBtn').focus();
    await page.keyboard.press('Enter');
    await expect(theNewTournamentOffer(page)).toBeVisible();
    await page.keyboard.press('Enter');

    // then the second Enter chose Keep playing: the offer closes and nothing changes,
    await expect(theNewTournamentOffer(page)).toBeHidden();
    await expectAutumnCupPlaysOn(page, organizer, stateBefore);
    expect(dialogs).toEqual([]);
  });

  // @verifies REQ-11
  test('R-TOURNAMENT-STORE: A double click on New Tournament whose second click lands on Discard and start new clears nothing', async ({ page }) => {
    const organizer = theOrganizer(page);
    const dialogs = recordNativeDialogs(page);
    const offer = theNewTournamentOffer(page);
    // Given "Autumn Cup" in progress, a score recorded, never saved,
    await organizer.attemptsTo(StartAndScoreAutumnCup);
    // and the offer drawn so that its Discard button lies exactly where New
    // Tournament is, as on a small landscape phone (measured once open, then
    // placed there),
    await page.click('#newTournamentBtn');
    await expect(offer).toBeVisible();
    const offset = await page.evaluate(() => {
      const dialog = document.getElementById('newTournamentOffer').getBoundingClientRect();
      const button = document.getElementById('newTournamentOfferDiscard').getBoundingClientRect();
      return { x: button.left + button.width / 2 - dialog.left, y: button.top + button.height / 2 - dialog.top };
    });
    await offer.getByRole('button', { name: KEEP_PLAYING, exact: true }).click();
    await expect(offer).toBeHidden();
    const box = await page.locator('#newTournamentBtn').boundingBox();
    const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await page.addStyleTag({ content:
      `#newTournamentOffer { margin: 0; inset: auto; left: ${point.x - offset.x}px; top: ${point.y - offset.y}px; }` });
    const stateBefore = await storedState(page);

    // when the Organizer double-clicks New Tournament,
    await page.mouse.dblclick(point.x, point.y);

    // then the second click, which lands on Discard and start new, discards
    // nothing: the offer stays open over the tournament,
    await expect(offer).toBeVisible();
    expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y).id, point)).toBe('newTournamentOfferDiscard');
    // with the focus on Keep playing, not on the Discard button the press may
    // have focused, so a following Enter keeps playing too,
    await expect(offer.getByRole('button', { name: KEEP_PLAYING, exact: true })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(offer).toBeHidden();
    // and "Autumn Cup" plays on as it was, with no native dialog on the way.
    await expectAutumnCupPlaysOn(page, organizer, stateBefore);
    expect(dialogs).toEqual([]);
  });

  // @verifies REQ-11
  test('R-TOURNAMENT-STORE: Escape, or a click outside the offer, keeps playing too', async ({ page }) => {
    const organizer = theOrganizer(page);
    const dialogs = recordNativeDialogs(page);
    // Given "Autumn Cup" in progress, a score recorded, never saved,
    await organizer.attemptsTo(StartAndScoreAutumnCup);
    const stateBefore = await storedState(page);
    const offer = theNewTournamentOffer(page);

    // when the Organizer clicks New Tournament and presses Escape,
    await page.click('#newTournamentBtn');
    await expect(offer).toBeVisible();
    await page.keyboard.press('Escape');

    // then the offer closes and nothing changes,
    await expect(offer).toBeHidden();
    await expect(page.locator('#newTournamentBtn')).toBeFocused();
    await expectAutumnCupPlaysOn(page, organizer, stateBefore);

    // and when the Organizer opens it again, clicks inside it off its buttons
    // (which keeps it open), then clicks outside it,
    await page.click('#newTournamentBtn');
    await expect(offer).toBeVisible();
    const box = await offer.boundingBox();
    await page.mouse.click(box.x + 4, box.y + 4);
    await expect(offer).toBeVisible();
    await page.mouse.click(2, 2);

    // then it closes, and nothing changes either,
    await expect(offer).toBeHidden();
    await expectAutumnCupPlaysOn(page, organizer, stateBefore);
    // with no native dialog on the way.
    expect(dialogs).toEqual([]);
  });

  // @verifies REQ-11
  test('R-TOURNAMENT-STORE: Save and start new saves the tournament in progress, then clears it for a new setup', async ({ page }) => {
    const organizer = theOrganizer(page);
    const dialogs = recordNativeDialogs(page);
    // Given "Autumn Cup" in progress, a score recorded, never saved,
    await organizer.attemptsTo(StartAndScoreAutumnCup);

    // when the Organizer clicks New Tournament and chooses Save and start new,
    await startANewTournament(page, SAVE_AND_START_NEW);

    // then "Autumn Cup" is saved, and the app is ready for a new tournament,
    await expect.poll(() => dialogs.length).toBe(2);
    expect(dialogs).toEqual(['alert: Tournament saved!', 'alert: Ready for a new tournament!']);
    expect(await organizer.asksFor(SavedTournamentNames)).toEqual(['Autumn Cup']);
    await expectAFreshSetup(page);

    // and loading "Autumn Cup" brings it back, its score and all.
    await organizer.attemptsTo(LoadTheTournamentNamed('Autumn Cup'));
    await expect(page.locator('#tournamentTitle')).toHaveText('Autumn Cup');
    await expect(page.locator('.result-overlay-left input').first()).toHaveValue('10');
  });

  // @verifies REQ-11
  test('R-TOURNAMENT-STORE: Discard and start new clears the tournament in progress without saving it', async ({ page }) => {
    const organizer = theOrganizer(page);
    const dialogs = recordNativeDialogs(page);
    // Given "Autumn Cup" in progress, a score recorded, never saved,
    await organizer.attemptsTo(StartAndScoreAutumnCup);

    // when the Organizer clicks New Tournament and chooses Discard and start new,
    await startANewTournament(page, DISCARD_AND_START_NEW);

    // then the app is ready for a new tournament, and "Autumn Cup" is not saved.
    await expect.poll(() => dialogs.length).toBe(1);
    expect(dialogs).toEqual(['alert: Ready for a new tournament!']);
    await expectAFreshSetup(page);
    expect(await organizer.asksFor(SavedTournamentNames)).toEqual([]);
    await expect(page.locator('#savedTournamentSelect option')).toHaveCount(0);
  });
});
