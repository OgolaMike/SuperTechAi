import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronsUpDown, Search, Volume2 } from 'lucide-react';
import type { Asset } from '@/lib/sma';

type Props = {
  assets: Asset[];
  selected: string[];
  onChange: (symbols: string[]) => void;
  soundsEnabled: boolean;
  onToggleSounds: () => void;
};

export function AssetSelector({ assets, selected, onChange, soundsEnabled, onToggleSounds }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [dropdownStyle, setDropdownStyle] = useState<React.CSSProperties>({ visibility: 'hidden' });
  const ref = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return assets;
    return assets.filter((asset) =>
      `${asset.name} ${asset.symbol} ${asset.fullName}`.toLowerCase().includes(term),
    );
  }, [assets, query]);
  const selectedName = assets.find((asset) => asset.symbol === selected[0])?.name ?? selected[0] ?? 'Choose an asset';

  useLayoutEffect(() => {
    if (!open) return;
    const positionDropdown = () => {
      const anchor = ref.current?.getBoundingClientRect();
      if (!anchor) return;
      const padding = 16;
      const width = Math.min(352, window.innerWidth - padding * 2);
      const left = Math.max(padding, Math.min(anchor.right - width, window.innerWidth - width - padding));
      const maxHeight = Math.min(520, window.innerHeight * 0.7);
      const roomBelow = window.innerHeight - anchor.bottom - 12;
      const top = roomBelow >= Math.min(260, maxHeight)
        ? anchor.bottom + 8
        : Math.max(padding, anchor.top - Math.min(maxHeight, anchor.top - padding) - 8);
      setDropdownStyle({
        position: 'fixed',
        top,
        left,
        width,
        maxHeight: Math.max(180, Math.min(maxHeight, window.innerHeight - top - padding)),
        zIndex: 10000,
        visibility: 'visible',
      });
    };
    positionDropdown();
    window.addEventListener('resize', positionDropdown);
    window.addEventListener('scroll', positionDropdown, true);
    return () => {
      window.removeEventListener('resize', positionDropdown);
      window.removeEventListener('scroll', positionDropdown, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDocumentPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (ref.current?.contains(target) || dropdownRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocumentPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocumentPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const toggle = (symbol: string) => {
    if (selected[0] !== symbol) onChange([symbol]);
    setOpen(false);
  };

  return (
    <div ref={ref} className="relative w-full sm:w-auto lg:self-end">
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded-xl border border-line/10 bg-surface/[0.03] px-3 py-2 text-left transition-colors hover:border-line/20 hover:bg-surface/[0.06] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 sm:w-80 sm:flex-none"
          aria-haspopup="listbox"
          aria-expanded={open}
        >
          <span className="min-w-0">
            <span className="block break-words text-sm font-semibold text-ink">{selectedName}</span>
            <span className="block break-words text-xs uppercase tracking-wider text-ink-3">Choose one dashboard asset</span>
          </span>
          <ChevronsUpDown className="h-4 w-4 flex-shrink-0 text-ink-2" />
        </button>
        <button
          type="button"
          onClick={onToggleSounds}
          className={`flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 ${
            soundsEnabled ? 'border-accent/40 bg-accent/10 text-accent' : 'border-line/10 bg-surface/[0.03] text-ink-3 hover:text-ink-2'
          }`}
          aria-label={soundsEnabled ? 'Mute signal sounds' : 'Enable signal sounds'}
          title={soundsEnabled ? 'Signal sounds on' : 'Enable signal sounds'}
        >
          <Volume2 className="h-4 w-4" />
        </button>
      </div>

      {open && createPortal(
        <div ref={dropdownRef} style={dropdownStyle} className="overflow-hidden rounded-xl border border-line/10 bg-canvas/95 p-2 shadow-2xl backdrop-blur-xl">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-1 px-1 text-xs uppercase tracking-wider text-ink-3">
            <span>1 active dashboard asset</span>
            <span>Deriv + Binance Spot markets</span>
          </div>
          <label className="mb-2 flex items-center gap-2 rounded-lg border border-line/10 bg-surface/[0.03] px-2.5 py-2">
            <Search className="h-4 w-4 flex-shrink-0 text-ink-3" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search symbol or market"
              className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-ink-3"
              autoFocus
            />
          </label>
          <div role="listbox" aria-multiselectable="false" className="max-h-[min(20rem,55vh)] overflow-y-auto overscroll-contain">
            {filtered.length > 0 ? filtered.map((asset) => {
              const active = selected[0] === asset.symbol;
              return (
                <button
                  key={asset.symbol}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => toggle(asset.symbol)}
                  className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left transition-colors ${
                    active ? 'bg-accent/10 text-accent' : 'text-ink hover:bg-surface/5'
                  }`}
                >
                  <span className="min-w-0">
                    <span className="block break-words text-sm font-medium">{asset.name}</span>
                    <span className="block break-words text-xs uppercase tracking-wider text-ink-3">{asset.symbol} · {asset.fullName}</span>
                  </span>
                  {active && <Check className="h-4 w-4 flex-shrink-0 text-accent" />}
                </button>
              );
            }) : (
              <p className="px-3 py-5 text-center text-sm text-ink-3">No matching assets. Try another symbol or market name.</p>
            )}
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
// The portal overlay is rendered under document.body to avoid dashboard overflow clipping.
