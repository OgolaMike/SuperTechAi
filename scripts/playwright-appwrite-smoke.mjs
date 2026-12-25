import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const baseUrl = (process.env.SUPERTECH_BASE_URL || 'https://main.supertechai.pages.dev').replace(/\/$/, '');
const browser = await chromium.launch({ headless: true });
const failures = [];

async function checkViewport(name, viewport) {
  const page = await browser.newPage({ viewport });
  const pageErrors = [];
  const consoleErrors = [];
  const failedRequests = [];
  const badResponses = [];

  page.on('pageerror', error => pageErrors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('requestfailed', request => {
    const url = new URL(request.url());
    const isAbortedAccountProbe = url.origin === baseUrl
      && url.pathname === '/appwrite/account'
      && request.failure()?.errorText === 'net::ERR_ABORTED';
    // React may cancel the optional signed-out account probe during startup;
    // it is not a failed static asset or a broken public dashboard request.
    if (request.url().startsWith(baseUrl) && !isAbortedAccountProbe) {
      failedRequests.push(request.url() + ' — ' + (request.failure()?.errorText || 'request failed'));
    }
  });
  page.on('response', response => {
    const isExpectedUnauthenticatedAccountCheck = response.status() === 401
      && new URL(response.url()).pathname === '/appwrite/account';
    // A signed-out visitor is expected to receive 401 from the account probe;
    // this is not a failed Pages deployment or broken static asset.
    if (response.url().startsWith(baseUrl) && response.status() >= 400 && !isExpectedUnauthenticatedAccountCheck) {
      badResponses.push(response.status() + ' ' + response.url());
    }
  });

  try {
    const response = await page.goto(baseUrl + '/', { waitUntil: 'load', timeout: 45000 });
    assert.ok(response && response.ok(), name + ': production page returned an unsuccessful HTTP response');
    await page.waitForSelector('#root', { state: 'attached', timeout: 15000 });
    try {
      await page.waitForFunction(() => {
        const root = document.querySelector('#root');
        return Boolean(root && root.childElementCount > 0);
      }, { timeout: 30000 });
    } catch {
      const diagnostics = await page.evaluate(() => ({
        title: document.title,
        rootHtml: document.querySelector('#root')?.innerHTML.slice(0, 1200) ?? null,
        bodyText: document.body.innerText.slice(0, 1200),
        scripts: Array.from(document.scripts).map(script => ({ src: script.src, type: script.type })),
        stylesheets: Array.from(document.querySelectorAll('link[rel="stylesheet"]')).map(link => link.href),
        serviceWorkerController: Boolean(navigator.serviceWorker?.controller),
      }));
      throw new Error(name + ': React did not render within 30 seconds. Browser diagnostics: ' + JSON.stringify({
        ...diagnostics, pageErrors, consoleErrors, failedRequests, badResponses,
      }));
    }

    const title = await page.title();
    assert.match(title, /SuperTech/i, name + ': unexpected document title');

    const rootState = await page.locator('#root').evaluate(element => ({
      children: element.childElementCount,
      width: document.documentElement.scrollWidth,
      viewport: window.innerWidth,
    }));
    assert.ok(rootState.children > 0, name + ': React did not render into #root');
    assert.ok(rootState.width <= rootState.viewport + 2,
      name + ': horizontal page overflow (' + rootState.width + 'px > ' + rootState.viewport + 'px)');
    const loadedStylesheets = await page.locator('link[rel="stylesheet"]').evaluateAll(links =>
      links.filter(link => link.href.startsWith(location.origin + '/assets/') && Boolean(link.sheet)).length,
    );
    assert.ok(loadedStylesheets > 0, name + ': first-party application stylesheet did not load');

    await page.waitForTimeout(1500);
    assert.deepEqual(pageErrors, [], name + ': uncaught browser runtime errors');
    assert.deepEqual(failedRequests, [], name + ': failed first-party requests');
    assert.deepEqual(badResponses, [], name + ': failed first-party HTTP responses');
    console.log('PASS ' + name + ': HTTP ' + response.status() + ', React rendered, no runtime errors, no failed first-party requests, no horizontal overflow.');
  } catch (error) {
    failures.push(name + ': ' + (error instanceof Error ? error.message : String(error)));
  } finally {
    await page.close();
  }
}

try {
  await checkViewport('desktop', { width: 1440, height: 1000 });
  await checkViewport('mobile', { width: 390, height: 844, isMobile: true, hasTouch: true });
} finally {
  await browser.close();
}

if (failures.length) {
  for (const failure of failures) console.error('FAIL ' + failure);
  process.exit(1);
}
console.log('Playwright Appwrite production browser smoke tests passed.');
