import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { DashboardView } from '@/components/DashboardView';
import { TradeChallengePanel } from '@/components/TradeChallengePanel';
import { ViewNav, type View } from '@/components/ViewNav';
import { TIMEFRAMES, emptyTfState, type Asset } from '@/lib/sma';
import type { Candle } from '@/lib/deriv';
import type { TimeframeStates } from '@/hooks/useDerivSignals';

const symbol = 'R_25';
const now = Math.floor(Date.now() / 1000);
const weekStart = Math.floor((now + 3 * 86400) / 604800) * 604800 - 3 * 86400;
const price = 1250;

function makeCandles(granularity: number, count: number, start: number): Candle[] {
  return Array.from({ length: count }, (_, index) => {
    const open = price + Math.sin(index / 3) * 4 + index * 0.08;
    const close = open + Math.cos(index / 2) * 2;
    return {
      epoch: start + index * granularity,
      open,
      high: Math.max(open, close) + 1.4,
      low: Math.min(open, close) - 1.2,
      close,
      symbol,
    };
  });
}

const h1Candles = makeCandles(3600, Math.max(24, Math.floor((now - weekStart) / 3600) + 1), weekStart);
const h4Candles = makeCandles(14400, 400, now - 399 * 14400);
const d1Candles = makeCandles(86400, Math.max(2, Math.floor((now - weekStart) / 86400) + 1), weekStart);

function stateFor(label: string, candles: Candle[]) {
  const definition = TIMEFRAMES.find((item) => item.label === label);
  if (!definition) throw new Error('Missing timeframe fixture: ' + label);
  return { ...emptyTfState(definition), candles, chartCandles: candles };
}

const h4State = stateFor('H4', h4Candles);
const fixtureEntry = h4Candles[h4Candles.length - 1].close;
h4State.latestSignal = {
  direction: 'BUY',
  signalEpoch: h4Candles[h4Candles.length - 1].epoch,
  levels: { mean: fixtureEntry - 1, deviation: 1, entry: fixtureEntry, stopLoss: fixtureEntry - 1.5, tp1: fixtureEntry + 1.5, tp2: fixtureEntry + 2.5, tp3: fixtureEntry + 3 },
  outcome: { tp1Epoch: null, tp2Epoch: null, tp3Epoch: null, slEpoch: null, status: 'Open', closed: false },
};
h4State.signals = [h4State.latestSignal];

const statesForAsset = {
  3600: stateFor('H1', h1Candles),
  900: stateFor('M15', []),
  14400: h4State,
  86400: stateFor('D1', d1Candles),
} as unknown as TimeframeStates;

const asset = {
  symbol,
  name: 'Volatility 25 Index',
  fullName: 'Volatility 25 Index',
  digits: 2,
  exchange: 'DERIV',
  market: 'synthetic',
} as Asset;

export function FeatureFixture() {
  const [view, setView] = useState<View>('dashboard');
  return (
    <main className="mx-auto max-w-7xl space-y-5 p-4 text-ink">
      <ViewNav view={view} isAdmin={false} onChange={setView} />
      {view === 'dashboard' && (
        <DashboardView
          selectedSymbols={[symbol]}
          assetMap={new Map([[symbol, asset]])}
          states={{ [symbol]: statesForAsset }}
          prices={{ [symbol]: price + 0.5 }}
          loaded
          soundsEnabled={false}
          unifiedSignals={[]}
          onNavigate={setView}
        />
      )}
      {view === 'trade-challenge' && <TradeChallengePanel memberId="playwright-feature-fixture" />}
    </main>
  );
}


const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Feature fixture root element is missing.');
createRoot(rootElement).render(<FeatureFixture />);
