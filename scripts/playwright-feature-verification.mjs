import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';

const baseUrl = 'http://127.0.0.1:4173';
const server = spawn('npm', ['run', 'dev', '--', '--host', '127.0.0.1', '--port', '4173', '--strictPort'], {
  stdio: 'ignore',
  env: process.env,
});
let browser;

async function waitForServer() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const response = await fetch(baseUrl + '/scripts/feature-fixture.html');
      if (response.ok) return;
    } catch {
      // Vite is still starting.
    }
    await delay(500);
  }
  throw new Error('Vite feature fixture did not start.');
}

async function verifyViewport(name, viewport, challengeSelector) {
  const page = await browser.newPage({ viewport, isMobile: name === 'mobile', hasTouch: name === 'mobile' });
  const errors = [];
  page.on('pageerror', error => { errors.push(error.message); console.error(name + ' pageerror: ' + error.message); });
  page.on('console', message => { if (message.type() === 'error') console.error(name + ' console: ' + message.text()); });
  page.on('response', response => { if (response.status() >= 400) console.error(name + ' HTTP ' + response.status() + ' ' + response.url()); });
  page.on('requestfailed', request => console.error(name + ' request failed: ' + request.url() + ' ' + request.failure()?.errorText));
  await page.route('https://fra.cloud.appwrite.io/**', route => route.fulfill({
    status: 401,
    contentType: 'application/json',
    body: JSON.stringify({ message: 'Fixture has no Appwrite session', code: 401, type: 'general_unauthorized_scope', version: '1' }),
  }));

  try {
    const response = await page.goto(baseUrl + '/scripts/feature-fixture.html', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(2500);
    const fixtureModule = await fetch(baseUrl + '/scripts/feature-fixture.tsx');
    console.log(name + ' fixture HTTP ' + response?.status() + ' title=' + await page.title() + ' moduleHTTP=' + fixtureModule.status + ' moduleStart=' + (await fixtureModule.text()).slice(0, 500) + ' body=' + (await page.locator('body').innerText()).slice(0, 1200));
    await page.getByTestId(challengeSelector).waitFor({ state: 'visible' });
    await page.getByTestId(challengeSelector).click();
    await page.getByRole('heading', { name: 'Challenge Centre', exact: true }).waitFor({ state: 'visible' });
    assert.equal(await page.getByTestId('challenge-card').count(), 11, name + ': expected exactly 11 challenge cards');

    await page.getByTestId('desktop-challenge-centre').waitFor({ state: name === 'desktop' ? 'visible' : 'attached' });
    await page.getByTestId('mobile-challenge-centre').waitFor({ state: name === 'mobile' ? 'visible' : 'attached' });
    await page.goto(baseUrl + '/scripts/feature-fixture.html', { waitUntil: 'domcontentloaded' });
    const chart = page.getByTestId('higher-timeframe-context-candle');
    const status = page.getByTestId('higher-timeframe-candle-status');
    await status.waitFor({ state: 'visible' });
    await chart.waitFor({ state: 'visible' });
    assert.equal(await status.getAttribute('data-context-timeframe'), 'W1', name + ': H4 default must show W1 context');
    assert.equal(await chart.getAttribute('data-context-timeframe'), 'W1', name + ': chart must draw W1 context candle');

    const timeframeButtons = page.locator('[aria-label="Select Volatility 25 Index timeframe"] button');
    const contextCases = [
      ['S1', 'H4'], ['S5', 'H4'], ['S10', 'H4'], ['S15', 'H4'], ['S30', 'H4'],
      ['M1', 'H4'], ['M5', 'H4'], ['M15', 'H4'], ['M30', 'H4'],
      ['H1', 'H4'], ['H2', 'H4'], ['H3', 'H4'],
      ['H4', 'W1'], ['H6', 'D1'], ['H8', 'D1'], ['H12', 'D1'],
      ['D1', 'W1'], ['W1', '1M'], ['1M', '3M'], ['3M', '6M'], ['6M', '12M'],
    ];
    for (const [timeframe, expectedContext] of contextCases) {
      await timeframeButtons.filter({ hasText: new RegExp('^' + timeframe + '
  } finally {
    await page.close();
  }
}

try {
  await waitForServer();
  browser = await chromium.launch({ headless: true });
  await verifyViewport('desktop', { width: 1440, height: 1000 }, 'desktop-challenge-centre');
  await verifyViewport('mobile', { width: 390, height: 844 }, 'mobile-challenge-centre');
} finally {
  if (browser) await browser.close();
  server.kill('SIGTERM');
}
) }).click({ force: true });
      await page.waitForFunction((expected) => {
        const statusNode = document.querySelector('[data-testid="higher-timeframe-candle-status"]');
        const candleNode = document.querySelector('[data-testid="higher-timeframe-context-candle"]');
        return statusNode?.getAttribute('data-context-timeframe') === expected
          && candleNode?.getAttribute('data-context-timeframe') === expected;
      }, expectedContext);
      assert.equal(await page.getByTestId('higher-timeframe-candle-status').getAttribute('data-context-timeframe'), expectedContext, name + ': ' + timeframe + ' status context');
      assert.equal(await page.getByTestId('higher-timeframe-context-candle').getAttribute('data-context-timeframe'), expectedContext, name + ': ' + timeframe + ' drawn context candle');
    }
    await timeframeButtons.filter({ hasText: /^12M$/ }).click({ force: true });
    await page.waitForFunction(() => !document.querySelector('[data-testid="higher-timeframe-candle-status"]')
      && !document.querySelector('[data-testid="higher-timeframe-context-candle"]'));
    assert.equal(await page.getByTestId('higher-timeframe-candle-status').count(), 0, name + ': 12M is the terminal timeframe and must have no extra candle');

    assert.deepEqual(errors, [], name + ': browser runtime errors');
    console.log('PASS ' + name + ': 11 challenge cards; every mapped timeframe context candle is drawn, including H8→D1 and 12M has none.');
  } finally {
    await page.close();
  }
}

try {
  await waitForServer();
  browser = await chromium.launch({ headless: true });
  await verifyViewport('desktop', { width: 1440, height: 1000 }, 'desktop-challenge-centre');
  await verifyViewport('mobile', { width: 390, height: 844 }, 'mobile-challenge-centre');
} finally {
  if (browser) await browser.close();
  server.kill('SIGTERM');
}
