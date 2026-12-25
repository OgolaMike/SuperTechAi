import type { SignalStatus, SignalView } from './signals';
import { TIMEFRAMES, ULTRA_FAST_CHART_TIMEFRAMES } from './sma';
import { fetchIndependentSignalRecords, upsertIndependentSignalRecords } from './independentApi';

export type SignalRecordRow = {
  signal_key: string; symbol: string; asset_name: string; timeframe: string; granularity: number;
  digits: number; direction: 'BUY' | 'SELL'; signal_epoch: number; entry: number; stop_loss: number;
  tp1: number; tp2: number; tp3: number; band_mean: number; band_deviation: number;
  tp1_hit_epoch: number | null; tp2_hit_epoch: number | null; tp3_hit_epoch: number | null;
  sl_hit_epoch: number | null; status: SignalStatus; closed: boolean;
};
const STORAGE_KEY = 'supertech-independent-signal-records-v1';
const RECORD_LIMIT = 500;
const SIMPLE_SIGNAL_MIN_GRANULARITY = 1800; // M30 and every higher timeframe.
export function toRecordRow(view: SignalView): SignalRecordRow {
  const { signal } = view;
  return { signal_key:view.key, symbol:view.symbol, asset_name:view.assetName, timeframe:view.timeframe,
    granularity:view.granularity, digits:view.digits, direction:signal.direction, signal_epoch:signal.signalEpoch,
    entry:signal.levels.entry, stop_loss:signal.levels.stopLoss, tp1:signal.levels.tp1, tp2:signal.levels.tp2,
    tp3:signal.levels.tp3, band_mean:signal.levels.mean, band_deviation:signal.levels.deviation,
    tp1_hit_epoch:signal.outcome.tp1Epoch, tp2_hit_epoch:signal.outcome.tp2Epoch,
    tp3_hit_epoch:signal.outcome.tp3Epoch, sl_hit_epoch:signal.outcome.slEpoch,
    status:signal.outcome.status, closed:signal.outcome.closed };
}
function readRows(): SignalRecordRow[] {
  try { const value=JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]'); return Array.isArray(value) ? value as SignalRecordRow[] : []; }
  catch { return []; }
}
export function isSimpleSignalRecordRow(value: unknown): value is SignalRecordRow {
  if (!value || typeof value !== 'object') return false;
  const row = value as Partial<SignalRecordRow>;
  const official = [...TIMEFRAMES, ...ULTRA_FAST_CHART_TIMEFRAMES].find(timeframe => timeframe.label === row.timeframe);
  return typeof row.signal_key === 'string' && typeof row.symbol === 'string' &&
    typeof row.asset_name === 'string' && Boolean(official && official.granularity === row.granularity && official.granularity >= SIMPLE_SIGNAL_MIN_GRANULARITY) &&
    (row.direction === 'BUY' || row.direction === 'SELL') &&
    typeof row.signal_epoch === 'number' && Number.isFinite(row.signal_epoch) &&
    ['Open', 'TP1', 'TP2', 'TP3', 'Stopped'].includes(String(row.status)) &&
    typeof row.closed === 'boolean';
}

async function syncRowsInBatches(rows: SignalRecordRow[]): Promise<void> {
  for (let index = 0; index < rows.length; index += 50) {
    const batch = rows.slice(index, index + 50);
    await upsertIndependentSignalRecords(batch as unknown as Array<Record<string, unknown>>);
  }
}

function cacheRows(rows: SignalRecordRow[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(
    [...new Map(rows.filter(isSimpleSignalRecordRow).map(row => [row.signal_key, row])).values()]
      .sort((a, b) => b.signal_epoch - a.signal_epoch)
      .slice(0, RECORD_LIMIT),
  ));
}

export async function upsertSignalRecords(rows: SignalRecordRow[]): Promise<boolean> {
  const eligibleRows = rows.filter(isSimpleSignalRecordRow);
  const existingRows = readRows().filter(isSimpleSignalRecordRow);
  const byKey = new Map(existingRows.map(row => [row.signal_key, row]));
  const changedRows = eligibleRows.filter(row => {
    const previous = byKey.get(row.signal_key);
    return !previous || JSON.stringify(previous) !== JSON.stringify(row);
  });
  eligibleRows.forEach(row => byKey.set(row.signal_key, row));
  const merged = [...byKey.values()].sort((a, b) => b.signal_epoch - a.signal_epoch).slice(0, RECORD_LIMIT);
  cacheRows(merged);
  // Keep the local cache available offline, and only send changed rows to avoid
  // repeatedly rewriting unchanged history on each market update.
  if (!changedRows.length) return false;
  await syncRowsInBatches(changedRows);
  return true;
}

export async function fetchSignalRecords(): Promise<SignalRecordRow[]> {
  const local = readRows().filter(isSimpleSignalRecordRow);
  // Purge legacy S1–M1 rows from this device's Simple Signals cache.
  cacheRows(local);
  try {
    const response = await fetchIndependentSignalRecords();
    const remote = response.records.filter(isSimpleSignalRecordRow);
    const remoteByKey = new Map(remote.map(row => [row.signal_key, row]));
    const byKey = new Map(remoteByKey);
    local.forEach(row => byKey.set(row.signal_key, row));
    const merged = [...byKey.values()].sort((a, b) => b.signal_epoch - a.signal_epoch).slice(0, RECORD_LIMIT);
    const missingOrChanged = local.filter(row => {
      const saved = remoteByKey.get(row.signal_key);
      return !saved || JSON.stringify(saved) !== JSON.stringify(row);
    });
    if (missingOrChanged.length) await syncRowsInBatches(missingOrChanged);
    cacheRows(merged);
    return merged;
  } catch {
    const official = new Map([...TIMEFRAMES, ...ULTRA_FAST_CHART_TIMEFRAMES].map(timeframe => [timeframe.label, timeframe.granularity]));
    return local.filter(row => official.get(row.timeframe) === row.granularity)
      .sort((a, b) => b.signal_epoch - a.signal_epoch).slice(0, RECORD_LIMIT);
  }
}
