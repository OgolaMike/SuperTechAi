import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Activity, CandlestickChart, Check, ChevronDown, LockKeyhole, Sparkles } from 'lucide-react';

export type ChartStyle =
  | 'candles' | 'hollow' | 'bars' | 'hlc-bars' | 'line' | 'line-markers'
  | 'step-line' | 'area' | 'baseline' | 'hlc-area' | 'columns' | 'high-low' | 'heikin-ashi'
  | 'renko' | 'line-break' | 'kagi' | 'point-figure' | 'range'
  | 'volume-candles' | 'footprint';

type StyleOption = {
  id: ChartStyle;
  label: string;
  detail: string;
  icon: 'candles' | 'bars' | 'line' | 'area' | 'points' | 'blocks';
  available: boolean;
  requirement?: string;
};

const GROUPS: Array<{ label: string; options: StyleOption[] }> = [
  { label: 'Classic', options: [
    { id: 'candles', label: 'Candles', detail: 'Open, high, low and close', icon: 'candles', available: true },
    { id: 'hollow', label: 'Hollow candles', detail: 'Outlined bullish candles', icon: 'candles', available: true },
    { id: 'bars', label: 'Bars (OHLC)', detail: 'Classic open and close ticks', icon: 'bars', available: true },
    { id: 'hlc-bars', label: 'HLC bars', detail: 'High, low and close', icon: 'bars', available: true },
    { id: 'high-low', label: 'High–Low', detail: 'Range-only price bars', icon: 'bars', available: true },
    { id: 'heikin-ashi', label: 'Heikin Ashi', detail: 'Smoothed candle calculations', icon: 'candles', available: true },
  ]},
  { label: 'Line & area', options: [
    { id: 'line', label: 'Line', detail: 'Continuous closing-price line', icon: 'line', available: true },
    { id: 'line-markers', label: 'Line with markers', detail: 'Price line with point markers', icon: 'points', available: true },
    { id: 'step-line', label: 'Step line', detail: 'Stepped closing-price path', icon: 'line', available: true },
    { id: 'area', label: 'Area', detail: 'Filled price area', icon: 'area', available: true },
    { id: 'baseline', label: 'Baseline', detail: 'Area relative to a reference price', icon: 'area', available: true },
    { id: 'hlc-area', label: 'HLC Area', detail: 'High–low range with close trace', icon: 'area', available: true },
    { id: 'columns', label: 'Columns', detail: 'Vertical close-price columns', icon: 'blocks', available: true },
  ]},
  { label: 'Price-based', options: [
    { id: 'renko', label: 'Renko', detail: 'Brick movement filters time noise', icon: 'blocks', available: true },
    { id: 'line-break', label: 'Line Break', detail: 'Three-line reversal method', icon: 'line', available: true },
    { id: 'kagi', label: 'Kagi', detail: 'Reversal-driven price path', icon: 'line', available: true },
    { id: 'point-figure', label: 'Point & Figure', detail: 'X/O price columns', icon: 'blocks', available: true },
    { id: 'range', label: 'Range', detail: 'Requires tick-level price history', icon: 'bars', available: false, requirement: 'Requires tick-level price history to build accurate range bars.' },
  ]},
  { label: 'Data-dependent', options: [
    { id: 'volume-candles', label: 'Volume candles', detail: 'Candle width and intensity reflect volume', icon: 'candles', available: false, requirement: 'Requires reliable per-candle volume data.' },
    { id: 'footprint', label: 'Footprint', detail: 'Bid/ask volume at each price level', icon: 'blocks', available: false, requirement: 'Requires tick-level bid/ask volume data.' },
  ]},
];

function StyleGlyph({ icon, active }: { icon: StyleOption['icon']; active: boolean }) {
  const stroke = active ? '#f5d778' : '#9fb4d0';
  return (
    <svg viewBox="0 0 44 30" className="h-8 w-11 shrink-0" aria-hidden="true">
      {icon === 'candles' && <g stroke={stroke} strokeWidth="1.8"><path d="M8 3V27M22 2V28M36 5V25" /><rect x="4" y="9" width="8" height="9" rx="1" fill={active ? '#d6a943' : '#284a6d'} /><rect x="18" y="6" width="8" height="14" rx="1" fill="none" /><rect x="32" y="12" width="8" height="8" rx="1" fill={active ? '#d6a943' : '#284a6d'} /></g>}
      {icon === 'bars' && <g stroke={stroke} strokeWidth="1.8" strokeLinecap="round"><path d="M9 3V27M23 2V28M37 5V25M4 11H9M18 19H23M32 10H37" /></g>}
      {icon === 'line' && <path d="M3 22L11 15L18 18L27 7L40 11" fill="none" stroke={stroke} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />}
      {icon === 'area' && <path d="M3 22L11 15L18 18L27 7L40 11V27H3Z" fill={active ? 'rgba(214,169,67,.22)' : 'rgba(90,150,210,.18)'} stroke={stroke} strokeWidth="1.8" strokeLinejoin="round" />}
      {icon === 'points' && <g fill={stroke}><path d="M3 22L11 15L18 18L27 7L40 11" fill="none" stroke={stroke} strokeWidth="1.8"/><circle cx="3" cy="22" r="2.5"/><circle cx="11" cy="15" r="2.5"/><circle cx="18" cy="18" r="2.5"/><circle cx="27" cy="7" r="2.5"/><circle cx="40" cy="11" r="2.5"/></g>}
      {icon === 'blocks' && <g fill={active ? 'rgba(214,169,67,.32)' : 'rgba(90,150,210,.24)'} stroke={stroke} strokeWidth="1.4"><rect x="3" y="17" width="8" height="9" rx="1"/><rect x="13" y="10" width="8" height="16" rx="1"/><rect x="23" y="5" width="8" height="21" rx="1"/><rect x="33" y="12" width="8" height="14" rx="1"/></g>}
    </svg>
  );
}

export function ChartStylePicker({ value, onChange }: { value: ChartStyle; onChange: (style: ChartStyle) => void }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const selected = GROUPS.flatMap(group => group.options).find(option => option.id === value) ?? GROUPS[0].options[0];

  useEffect(() => {
    if (!open) return;
    const closeOnOutside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!rootRef.current?.contains(target) && !panelRef.current?.contains(target)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', closeOnOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative z-30">
      <button type="button" onClick={() => setOpen(current => !current)} aria-expanded={open} aria-haspopup="dialog"
        className="group inline-flex h-9 items-center gap-2 rounded-xl border border-amber-300/35 bg-gradient-to-r from-amber-300/[0.14] via-white/[0.055] to-sky-300/[0.09] px-3 text-[11px] font-bold text-amber-100 shadow-[0_0_22px_rgba(212,175,55,.08)] transition-all hover:border-amber-200/65 hover:shadow-[0_0_26px_rgba(56,189,248,.14)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300">
        <CandlestickChart className="h-4 w-4 text-amber-200" />
        <span className="max-w-28 truncate">{selected.label}</span>
        <ChevronDown className={`h-3.5 w-3.5 text-amber-100/70 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && typeof document !== 'undefined' && createPortal(
        <div ref={panelRef} role="dialog" aria-label="Choose chart style" className="fixed inset-x-3 top-20 z-[9999] max-h-[calc(100dvh-6rem)] overflow-y-auto rounded-2xl border border-amber-200/25 bg-[#08111f]/[0.98] p-3 shadow-[0_24px_80px_rgba(0,0,0,.72),0_0_34px_rgba(56,189,248,.10)] backdrop-blur-2xl sm:inset-x-auto sm:right-4 sm:top-24 sm:max-h-[min(72vh,620px)] sm:w-[min(92vw,620px)] sm:p-4">
          <div className="mb-3 flex items-start justify-between gap-3 border-b border-white/10 pb-3">
            <div><div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[.2em] text-amber-200"><Sparkles className="h-3.5 w-3.5" /> Chart studio</div><h3 className="mt-1 text-sm font-bold text-white">Choose your market view</h3><p className="mt-1 text-[10px] leading-relaxed text-slate-400">Your choice is remembered for this timeframe.</p></div>
            <span className="rounded-lg border border-sky-300/20 bg-sky-300/[0.08] px-2 py-1 text-[9px] font-bold tracking-wider text-sky-200">SUPERTECH AI</span>
          </div>
          <div className="space-y-4">
            {GROUPS.map(group => (
              <section key={group.label}>
                <div className="mb-2 px-1 text-[9px] font-black uppercase tracking-[.18em] text-slate-500">{group.label}</div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {group.options.map(option => {
                    const active = value === option.id;
                    return (
                      <button key={option.id} type="button" disabled={!option.available}
                        onClick={() => { onChange(option.id); setOpen(false); }}
                        title={option.requirement}
                        className={`relative flex min-w-0 items-center gap-2 rounded-xl border p-2.5 text-left transition-all ${active ? 'border-amber-200/70 bg-gradient-to-br from-amber-300/[0.16] to-sky-300/[0.09] shadow-[0_0_20px_rgba(212,175,55,.12)]' : option.available ? 'border-white/10 bg-white/[0.035] hover:border-sky-200/35 hover:bg-white/[0.075]' : 'cursor-not-allowed border-white/[0.06] bg-white/[0.015] opacity-45'}`}>
                        <StyleGlyph icon={option.icon} active={active} />
                        <span className="min-w-0 flex-1"><span className="block truncate text-[11px] font-bold text-slate-100">{option.label}</span><span className="mt-0.5 block line-clamp-2 text-[9px] leading-snug text-slate-400">{option.available ? option.detail : option.requirement}</span></span>
                        {active ? <Check className="absolute right-1.5 top-1.5 h-3.5 w-3.5 text-amber-200" /> : !option.available ? <LockKeyhole className="absolute right-1.5 top-1.5 h-3 w-3 text-slate-500" /> : null}
                      </button>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-sky-300/15 bg-sky-300/[0.045] px-3 py-2 text-[9px] leading-relaxed text-slate-400"><Activity className="h-3.5 w-3.5 shrink-0 text-sky-300" /> Renko, Line Break, Kagi and Point & Figure are derived from available OHLC history. Volume Candles, Footprint and Range unlock when the feed supplies the required volume or tick data.</div>
        </div>,
        document.body,
      )}
    </div>
  );
}
