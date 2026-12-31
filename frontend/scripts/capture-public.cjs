/* Capture public pages from a running local frontend and API. */
/* eslint-disable @typescript-eslint/no-require-imports */
const { chromium } = require("@playwright/test");
const { mkdir } = require("node:fs/promises");
const { resolve, dirname } = require("node:path");

const base = process.env.DEP_CAPTURE_URL ?? "http://localhost:3000";
const pages = [
  ["home-public", "/", ".folio-explorer__detail h3"],
  ["catalog-public", "/examinations", ".catalog-exam-card"],
  ["ksr-public", "/examinations/workspaces/KSR", "h1"],
  ["pricing-public", "/subscriptions", ".premium-pricing-card"],
  ["about", "/about", "h1"],
  ["login-public", "/login", "h1"],
  ["register-public", "/register", "h1"],
  ["forgot-password", "/forgot-password", "h1"],
  ["reset-password", "/reset-password", "h1"],
];
const selectedPages = process.env.DEP_CAPTURE_ONLY ? pages.filter(([name]) => name === process.env.DEP_CAPTURE_ONLY) : pages;

(async () => {
  const browser = await chromium.launch();
  try {
    for (const [device, viewport] of [["desktop", { width: 1440, height: 1000 }], ["mobile", { width: 390, height: 844 }]]) {
      const context = await browser.newContext({ viewport, reducedMotion: "reduce" });
      const page = await context.newPage();
      for (const [name, path, ready] of selectedPages) {
        await page.goto(base + path);
        await page.locator(ready).first().waitFor({ timeout: 30_000 });
        await page.evaluate(() => document.fonts.ready);
        await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        if (overflow > 0) throw new Error(`${name} at ${device} overflows by ${overflow}px`);
        const output = resolve(`../docs/screenshots/premium-redesign/after/${name}-${device}.png`);
        await mkdir(dirname(output), { recursive: true });
        await page.screenshot({ path: output, fullPage: true, animations: "disabled" });
        process.stdout.write(`${name} ${device}: captured\n`);
      }
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(error => { process.stderr.write(`${error.message}\n`); process.exitCode = 1; });
