// tests/generate-confirmation.js
// Mexicano "Generate next round" asks first (AB#95): a modal confirmation lists
// the scores it locks. These are the steps every spec shares for asking, for
// waiting out the app's activation guard, and for confirming. A click on
// Confirm is not taken within the app's guard time (CONFIRM_ACTIVATION_GUARD_MS)
// of the scores being shown, nor of the last click not taken, so a double click
// on Generate cannot confirm unread. The guard's constant and its stamp
// (generateConfirmationShownAt) are page globals: they are read inside the page.
const { expect } = require('@playwright/test');

const theConfirmation = (page) => page.getByRole('dialog', { name: /^Lock the scores of round \d+\?$/ });
const theConfirmButton = (page) =>
  theConfirmation(page).getByRole('button', { name: 'Confirm and generate', exact: true });

// The app's guard time in ms, read from the page.
const theConfirmGuardMs = (page) => page.evaluate(() => CONFIRM_ACTIVATION_GUARD_MS);

// Click Generate and return once the confirmation shows. force: the click is
// made on a control still aria-disabled by a score entry held (AB#110), which a
// real pointer is not stopped by.
async function askForTheNextRound(page, { force = false } = {}) {
  await page.locator('#generateNextRoundBtn').click({ force });
  await expect(theConfirmation(page)).toBeVisible();
}

// Wait, as a reader does, until a click on Confirm would be taken, polled on the
// page's own performance.now().
async function letTheConfirmGuardPass(page) {
  await page.waitForFunction(
    () => performance.now() - generateConfirmationShownAt >= CONFIRM_ACTIVATION_GUARD_MS, null, { polling: 50 });
}

// Click Confirm and return once the confirmation has closed (without waiting
// the guard out: a caller that has not waited asserts a held-back click itself).
async function clickConfirm(page) {
  await theConfirmButton(page).click();
  await expect(theConfirmation(page)).toBeHidden();
}

// Wait the guard out, then confirm. letTheGuardPass replaces the real-time wait
// where the page clock is paused and time is let pass on it.
async function confirmTheScores(page, { letTheGuardPass = letTheConfirmGuardPass } = {}) {
  await letTheGuardPass(page);
  await clickConfirm(page);
}

// Ask, wait the guard out, confirm.
async function generateTheNextRound(page, { force = false, letTheGuardPass } = {}) {
  await askForTheNextRound(page, { force });
  await confirmTheScores(page, letTheGuardPass ? { letTheGuardPass } : {});
}

module.exports = {
  theConfirmation,
  theConfirmButton,
  theConfirmGuardMs,
  askForTheNextRound,
  letTheConfirmGuardPass,
  clickConfirm,
  confirmTheScores,
  generateTheNextRound,
};
