// tests/site_variants.spec.js
//
// Every site variant under web/sites/ loads its assets without a failed request.
// A variant that does not ship one of the four site assets uses the default
// variant's file instead. The expected source of each asset is read from the
// folders on disk, so a variant folder and the app's list of what it ships cannot
// drift apart unnoticed. These tests pin site-variant asset hygiene, not a
// product Requirement.
const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');

const SITES_DIR = path.join(__dirname, '..', 'web', 'sites');
const SITE_ASSETS = ['bg.jpg', 'courts.css', 'courts.js', 'logo.png'];

const variants = fs.readdirSync(SITES_DIR, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();

// The path an asset must be served from: the variant's own file when its folder
// holds one, otherwise the default variant's.
const expectedAssetPath = (site, file) => {
  const owner = fs.existsSync(path.join(SITES_DIR, site, file)) ? site : 'default';
  return `/sites/${owner}/${file}`;
};

test('The default variant ships every site asset', () => {
  // It is the fallback for every other variant, so it may not lack any.
  for (const file of SITE_ASSETS) {
    expect(fs.existsSync(path.join(SITES_DIR, 'default', file)), file).toBe(true);
  }
});

test('The shipped site variants are default, libro and was', () => {
  // A new folder is covered by the per-variant test below automatically; this
  // keeps the set the suite proves visible.
  expect(variants).toEqual(['default', 'libro', 'was']);
});

for (const site of variants) {
  test(`The ${site} site variant loads every site asset without a failed request`, async ({ page }) => {
    // The status of every site asset response, and every failed site request.
    const statuses = new Map();
    const failures = [];
    page.on('response', (response) => {
      const { pathname } = new URL(response.url());
      if (!pathname.startsWith('/sites/')) return;
      statuses.set(pathname, response.status());
      if (response.status() >= 400) failures.push(`HTTP ${response.status()}: ${pathname}`);
    });
    page.on('requestfailed', (request) => {
      const { pathname } = new URL(request.url());
      if (pathname.startsWith('/sites/')) failures.push(`request failed: ${pathname}`);
    });

    // Given the app is opened for the site variant,
    await page.goto(`/?site=${site}`);

    // Then each site asset is requested from the variant's own file or, where
    // the variant ships none, from the default variant's:
    // the logo,
    const logo = page.locator('#siteLogo');
    expect(await logo.evaluate((img) => new URL(img.src).pathname))
      .toBe(expectedAssetPath(site, 'logo.png'));
    // the court styles,
    const stylesheet = page.locator('link[rel="stylesheet"][href*="sites/"]');
    await expect(stylesheet).toHaveCount(1);
    expect(await stylesheet.evaluate((link) => new URL(link.href).pathname))
      .toBe(expectedAssetPath(site, 'courts.css'));
    // the site's default court names,
    const courtNames = page.locator('script[src*="sites/"]');
    await expect(courtNames).toHaveCount(1);
    expect(await courtNames.evaluate((script) => new URL(script.src).pathname))
      .toBe(expectedAssetPath(site, 'courts.js'));
    // and the background image.
    const background = await page.evaluate(() => document.body.style.backgroundImage);
    const backgroundUrl = /^url\(["']?(.*?)["']?\)$/.exec(background);
    expect(backgroundUrl, background).not.toBeNull();
    expect(new URL(backgroundUrl[1], page.url()).pathname).toBe(expectedAssetPath(site, 'bg.jpg'));

    // And every one of them is served. (A stylesheet answered with a 404 still
    // gets a parsed, empty sheet in every browser, and both shipped court
    // stylesheets are comments only, so the 200 is the observable proof.)
    for (const file of SITE_ASSETS) {
      const assetPath = expectedAssetPath(site, file);
      await expect.poll(() => statuses.get(assetPath), assetPath).toBe(200);
    }

    // The logo is rendered as an image, not a broken one,
    await expect(logo).toBeVisible();
    await expect.poll(() => logo.evaluate((img) => img.complete && img.naturalWidth)).toBeGreaterThan(0);
    // and the court names script has run.
    expect(await page.evaluate(() => Array.isArray(window.siteDefaultCourtNames))).toBe(true);

    // No site asset request failed: not even one that a fallback recovered.
    expect(failures).toEqual([]);
  });
}
