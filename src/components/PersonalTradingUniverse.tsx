import { useEffect, useMemo, useState } from 'react';
import { Bookmark, ChevronDown, ChevronUp, CirclePlus, Compass, Search, Star, Trash2 } from 'lucide-react';
import type { Asset } from '@/lib/sma';

const STORAGE_KEY = 'supertech-my-trading-universe-v1';

function readSymbols(): string[] {
  try {
    const value = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '[]');
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string').slice(0, 30) : [];
  } catch {
    return [];
  }
}

type Props = {
  assets: Asset[];
  selectedSymbol: string;
  onMonitorAsset: (symbol: string) => void;
};

export function PersonalTradingUniverse({ assets, selectedSymbol, onMonitorAsset }: Props) {
  const [savedSymbols, setSavedSymbols] = useState<string[]>(readSymbols);
  const [search, setSearch] = useState('');
  const [exchange, setExchange] = useState('ALL');
  const [showPicker, setShowPicker] = useState(false);
  const availableExchanges = useMemo(() => ['ALL', ...Array.from(new Set(assets.map((asset) => asset.exchange || 'OTHER'))).sort()], [assets]);
  const savedAssets = useMemo(() => savedSymbols.map((symbol) => assets.find((asset) => asset.symbol === symbol)).filter((asset): asset is Asset => Boolean(asset)), [assets, savedSymbols]);
  const filteredAssets = useMemo(() => assets.filter((asset) => {
    const matchesSearch = !search || asset.name.toLowerCase().includes(search.toLowerCase()) || asset.symbol.toLowerCase().includes(search.toLowerCase());
    const matchesExchange = exchange === 'ALL' || (asset.exchange || 'OTHER') === exchange;
    return matchesSearch && matchesExchange && !savedSymbols.includes(asset.symbol);
  }).slice(0, 40), [assets, search, exchange, savedSymbols]);

  useEffect(() => {
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(savedSymbols)); } catch { /* Local-only workspace is best effort. */ }
  }, [savedSymbols]);

  const add = (symbol: string) => setSavedSymbols((current) => current.includes(symbol) || current.length >= 30 ? current : [...current, symbol]);
  const remove = (symbol: string) => setSavedSymbols((current) => current.filter((item) => item !== symbol));
  const move = (symbol: string, direction: -1 | 1) => setSavedSymbols((current) => {
    const index = current.indexOf(symbol);
    const nextIndex = index + direction;
    if (index < 0 || nextIndex < 0 || nextIndex >= current.length) return current;
    const next = [...current];
    [next[index], next[nextIndex]] = [next[nextIndex], next[index]];
    return next;
  });

  return (
    <section className="mt-8 space-y-6" data-testid="personal-trading-universe">
      <header className="relative overflow-hidden rounded-3xl border border-accent/25 bg-gradient-to-br from-accent/[0.14] via-surface/[0.04] to-sky-500/[0.06] p-5 sm:p-7">
        <div className="pointer-events-none absolute -right-12 -top-16 h-48 w-48 rounded-full bg-accent/10 blur-3xl" />
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-accent"><Compass className="h-4 w-4" /> Your markets · your workspace</p>
            <h1 className="mt-2 text-3xl font-black tracking-tight text-ink sm:text-4xl">My Trading Universe</h1>
            <p className="mt-2 max-w-3xl text-sm leading-relaxed text-ink-2">Build a personal collection of the instruments you follow. Arrange your priority markets, find instruments quickly and jump straight into the live chart. Your list is saved on this device.</p>
          </div>
          <div className="rounded-2xl border border-accent/20 bg-canvas/35 px-4 py-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-ink-3">Saved instruments</p>
            <p className="text-3xl font-black tabular-nums text-accent">{savedSymbols.length}<span className="text-sm text-ink-3"> / 30</span></p>
          </div>
        </div>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-black text-ink">My market collection</h2>
          <p className="mt-1 text-xs text-ink-3">Use the arrows to set your preferred order. Select Open chart to make a market active.</p>
        </div>
        <button type="button" onClick={() => setShowPicker((value) => !value)} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-accent px-4 text-xs font-black text-slate-950">
          <CirclePlus className="h-4 w-4" /> {showPicker ? 'Close market picker' : 'Add markets'}
        </button>
      </div>

      {savedAssets.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-accent/30 bg-accent/[0.035] p-8 text-center">
          <Bookmark className="mx-auto h-8 w-8 text-accent" />
          <h3 className="mt-3 text-lg font-black text-ink">Your universe starts here</h3>
          <p className="mx-auto mt-1 max-w-md text-sm text-ink-3">Add the markets you care about. You can keep up to 30 instruments in your personal collection.</p>
          <button type="button" onClick={() => setShowPicker(true)} className="mt-4 rounded-xl border border-accent/30 px-4 py-2.5 text-xs font-bold text-accent">Choose your first markets</button>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {savedAssets.map((asset, index) => (
            <article key={asset.symbol} className={`rounded-2xl border p-4 transition-colors ${selectedSymbol === asset.symbol ? 'border-accent/50 bg-accent/[0.07]' : 'border-line/15 bg-surface/[0.03]'}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-base font-black text-ink">{asset.name}</p>
                  <p className="mt-1 text-xs font-mono text-ink-3">{asset.symbol} · {asset.exchange || 'Market'}</p>
                </div>
                {selectedSymbol === asset.symbol && <span className="rounded-full border border-up/25 bg-up/[0.07] px-2 py-1 text-[10px] font-bold text-up">Active chart</span>}
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => onMonitorAsset(asset.symbol)} className="min-h-10 flex-1 rounded-xl bg-accent px-3 text-xs font-black text-slate-950">Open live chart</button>
                <button type="button" onClick={() => move(asset.symbol, -1)} disabled={index === 0} aria-label={`Move ${asset.name} up`} className="grid h-10 w-10 place-items-center rounded-xl border border-line/15 text-ink-2 disabled:opacity-30"><ChevronUp className="h-4 w-4" /></button>
                <button type="button" onClick={() => move(asset.symbol, 1)} disabled={index === savedAssets.length - 1} aria-label={`Move ${asset.name} down`} className="grid h-10 w-10 place-items-center rounded-xl border border-line/15 text-ink-2 disabled:opacity-30"><ChevronDown className="h-4 w-4" /></button>
                <button type="button" onClick={() => remove(asset.symbol)} aria-label={`Remove ${asset.name}`} className="grid h-10 w-10 place-items-center rounded-xl border border-down/20 text-down"><Trash2 className="h-4 w-4" /></button>
              </div>
            </article>
          ))}
        </div>
      )}

      {showPicker && <section className="rounded-3xl border border-line/15 bg-surface/[0.035] p-4 sm:p-6">
        <div className="flex items-center gap-2"><Search className="h-5 w-5 text-accent" /><h3 className="font-black text-ink">Find instruments</h3></div>
        <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_220px]">
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by market name or symbol" className="min-h-11 rounded-xl border border-line/15 bg-canvas px-3 text-sm text-ink" />
          <select value={exchange} onChange={(event) => setExchange(event.target.value)} className="min-h-11 rounded-xl border border-line/15 bg-canvas px-3 text-sm text-ink">
            {availableExchanges.map((item) => <option key={item} value={item}>{item === 'ALL' ? 'All exchanges' : item}</option>)}
          </select>
        </div>
        <div className="mt-4 max-h-80 space-y-2 overflow-y-auto">
          {filteredAssets.map((asset) => <div key={asset.symbol} className="flex items-center justify-between gap-3 rounded-xl border border-line/10 bg-canvas/25 p-3">
            <div className="min-w-0"><p className="truncate text-sm font-bold text-ink">{asset.name}</p><p className="text-[11px] text-ink-3">{asset.symbol} · {asset.exchange || 'Market'}</p></div>
            <button type="button" onClick={() => add(asset.symbol)} disabled={savedSymbols.length >= 30} className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg border border-accent/25 px-3 text-xs font-bold text-accent disabled:opacity-40"><Star className="h-3.5 w-3.5" /> Add</button>
          </div>)}
          {filteredAssets.length === 0 && <p className="py-6 text-center text-xs text-ink-3">No additional matching instruments found.</p>}
        </div>
        <p className="mt-3 text-[10px] text-ink-3">The instrument catalogue comes from the existing app data. Opening a chart switches the active monitored market; this collection does not imply that every saved market is streaming simultaneously.</p>
      </section>}
      <p className="text-center text-[10px] text-ink-3">Saved locally in this browser on this device. Cloud sync and shared workspaces are not included in this first code-only version.</p>
    </section>
  );
}

export default PersonalTradingUniverse;
