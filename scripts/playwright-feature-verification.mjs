import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';

const baseUrl = 'http://127.0.0.1:4173';

async function verifyRotationContract() {
  const [webManifestText, androidManifest, terminalSource, styles, chartExportSource, dashboardSource, signalCardSource, sarHelperSource, liveFeedSource, strategySource, binanceSource, binanceProxySource, cryptoMoversSource, appSource, backtestSource, backtestTerminalSource] = await Promise.all([
    readFile(new URL('../public/manifest.webmanifest', import.meta.url), 'utf8'),
    readFile(new URL('../android-native/app/src/main/AndroidManifest.xml', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/IndependentTradingTerminal.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/index.css', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/SignalChartSnapshot.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/DashboardView.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/SignalCard.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/lib/parabolicSar.ts', import.meta.url), 'utf8'),
    readFile(new URL('../src/hooks/useDerivSignals.ts', import.meta.url), 'utf8'),
    readFile(new URL('../src/lib/sma.ts', import.meta.url), 'utf8'),
    readFile(new URL('../src/lib/binance.ts', import.meta.url), 'utf8'),
    readFile(new URL('../functions/api/market-proxy.ts', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/CryptoMovers.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/App.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/BacktestWorkspace.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/BacktestTradingTerminal.tsx', import.meta.url), 'utf8'),
  ]);
  const webManifest = JSON.parse(webManifestText);
  assert.equal(webManifest.orientation, 'any', 'PWA must allow portrait and landscape rotation');
  assert.match(androidManifest, /android:screenOrientation="fullSensor"/, 'Android app must follow full sensor rotation');
  assert.match(terminalSource, /orientation\.lock\('landscape'\)/, 'Mobile workspace must offer a landscape orientation lock');
  assert.match(terminalSource, /landscape-mode-control/, 'Mobile workspace must expose the landscape control');
  assert.match(styles, /@media \(orientation: landscape\) and \(max-height: 600px\)/, 'Landscape workspace layout rules must be present');
  assert.match(styles, /\.light \.market-chart__toolbar/, 'Chart toolbar must switch to a light surface in light theme');
  assert.match(styles, /--chart-canvas: #f8fafc/, 'Chart SVG must use a light canvas in light theme');
  assert.ok(styles.includes('.light [class*="bg-[#050"]'), 'Dark utility surfaces must be normalized throughout light workspace');
  assert.match(chartExportSource, /if \(card\.hit && index >= 1 && index <= 3\)/, 'Downloaded signal images must mark achieved TP1–TP3 cards');
  assert.match(chartExportSource, /context\.lineWidth = 9/, 'Downloaded hit-target ticks must be large and prominent');
  assert.match(chartExportSource, /context\.shadowBlur = 18/, 'Downloaded hit-target ticks must have a visible glow');
  assert.match(chartExportSource, /data-testid="signal-origin-label"/, 'BUY/SELL label must return at the signal-origin candle');
  assert.match(chartExportSource, /const signalIndex = signalCandleIndex - visibleStart/, 'Signal-origin index must be translated into the visible chart window');
  assert.match(chartExportSource, /anchorPrice = isBuy \? origin\.low : origin\.high/, 'BUY labels must sit below their candle and SELL labels above');
  assert.match(chartExportSource, /const labelGap = 12/, 'Signal labels must leave a 12px gap from the candle wick');
  assert.match(chartExportSource, /labelHalfHeight = 13/, 'Signal label spacing must account for the full label height');
  assert.match(chartExportSource, /y\(anchorPrice\) \+ \(isBuy \? 1 : -1\) \* \(labelGap \+ labelHalfHeight\)/, 'BUY and SELL labels must be offset outward from their respective candle extremes');
  assert.match(chartExportSource, /data-testid="entry-direction-label"/, 'Entry price must retain its separate right-axis direction tag');
  assert.match(chartExportSource, /data-testid="bollinger-direction-zones"/, 'Bollinger signal must drive the coloured chart zones');
  assert.match(chartExportSource, /data-shading-geometry="bollinger"/, 'Bollinger Bands themselves must define the shading geometry');
  assert.match(chartExportSource, /<path d=\{bb35ClipPath\} fill=\{bollingerRegimeColor\} fillOpacity="0\.32" \/>/, 'The complete BB 3.5 envelope must be filled using the active BB direction');
  assert.doesNotMatch(chartExportSource, /sarRegimeSegments|data-shading-geometry="psar"/, 'PSAR must not define or segment the BB background shading');
  assert.match(backtestSource, /import \{ SignalChartSnapshot \} from '@\/components\/SignalChartSnapshot'/, 'Backtest must reuse the production dashboard chart component');
  assert.match(backtestSource, /candles=\{visibleCandles\}/, 'Backtest chart must receive only candles revealed by the replay cursor');
  assert.match(backtestSource, /const visibleCandles = useMemo\(\(\) => loadedCandles\.slice\(0, cursor \+ 1\)/, 'Backtest must keep future candles outside the replay view');
  assert.match(backtestSource, /const start = end - AUTOMATIC_HISTORY_DAYS \* 86400/, 'Backtest must request its historical range automatically');
  assert.doesNotMatch(backtestSource, /type="date"/, 'Backtest must not require manual date selection');
  assert.match(backtestSource, /setCursor\(STRATEGY_PERIOD - 1\)/, 'Replay reset must return to the complete strategy warm-up boundary');
  assert.match(backtestTerminalSource, /epoch < processedEpoch\.current/, 'Moving replay backwards must be detected by the practice terminal');
  assert.match(backtestTerminalSource, /initialBalance: account\.balance/, 'Moving replay backwards must preserve the member virtual account balance');
  assert.match(backtestTerminalSource, /status: 'CLOSED' as const, closedAt: epoch, closePrice: position\.entryPrice/, 'Moving replay backwards must archive open positions without erasing the saved trade history');
  assert.doesNotMatch(backtestSource, /accountActive/, 'Replay controls must not depend on a stale account-active lock');

  assert.doesNotMatch(chartExportSource, /parabolicSarVisible.*bollinger-direction-zones/, 'PSAR visibility must not control Bollinger background shading');
  assert.match(chartExportSource, /direction === 'BUY' \? '#1677ff' : direction === 'SELL' \? '#ff304f'/, 'BUY must shade the full BB envelope blue and SELL red');
  assert.match(chartExportSource, /const \[zoom, setZoom\] = useState\(MAX_ZOOM\)/, 'Signal chart must open at the full 4x width zoom by default');
  assert.match(chartExportSource, /data-horizontal-zoom=\{zoom\} data-vertical-zoom=\{verticalScale\}/, 'Live chart must expose both zoom levels for runtime verification');
  assert.match(chartExportSource, /height: `\$\{HEIGHT\}px`, minHeight: `\$\{HEIGHT\}px`, flex: '0 0 auto'/, 'Chart SVG must retain a fixed visible drawing height at maximum horizontal zoom');
  assert.match(chartExportSource, /min-h-\[620px\].*overflow-x-auto overflow-y-hidden/, 'Chart viewport must reserve its drawing height and scroll horizontally without collapsing');
  assert.match(chartExportSource, /const RIGHT_CANDLE_SPACE = 24/, 'Extra candle must have a wider reserved projection lane');
  assert.match(chartExportSource, /higherCandleX = x\(data\.length - 1\) \+ candleSpacing \* 12/, 'Extra candle must have 4.5 slots of space from the latest regular candle');
  assert.match(chartExportSource, /data-left-spacing-slots="12" data-right-spacing-slots="12"/, 'Extra candle must retain clear space on both sides');
  assert.match(chartExportSource, /const candleGap = Math.min\(4, candleSpacing \* 0\.28\)/, 'Candle slots must preserve a visible gap, scaling only when the chart is extremely dense');
  assert.match(chartExportSource, /const bodyW = Math.max\(0\.35, Math.min\(42, candleSpacing - candleGap\)\)/, 'Width zoom must resize candle bodies while retaining the inter-candle gap');
  assert.match(dashboardSource, /higherCandleOpenByBucket = useRef\(new Map<string, number>\(\)\)/, 'Extra candle opening price must be pinned per timeframe bucket');
  assert.match(dashboardSource, /open: fixedHigherOpen \?\? latestHigher\.open/, 'Extra candle open must remain fixed as live quotes update');
  assert.match(dashboardSource, /close: liveHigherPrice \?\? latestHigher\.close/, 'Only the extra candle close follows the live quote');
  assert.match(dashboardSource, /if \(!h4ByEpoch\.has\(candle\.epoch\)\) h4ByEpoch\.set\(candle\.epoch, candle\)/, 'Derived H4 candles must not overwrite a native H4 opening price');
  assert.match(signalCardSource, /Parabolic SAR · Follow the trend/, 'Signal cards must use Parabolic SAR as follow-the-trend analysis');
  assert.match(signalCardSource, /calculateParabolicSar\(trendCandles\)/, 'Signal-card trend must use the shared chart SAR calculation');
  assert.doesNotMatch(signalCardSource, /BB opportunity|gradeBollingerOpportunity|bollingerGrade/, 'BB opportunity grading must be removed from signal cards');
  assert.match(sarHelperSource, /PARABOLIC_SAR_STEP = 0\.009/, 'Shared SAR step must retain the chart setting');
  assert.match(sarHelperSource, /PARABOLIC_SAR_MAXIMUM = 0\.002/, 'Shared SAR maximum must be 0.0020');
  assert.match(strategySource, /export function evaluateLiveCrossover/, 'SMA360 entry detection must evaluate live prices');
  assert.match(strategySource, /confirmed\.length < SMA_PERIOD/, 'Live crossover must wait for a complete 360-candle baseline');
  assert.match(liveFeedSource, /refreshLiveEntry\(symbol, granularity, next\)/, 'Every live tick must evaluate entry crossings');
  assert.match(liveFeedSource, /for \(const timeframe of LIVE_TIMEFRAMES\)/, 'Live ticks must update all dashboard timeframes');
  assert.match(liveFeedSource, /const existingAsset = next\[assetSymbol\] \?\? emptyTimeframes\(\)/, 'A live crypto candle must create missing chart state');
  assert.match(liveFeedSource, /binanceTradePollTimer = setInterval/, 'Selected Binance assets must have a REST live-feed fallback');
  assert.match(binanceSource, /targetCount = Math\.min\(12000/, 'Binance candle history must support paginated warm-up requests');
  assert.match(binanceSource, /exchangeInfo is a large catalogue and can fail independently/, 'Binance ticker data must remain usable when exchangeInfo is unavailable');
  assert.ok(binanceSource.includes('return (!exchangeSymbols || Boolean(item))'), 'Ticker-only fallback must apply when the Binance exchange metadata request fails');
  assert.ok(binanceSource.includes("ticker.symbol.endsWith('USDT')"), 'Ticker-only fallback must restrict the catalogue to USDT spot symbols');
  assert.match(binanceSource, /fetch\(\`\/api\/market-proxy\?url=\$\{encodeURIComponent\(url\)\}/, 'Binance REST requests must use the same-origin Cloudflare market proxy');
  assert.match(binanceProxySource, /data-api\.binance\.vision/, 'Cloudflare market proxy must allow the official Binance market-data host');
  assert.match(binanceProxySource, /setTimeout\(\(\) => controller\.abort\(\), 20_000\)/, 'Market proxy must allow a bounded window for large Binance catalogue responses');
  assert.match(binanceProxySource, /x-supertech-market-proxy/, 'Market proxy responses must identify the Pages Function route');
  assert.match(cryptoMoversSource, /Binance market catalogue unavailable/, 'Crypto workspace must show a real catalogue failure instead of an endless spinner');
  assert.match(appSource, /catalogueError=\{binanceError \?\? undefined\}/, 'Crypto workspace must receive independent Binance provider diagnostics');
  assert.match(appSource, /binanceError=\{binanceError\}/, 'Dashboard must receive Binance catalogue errors');
  assert.match(appSource, /onRetryBinance=\{retryBinance\}/, 'Dashboard must expose a Binance retry action');
  assert.match(dashboardSource, /Binance market feed unavailable/, 'Dashboard must visibly report Binance catalogue failure');
  assert.match(dashboardSource, /onClick=\{onRetryBinance\}/, 'Dashboard Binance error state must offer retry');
  assert.ok(liveFeedSource.includes('Do not leave the entire workspace in an endless loading state.'), 'An unknown saved symbol must not hold workspace readiness indefinitely');
  assert.match(liveFeedSource, /retryNonce, recompute/, 'Retrying the Binance catalogue must restart the feed effect');

  assert.match(binanceSource, /endTime=\$\{endTime\}/, 'Binance history must page backwards instead of stopping at 1,000 candles');
  assert.match(dashboardSource, /tf\.candles\.length < STRATEGY_PERIOD/, 'Dashboard must distinguish SMA360 warm-up from no crossover');
}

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
    const chartSvg = page.locator('[data-testid="chart-viewport"] svg');
    const chartViewport = page.getByTestId('chart-viewport');
    const heightZoomIn = page.getByRole('button', { name: 'Increase candle height' });
    for (let step = 0; step < 7; step += 1) await heightZoomIn.evaluate((button) => button.click());
    await page.waitForFunction(() => {
      const svg = document.querySelector('[data-testid="chart-viewport"] svg');
      return svg?.getAttribute('data-horizontal-zoom') === '4'
        && svg?.getAttribute('data-vertical-zoom') === '4';
    });
    const maxZoomGeometry = await page.evaluate(() => {
      const viewport = document.querySelector('[data-testid="chart-viewport"]');
      const svg = viewport?.querySelector('svg');
      const rect = svg?.getBoundingClientRect();
      return {
        viewportHeight: viewport?.getBoundingClientRect().height ?? 0,
        svgHeight: rect?.height ?? 0,
        svgWidth: rect?.width ?? 0,
        scrollWidth: viewport?.scrollWidth ?? 0,
        clientWidth: viewport?.clientWidth ?? 0,
      };
    });
    assert.ok(maxZoomGeometry.viewportHeight >= 620, name + ': chart viewport must keep its full drawing height at combined 4x zoom');
    assert.ok(maxZoomGeometry.svgHeight >= 600, name + ': SVG must remain visible at combined 4x zoom');
    assert.ok(maxZoomGeometry.svgWidth > maxZoomGeometry.clientWidth, name + ': 4x width zoom must use the horizontal chart scroller');
    assert.ok(maxZoomGeometry.scrollWidth >= maxZoomGeometry.svgWidth - 2, name + ': horizontal scrolling must contain the full 4x chart');
    assert.equal(await chartSvg.getAttribute('data-horizontal-zoom'), '4');
    assert.equal(await chartSvg.getAttribute('data-vertical-zoom'), '4');
    assert.equal(await status.getAttribute('data-context-timeframe'), 'W1', name + ': H4 default must show W1 context');
    assert.equal(await chart.getAttribute('data-context-timeframe'), 'W1', name + ': chart must draw W1 context candle');

    const sarDots = page.getByTestId('parabolic-sar-dot');
    await sarDots.first().waitFor({ state: 'attached' });
    assert.ok(await sarDots.count() > 0, name + ': Parabolic SAR dots should be rendered');
    const bbZones = page.getByTestId('bollinger-direction-zones');
    await bbZones.waitFor({ state: 'attached' });
    assert.equal(await bbZones.getAttribute('data-shading-geometry'), 'bollinger', name + ': Bollinger Bands themselves must define the shading geometry');
    const sarDotColours = await sarDots.evaluateAll(nodes => [...new Set(nodes.map(node => node.getAttribute('fill')))]);
    assert.ok(sarDotColours.every(colour => colour === '#ef4444' || colour === '#2563eb'), name + ': SAR dots must use red/blue regime colours');
    const regimePaths = bbZones.locator('path');
    assert.ok(await regimePaths.count() > 0, name + ': BB 3.5 envelope shading path should be rendered');
    const shadingDirection = await bbZones.getAttribute('data-bollinger-direction');
    const regimeColours = await regimePaths.evaluateAll(nodes => [...new Set(nodes.map(node => node.getAttribute('fill')))]);
    if (shadingDirection === 'BUY') assert.ok(regimeColours.every(colour => colour === '#1677ff'), name + ': BUY must shade the entire BB envelope blue');
    if (shadingDirection === 'SELL') assert.ok(regimeColours.every(colour => colour === '#ff304f'), name + ': SELL must shade the entire BB envelope red');

    const timeframeButtons = page.locator('[aria-label="Select Volatility 25 Index timeframe"] button');
    const contextCases = [
      ['S1', 'H4'], ['S5', 'H4'], ['S10', 'H4'], ['S15', 'H4'], ['S30', 'H4'],
      ['M1', 'H4'], ['M5', 'H4'], ['M15', 'H4'], ['M30', 'H4'],
      ['H1', 'H4'], ['H2', 'H4'], ['H3', 'H4'],
      ['H4', 'W1'], ['H6', 'D1'], ['H8', 'D1'], ['H12', 'D1'],
      ['D1', 'W1'], ['W1', '1M'], ['1M', '3M'], ['3M', '6M'], ['6M', '12M'],
    ];
    for (const [timeframe, expectedContext] of contextCases) {
      await timeframeButtons.filter({ hasText: new RegExp('^' + timeframe + String.fromCharCode(36)) }).click({ force: true });
      await page.waitForFunction((expected) => {
        const statusNode = document.querySelector('[data-testid="higher-timeframe-candle-status"]');
        const candleNode = document.querySelector('[data-testid="higher-timeframe-context-candle"]');
        return statusNode?.getAttribute('data-context-timeframe') === expected
          && candleNode?.getAttribute('data-context-timeframe') === expected;
      }, expectedContext);
      assert.equal(await page.getByTestId('higher-timeframe-candle-status').getAttribute('data-context-timeframe'), expectedContext, name + ': ' + timeframe + ' status context');
      assert.equal(await page.getByTestId('higher-timeframe-context-candle').getAttribute('data-context-timeframe'), expectedContext, name + ': ' + timeframe + ' drawn context candle');
    }
    await timeframeButtons.filter({ hasText: /^12M/ }).click({ force: true });
    await page.waitForFunction(() => !document.querySelector('[data-testid="higher-timeframe-candle-status"]')
      && !document.querySelector('[data-testid="higher-timeframe-context-candle"]'));
    assert.equal(await page.getByTestId('higher-timeframe-candle-status').count(), 0, name + ': 12M is the terminal timeframe and must have no extra candle');

    await page.setViewportSize({ width: 844, height: 390 });
    assert.equal(await page.evaluate(() => matchMedia('(orientation: landscape)').matches), true, name + ': landscape viewport should be recognised');
    assert.deepEqual(errors, [], name + ': browser runtime errors');
    console.log('PASS ' + name + ': 11 challenge cards; all mapped context candles are drawn, including H8 to D1, and 12M has none.');
  } finally {
    await page.close();
  }
}

try {
  await verifyRotationContract();
  await waitForServer();
  browser = await chromium.launch({ headless: true });
  await verifyViewport('desktop', { width: 1440, height: 1000 }, 'desktop-challenge-centre');
  await verifyViewport('mobile', { width: 390, height: 844 }, 'mobile-challenge-centre');
} finally {
  if (browser) await browser.close();
  server.kill('SIGTERM');
}
