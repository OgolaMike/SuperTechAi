import { useEffect, useRef, useState } from 'react';
import type { SignalView } from '@/lib/signals';
import { toRecordRow, upsertSignalRecords } from '@/lib/signalRecords';
import { trackAutomationCandidates } from '@/lib/independentApi';

export type SyncState = { error: string | null; version: number };

export function useSignalRecordSync(views: SignalView[], loaded: boolean): SyncState {
  const [state, setState] = useState<SyncState>({ error: null, version: 0 });
  const tracked = useRef(new Set<string>());
  const retryAfter = useRef(new Map<string, number>());

  useEffect(() => {
    if (!loaded) return;
    let cancelled = false;
    void upsertSignalRecords(views.map(toRecordRow))
      .then(() => {
        if (!cancelled) setState(previous => ({ error: null, version: previous.version + 1 }));
      })
      .catch((cause: unknown) => {
        if (!cancelled) setState(previous => ({
          error: cause instanceof Error ? cause.message : 'Could not save signal history',
          version: previous.version + 1,
        }));
      });
    return () => { cancelled = true; };
  }, [views, loaded]);

  useEffect(() => {
    if (!loaded || !views.length) return;
    const now = Date.now();
    const candidates = views.filter(view => {
      // Only the latest signal from each timeframe is considered. Historical,
      // manual and signal-only records are never promoted into this ledger.
      if (!Object.prototype.hasOwnProperty.call(view, 'bollingerOpportunity')) return false;
      if (view.granularity < 900 || tracked.current.has(view.key)) return false;
      if ((retryAfter.current.get(view.key) || 0) > now) return false;
      const age = now / 1000 - view.signal.signalEpoch;
      if (age > Math.max(3600, view.granularity * 2) || age < -60) return false;
      const { entry, stopLoss, tp1, tp2, tp3 } = view.signal.levels;
      if (![entry, stopLoss, tp1, tp2, tp3].every(value => Number.isFinite(value) && value > 0)) return false;
      return view.signal.direction === 'BUY'
        ? stopLoss < entry && tp2 > entry
        : stopLoss > entry && tp2 < entry;
    });
    if (!candidates.length) return;
    let cancelled = false;
    void (async () => {
      for (let index = 0; index < candidates.length; index += 50) {
        const batch = candidates.slice(index, index + 50);
        batch.forEach(view => retryAfter.current.set(view.key, Date.now() + 30_000));
        try {
          await trackAutomationCandidates(batch.map(view => ({
            signalKey: view.key,
            symbol: view.symbol,
            assetName: view.assetName,
            timeframe: view.timeframe,
            granularity: view.granularity,
            direction: view.signal.direction,
            signalEpoch: view.signal.signalEpoch,
            entry: view.signal.levels.entry,
            stopLoss: view.signal.levels.stopLoss,
            tp1: view.signal.levels.tp1,
            tp2: view.signal.levels.tp2,
            tp3: view.signal.levels.tp3,
            ...(view.bollingerOpportunity ? {
              bollingerGrade: view.bollingerOpportunity.grade,
              bollingerScore: view.bollingerOpportunity.score,
              bollingerBandwidthPercent: view.bollingerOpportunity.bandwidthPercent,
            } : {}),
          })));
          if (!cancelled) batch.forEach(view => tracked.current.add(view.key));
        } catch {
          if (!cancelled) setState(previous => ({
            error: 'Some eligible automation opportunities could not be synced yet. They will retry automatically.',
            version: previous.version + 1,
          }));
        }
      }
    })();
    return () => { cancelled = true; };
  }, [views, loaded]);

  return state;
}
