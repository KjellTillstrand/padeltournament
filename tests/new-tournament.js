// tests/new-tournament.js
// New Tournament, on a tournament in progress, asks what becomes of it (AB#109):
// "Save and start new", "Discard and start new" or "Keep playing". The question
// is an in-page modal dialog, not a native one: page.on('dialog') never sees it,
// so it is answered through its buttons. The native notices that follow
// ("Tournament saved!", "Ready for a new tournament!") are still native alerts.
const { expect } = require('@playwright/test');

const SAVE_AND_START_NEW = 'Save and start new';
const DISCARD_AND_START_NEW = 'Discard and start new';
const KEEP_PLAYING = 'Keep playing';

const theNewTournamentOffer = (page) => page.getByRole('dialog', { name: 'Start a new tournament?' });

// A click on "Discard and start new" is not taken within the app's guard time
// of the offer being shown (the second click of a double one on New Tournament
// must not discard unread): wait it out, as a reader does, polled on the page's
// own performance.now().
async function letTheOfferGuardPass(page) {
  await page.waitForFunction(
    () => performance.now() - newTournamentOfferShownAt >= CONFIRM_ACTIVATION_GUARD_MS, null, { polling: 50 });
}

// Click New Tournament and answer its offer with choice, the name of one of
// its buttons; returns once the offer has closed.
async function startANewTournament(page, choice) {
  await page.click('#newTournamentBtn');
  const offer = theNewTournamentOffer(page);
  await expect(offer).toBeVisible();
  if (choice === DISCARD_AND_START_NEW) await letTheOfferGuardPass(page);
  await offer.getByRole('button', { name: choice, exact: true }).click();
  await expect(offer).toBeHidden();
}

module.exports = {
  SAVE_AND_START_NEW,
  DISCARD_AND_START_NEW,
  KEEP_PLAYING,
  theNewTournamentOffer,
  startANewTournament,
};
