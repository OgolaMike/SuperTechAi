import { useCallback, useEffect, useRef, useState } from 'react';
import type { SuperSignal } from '@/lib/intelligence';
import { fetchIndependentSuperSignalRecords, upsertIndependentSuperSignalRecords } from '@/lib/independentApi';

export type SuperSignalRecord = {
  signal_key: string; symbol: string; asset_name: string; digits: number; direction: 'BUY' | 'SELL';
  signal_epoch: number; entry: number; stop_loss: number; tp1: number; tp2: number; tp3: number;
  band_mean: number; band_deviation: number; daily_bias: string; reads: SuperSignal['reads'];
  explanation: string; grade_percent: number | null; confirmation_timeframe: string | null;
  confirmation_epoch: number | null; status: 'Open' | 'TP1' | 'TP2' | 'TP3' | 'Stopped' | 'Reversed';
  tp1_hit_epoch: number | null; tp2_hit_epoch: number | null; tp3_hit_epoch: number | null;
  sl_hit_epoch: number | null; closed: boolean; created_at: string;
};

const KEY = 'supertech-independent-super-signal-records-v1';
const MAX_RECORDS = 300;
const SYNC_BATCH_SIZE = 50;
const SYNC_RETRY_MS = 10_000;

function toRow(signal: SuperSignal): SuperSignalRecord {
  return {
    signal_key: `${signal.symbol}|900|${signal.signalEpoch}|${signal.direction}`,
    symbol: signal.symbol,
    asset_name: signal.name,
    digits: signal.digits,
    direction: signal.direction,
    signal_epoch: signal.signalEpoch,
    entry: signal.levels.entry,
    stop_loss: signal.levels.stopLoss,
    tp1: signal.levels.tp1,
    tp2: signal.levels.tp2,
    tp3: signal.levels.tp3,
    band_mean: signal.levels.mean,
    band_deviation: signal.levels.deviation,
    daily_bias: signal.dailyBias,
    reads: signal.reads,
    explanation: signal.explanation,
    grade_percent: signal.gradePercent,
    confirmation_timeframe: signal.confirmationTimeframe,
    confirmation_epoch: signal.confirmationEpoch,
    status: 'Open',
    tp1_hit_epoch: null,
    tp2_hit_epoch: null,
    tp3_hit_epoch: null,
    sl_hit_epoch: null,
    closed: false,
    created_at: new Date(signal.signalEpoch * 1000).toISOString(),
  };
}

function readRows(): SuperSignalRecord[] {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(value) ? value as SuperSignalRecord[] : [];
  } catch {
    return [];
  }
}

function mergeRows(remote: SuperSignalRecord[], local: SuperSignalRecord[]): SuperSignalRecord[] {
  return [...new Map([...remote, ...local].map((row) => [row.signal_key, row])).values()]
    .sort((a, b) => b.signal_epoch - a.signal_epoch)
    .slice(0, MAX_RECORDS);
}

export function useSuperSignalRecords(
  signals: SuperSignal[],
  loaded: boolean,
  enabled = true,
) {
  const [records, setRecords] = useState<SuperSignalRecord[]>(readRows);
  const recordsRef = useRef(records);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [historyReady, setHistoryReady] = useState(false);
  const historyReadyRef = useRef(false);
  const seen = useRef(new Set<string>());
  const syncedKeys = useRef(new Set<string>());
  const pendingNewRows = useRef(new Map<string, SuperSignalRecord>());
  const syncInFlight = useRef(false);
  const lastSyncAttemptAt = useRef(0);
  const [refreshKey, setRefreshKey] = useState(0);
  const refresh = useCallback(() => setRefreshKey((value) => value + 1), []);

  // History is only fetched and polled while its panel is open. The dashboard
  // already has the live signal; remote history is not needed for its first view.
  useEffect(() => {
    if (!enabled) {
      historyReadyRef.current = false;
      setHistoryReady(false);
      setLoading(false);
      return;
    }

    let active = true;
    if (!historyReadyRef.current) setLoading(true);

    fetchIndependentSuperSignalRecords()
      .then(({ records: remote }) => {
        if (!active) return;
        const valid = remote.filter((row): row is SuperSignalRecord =>
          Boolean(row && typeof row.signal_key === 'string' && typeof row.signal_epoch === 'number'),
        );
        valid.forEach((row) => {
          syncedKeys.current.add(row.signal_key);
          pendingNewRows.current.delete(row.signal_key);
        });

        const merged = mergeRows(valid, readRows());
        recordsRef.current = merged;
        setRecords(merged);
        try {
          localStorage.setItem(KEY, JSON.stringify(merged));
          setError(null);
        } catch {
          setError('This device could not save signal history');
        }
      })
      .catch(() => {
        if (active) setError('History is saved on this device; cross-device sync is not configured yet');
      })
      .finally(() => {
        if (!active) return;
        historyReadyRef.current = true;
        setHistoryReady(true);
        setLoading(false);
      });

    return () => { active = false; };
  }, [refreshKey, enabled]);

  useEffect(() => {
    if (!enabled) return;
    const timer = window.setInterval(refresh, 10_000);
    return () => window.clearInterval(timer);
  }, [enabled, refresh]);

  // Keep new signals locally without rewriting the same history on every clock tick.
  useEffect(() => {
    if (!loaded || !signals.length) return;

    const byKey = new Map(recordsRef.current.map((row) => [row.signal_key, row]));
    const discovered: SuperSignalRecord[] = [];

    for (const signal of signals) {
      const row = toRow(signal);
      if (seen.current.has(row.signal_key)) continue;
      if (byKey.has(row.signal_key)) {
        seen.current.add(row.signal_key);
        continue;
      }
      byKey.set(row.signal_key, row);
      discovered.push(row);
    }

    if (!discovered.length) return;

    const next = [...byKey.values()]
      .sort((a, b) => b.signal_epoch - a.signal_epoch)
      .slice(0, MAX_RECORDS);

    try {
      localStorage.setItem(KEY, JSON.stringify(next));
      recordsRef.current = next;
      setRecords(next);
      setError(null);
      const retainedKeys = new Set(next.map((row) => row.signal_key));
      discovered.forEach((row) => {
        if (!retainedKeys.has(row.signal_key)) return;
        seen.current.add(row.signal_key);
        pendingNewRows.current.set(row.signal_key, row);
      });
    } catch {
      setError('This device could not save signal history');
    }
  }, [signals, loaded]);

  // Sync only new or locally-missing records. Older local history is reconciled
  // after the user opens the history panel and its remote snapshot has loaded.
  useEffect(() => {
    if (!loaded || syncInFlight.current) return;

    const candidates = enabled && historyReady
      ? records.filter((row) => !syncedKeys.current.has(row.signal_key))
      : [...pendingNewRows.current.values()].filter((row) => !syncedKeys.current.has(row.signal_key));

    if (!candidates.length || Date.now() - lastSyncAttemptAt.current < SYNC_RETRY_MS) return;

    lastSyncAttemptAt.current = Date.now();
    syncInFlight.current = true;

    void (async () => {
      for (let index = 0; index < candidates.length; index += SYNC_BATCH_SIZE) {
        const batch = candidates.slice(index, index + SYNC_BATCH_SIZE);
        await upsertIndependentSuperSignalRecords(batch as unknown as Array<Record<string, unknown>>);
        batch.forEach((row) => {
          syncedKeys.current.add(row.signal_key);
          pendingNewRows.current.delete(row.signal_key);
        });
      }
    })()
      .then(() => setError(null))
      .catch(() => setError('History is saved on this device; cross-device sync is not configured yet'))
      .finally(() => { syncInFlight.current = false; });
  }, [enabled, historyReady, loaded, records, signals, refreshKey]);

  return { records, loading, error, refresh };
}
