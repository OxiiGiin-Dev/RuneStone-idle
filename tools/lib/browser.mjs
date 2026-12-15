// Shared setup for the headless browser checks.
//   RS_URL             page to test (default: the built dist/index.html over file://; `bun run test:browser` serves it over http)
//   PLAYWRIGHT_MODULE  path to Playwright's index.mjs if it is not installed in node_modules
//   CHROME_PATH        a Chrome/Chromium binary to use instead of Playwright's own download
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright').catch(() => {
  console.error('Playwright is not installed. Run `bun install` and `bunx playwright install chromium`, or set PLAYWRIGHT_MODULE.');
  process.exit(2);
});
export const ROOT = fileURLToPath(new URL('../../', import.meta.url));
export const URL_UNDER_TEST = process.env.RS_URL ?? new URL('../../dist/index.html', import.meta.url).href;
/** A saved game from tools/fixtures (a mid-game character written before several later features existed, so it also exercises migration). */
export const fixture = name => fs.readFileSync(new URL(`../fixtures/${name}.json`, import.meta.url), 'utf8');
export const launch = (args = []) => chromium.launch({ ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ['--no-sandbox', ...args] });
/** The three sizes every layout check runs at, plus a laptop and an ultrawide monitor. */
export const VIEWPORTS = { desktop: [1920, 1080], tablet: [820, 1180], mobile: [390, 844] };
export const EXTRA_VIEWPORTS = { laptop: [1280, 720], 'small-desktop': [1024, 768], ultrawide: [3440, 1440] };
