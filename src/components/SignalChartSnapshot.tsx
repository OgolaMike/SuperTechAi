import { useEffect, useId, useRef, useState } from 'react';
import { formatLocalDate, formatLocalTime, formatLocalTimeWithSeconds } from '@/lib/localTime';
import { Download, Share2, ZoomIn, ZoomOut } from 'lucide-react';
import type { Candle } from '@/lib/deriv';
import type { SignalLevels } from '@/lib/signals';
import type { BreakRetestSetup } from '@/lib/breakRetest';
type ChartSignalLevels = Pick<SignalLevels, 'entry' | 'stopLoss' | 'tp1' | 'tp2' | 'tp3'> & Partial<Pick<SignalLevels, 'mean' | 'deviation'>>;

type Props = {
  candles: Candle[];
  levels?: ChartSignalLevels;
  signalEpoch?: number;
  direction?: 'BUY' | 'SELL';
  timeframe: string;
  granularity?: number;
  digits: number;
  assetName: string;
  symbol: string;
  anchorId: string;
  livePrice?: number;
  breakRetestSetup?: BreakRetestSetup;
};

const WIDTH = 1440;
const HEIGHT = 760;
const PAD = { top: 30, right: 116, bottom: 48, left: 24 };
const SMA_PERIOD = 20;
const VISIBLE_CANDLES = 60;
const MIN_ZOOM = 1;
const MAX_ZOOM = 4;
const ZOOM_STEP = 0.5;
// Keep a small projection area after the newest live candle, like TradingView.
const RIGHT_CANDLE_SPACE = 7;

function rolling(values: number[], index: number) {
  if (index < SMA_PERIOD - 1) return null;
  const window = values.slice(index - SMA_PERIOD + 1, index + 1);
  const mean = window.reduce((sum, value) => sum + value, 0) / SMA_PERIOD;
  const variance = window.reduce((sum, value) => sum + (value - mean) ** 2, 0) / SMA_PERIOD;
  const deviation = Math.sqrt(variance);
  return { mean, upper: mean + deviation * 2.5, lower: mean - deviation * 2.5 };
}

function timeLabel(epoch: number, granularity: number) {
  const date = new Date(epoch * 1000);
  return granularity >= 86400
    ? formatLocalDate(date)
    : granularity < 60 ? formatLocalTimeWithSeconds(date) : formatLocalTime(date);
}

export function SignalChartSnapshot({ candles, levels, signalEpoch, direction, timeframe, granularity = 1800, digits, assetName, symbol, anchorId, livePrice, breakRetestSetup }: Props) {
  const gradientId = `signal-cloud-${useId().replace(/:/g, '')}`;
  const [zoom, setZoom] = useState(MIN_ZOOM);
  const [clockEpoch, setClockEpoch] = useState(() => Math.floor(Date.now() / 1000));
  const chartViewportRef = useRef<HTMLDivElement>(null);
  const chartSvgRef = useRef<SVGSVGElement>(null);
  const [exporting, setExporting] = useState(false);

  const exportChart = async (share: boolean) => {
    const svg = chartSvgRef.current;
    if (!svg || exporting) return;
    setExporting(true);
    try {
      const clone = svg.cloneNode(true) as SVGSVGElement;
      clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      clone.setAttribute('width', String(WIDTH));
      clone.setAttribute('height', String(HEIGHT));
      const serializer = new XMLSerializer();
      const source = serializer.serializeToString(clone);
      const imageUrl = URL.createObjectURL(new Blob([source], { type: 'image/svg+xml;charset=utf-8' }));
      try {
        const image = new Image();
        image.decoding = 'async';
        await new Promise<void>((resolve, reject) => { image.onload = () => resolve(); image.onerror = () => reject(new Error('Chart image could not be prepared.')); image.src = imageUrl; });

        // A spacious two-row export header keeps the signal details readable on phones.
        // Render at 2× resolution so small labels remain crisp when shared or zoomed.
        const HEADER_HEIGHT = 220;
        const OUTPUT_SCALE = 2;
        const canvas = document.createElement('canvas');
        canvas.width = WIDTH * OUTPUT_SCALE;
        canvas.height = (HEIGHT + HEADER_HEIGHT) * OUTPUT_SCALE;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Image export is unavailable on this device.');
        context.scale(OUTPUT_SCALE, OUTPUT_SCALE);
        context.fillStyle = '#060b15';
        context.fillRect(0, 0, WIDTH, HEIGHT + HEADER_HEIGHT);

        const roundedCard = (x: number, y: number, width: number, height: number, accent = '#29415f') => {
          context.beginPath();
          context.roundRect(x, y, width, height, 11);
          context.fillStyle = '#0c1729';
          context.fill();
          context.strokeStyle = accent;
          context.lineWidth = 1;
          context.stroke();
        };
        const drawMeta = (label: string, value: string, x: number, y: number, width: number, height: number, accent: string, fontSize = 17) => {
          roundedCard(x, y, width, height, '#233a59');
          context.fillStyle = '#91a8c5';
          context.font = '700 11px Arial, sans-serif';
          context.fillText(label, x + 13, y + 20);
          let size = fontSize;
          context.font = `700 ${size}px Arial, sans-serif`;
          while (context.measureText(value).width > width - 26 && size > 12) {
            size -= 1;
            context.font = `700 ${size}px Arial, sans-serif`;
          }
          context.fillStyle = accent;
          context.fillText(value, x + 13, y + height - 13);
        };

        const logo = new Image();
        logo.decoding = 'async';
        logo.src = new URL('/supertechai-logo.png', window.location.origin).toString();
        await new Promise<void>((resolve, reject) => { logo.onload = () => resolve(); logo.onerror = () => reject(new Error('Official SuperTech AI logo could not be loaded.')); });
        const logoScale = Math.min(78 / logo.naturalWidth, 78 / logo.naturalHeight);
        context.drawImage(logo, 28, 17, logo.naturalWidth * logoScale, logo.naturalHeight * logoScale);
        context.fillStyle = '#f8fafc';
        context.font = '800 27px Arial, sans-serif';
        context.fillText('SUPERTECH AI', 122, 48);
        context.fillStyle = '#93c5fd';
        context.font = '14px Arial, sans-serif';
        context.fillText('Be part of the AI revolution.', 124, 74);

        const signalDate = signalEpoch == null ? '—' : new Date(signalEpoch * 1000);
        const signalTimeText = signalEpoch == null ? '—' : `${formatLocalDate(signalDate)} · ${granularity < 60 ? formatLocalTimeWithSeconds(signalDate) : formatLocalTime(signalDate)}`;
        drawMeta('ASSET', `${assetName} (${symbol})`, 430, 20, 270, 72, '#f8fafc', 17);
        drawMeta('TIMEFRAME', timeframe, 712, 20, 145, 72, '#bfdbfe', 19);
        drawMeta('DIRECTION', direction ?? '—', 869, 20, 170, 72, direction === 'SELL' ? '#fb7185' : '#4ade80', 19);
        drawMeta('SIGNAL TIME', signalTimeText, 1051, 20, 361, 72, '#f8fafc', 17);

        const priceCards = [
          { label: 'ENTRY PRICE', value: levels?.entry?.toFixed(digits) ?? '—', color: '#bfdbfe' },
          { label: `TAKE PROFIT 1${levels && targetReached(levels.tp1) ? ' ✓' : ''}`, value: levels?.tp1?.toFixed(digits) ?? '—', color: '#4ade80' },
          { label: `TAKE PROFIT 2${levels && targetReached(levels.tp2) ? ' ✓' : ''}`, value: levels?.tp2?.toFixed(digits) ?? '—', color: '#22c55e' },
          { label: `TAKE PROFIT 3${levels && targetReached(levels.tp3) ? ' ✓' : ''}`, value: levels?.tp3?.toFixed(digits) ?? '—', color: '#16a34a' },
          { label: 'STOP LOSS', value: levels?.stopLoss?.toFixed(digits) ?? '—', color: '#fb7185' },
        ];
        const cardGap = 12;
        const cardWidth = (WIDTH - 56 - cardGap * 4) / 5;
        priceCards.forEach((card, index) => {
          drawMeta(card.label, card.value, 28 + index * (cardWidth + cardGap), 108, cardWidth, 82, card.color, 25);
        });

        context.fillStyle = '#1c2d45';
        context.fillRect(0, HEADER_HEIGHT - 1, WIDTH, 1);
        context.drawImage(image, 0, HEADER_HEIGHT, WIDTH, HEIGHT);

        const png = await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not create the chart image.')), 'image/png'));
        const safeSymbol = symbol.replace(/[^a-z0-9_-]/gi, '-');
        const file = new File([png], `SuperTechAI-${safeSymbol}-${timeframe}.png`, { type: 'image/png' });
        if (share && navigator.share && (!navigator.canShare || navigator.canShare({ files: [file] }))) {
          await navigator.share({ title: `SuperTech AI · ${symbol} ${timeframe}`, text: `${direction ?? 'Market'} chart · Entry ${levels?.entry?.toFixed(digits) ?? '—'} · Stop ${levels?.stopLoss?.toFixed(digits) ?? '—'} · Target ${levels?.tp1?.toFixed(digits) ?? '—'}`, files: [file] });
        } else {
          const downloadUrl = URL.createObjectURL(png);
          const link = document.createElement('a');
          link.href = downloadUrl;
          link.download = file.name;
          document.body.appendChild(link);
          link.click();
          link.remove();
          URL.revokeObjectURL(downloadUrl);
        }
      } finally { URL.revokeObjectURL(imageUrl); }
    } catch (error) {
      console.error('SuperTech AI chart export failed', error);
    } finally { setExporting(false); }
  };

  // Retain the full candle history for SMA/BB warm-up; display the latest 60 candles.
  const history = livePrice != null && Number.isFinite(livePrice) && candles.length > 0
    ? candles.map((candle, index) => index === candles.length - 1
      ? { ...candle, close: livePrice, high: Math.max(candle.high, livePrice), low: Math.min(candle.low, livePrice) }
      : candle)
    : candles;
  const historyCloses = history.map((item) => item.close);
  const visibleStart = Math.max(0, history.length - VISIBLE_CANDLES);
  const data = history.slice(visibleStart);
  // Recalculate only the visible candles; the preceding history is used solely for SMA warm-up.
  const stats = data.map((_, index) => rolling(historyCloses, visibleStart + index));

  useEffect(() => {
    const timer = window.setInterval(() => setClockEpoch(Math.floor(Date.now() / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const viewport = chartViewportRef.current;
    if (viewport && zoom > MIN_ZOOM) viewport.scrollLeft = viewport.scrollWidth;
  }, [zoom]);

  if (data.length < 2) {
    return (
      <div className="rounded-xl border border-line/20 bg-surface/[0.03] px-4 py-8 text-center text-xs text-ink-3">
        Chart will appear when enough live candle data is available.
      </div>
    );
  }

  // Keep SMA 20 and Bollinger Dev 2.5 visible on every dashboard chart.
  // Break & Retest zones are independent price-action overlays; they do not
  // replace either indicator.
  const values = data.flatMap((candle, index) => [
    candle.high,
    candle.low,
    stats[index]?.upper ?? candle.high,
    stats[index]?.lower ?? candle.low,
  ]);
  if (levels) values.push(levels.entry, levels.stopLoss, levels.tp1, levels.tp2, levels.tp3);
  if (breakRetestSetup) values.push(breakRetestSetup.zoneLow, breakRetestSetup.zoneHigh);

  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = Math.max(max - min, Math.abs(max) * 0.00001, 0.000001);
  const plotW = (WIDTH - PAD.left - PAD.right) * zoom;
  const svgWidth = PAD.left + plotW + PAD.right;
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const candleSlots = Math.max(data.length - 1, 1) + RIGHT_CANDLE_SPACE;
  const x = (index: number) => PAD.left + (index / candleSlots) * plotW;
  const y = (price: number) => PAD.top + ((max - price) / range) * plotH;
  // Mark the actual first candle that reaches each target after the crossover,
  // but only when that touch is inside the visible chart window.
  const targetTouchMarkers = levels && signalEpoch != null && direction
    ? ([
        { label: 'TP1', value: levels.tp1, color: '#4ade80' },
        { label: 'TP2', value: levels.tp2, color: '#22c55e' },
        { label: 'TP3', value: levels.tp3, color: '#16a34a' },
      ] as const).flatMap((target) => {
        const historyIndex = history.findIndex((candle) =>
          candle.epoch >= signalEpoch &&
          (direction === 'BUY' ? candle.high >= target.value : candle.low <= target.value),
        );
        const visibleIndex = historyIndex - visibleStart;
        return visibleIndex >= 0 && visibleIndex < data.length
          ? [{ ...target, index: visibleIndex }]
          : [];
      })
    : [];
  const candleSpacing = plotW / candleSlots;
  const bodyW = Math.max(5, Math.min(42, candleSpacing * 0.68));

  const linePath = (key: 'mean' | 'upper' | 'lower') => stats
    .map((item, index) => item ? `${index === 0 || !stats[index - 1] ? 'M' : 'L'} ${x(index)} ${y(item[key])}` : '')
    .filter(Boolean)
    .join(' ');

  const bandPoints: Array<[number, number, number] | null> = stats.map((item, index) =>
    item ? [x(index), y(item.upper), y(item.lower)] : null
  );
  const upperPath = bandPoints
    .map((item, index) => item ? `${index === 0 || !bandPoints[index - 1] ? 'M' : 'L'} ${item[0]} ${item[1]}` : '')
    .filter(Boolean)
    .join(' ');
  const lowerPath = bandPoints.slice().reverse().map((item, reverseIndex) => {
    if (!item) return '';
    const index = bandPoints.length - 1 - reverseIndex;
    return `${reverseIndex === 0 || !bandPoints[index + 1] ? 'M' : 'L'} ${item[0]} ${item[2]}`;
  }).filter(Boolean).join(' ');

  // Anchor the signal marker to the interpolated crossover between confirmed candles.
  // Never move an off-screen historical crossover to the first visible candle.
  const signalSegmentIndex = signalEpoch == null ? -1 : data.findIndex((candle, index) =>
    index > 0 && data[index - 1].epoch <= signalEpoch && candle.epoch >= signalEpoch);
  const signalFraction = signalSegmentIndex > 0
    ? (signalEpoch! - data[signalSegmentIndex - 1].epoch) / Math.max(1, data[signalSegmentIndex].epoch - data[signalSegmentIndex - 1].epoch)
    : 0;
  const signalX = signalSegmentIndex > 0 ? x(signalSegmentIndex - 1 + signalFraction) : -1;
  const transitionX = signalX >= 0 ? signalX : x(0);
  const leftRegime = direction === 'BUY' ? '#ef4444' : '#2563eb';
  const rightRegime = direction === 'BUY' ? '#2563eb' : '#ef4444';
  const latest = data[data.length - 1];
  const currentPrice = livePrice ?? latest.close;
  const secondsRemaining = Math.max(0, latest.epoch + granularity - clockEpoch);
  const days = Math.floor(secondsRemaining / 86400);
  const hours = Math.floor((secondsRemaining % 86400) / 3600);
  const minutes = Math.floor((secondsRemaining % 3600) / 60);
  const seconds = secondsRemaining % 60;
  const countdown = `${days > 0 ? `${days}d ` : ''}${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  const latestStats = stats[stats.length - 1];
  const gridPrices = Array.from({ length: 6 }, (_, index) => max - (range * index) / 5);

  // Evaluate target hits from candle history only when exporting. This keeps the
  // saved image a fixed record of what had happened by the moment it was created.
  const targetReached = (target: number) => {
    if (signalEpoch == null || !Number.isFinite(target) || !direction) return false;
    return history.some((candle) => {
      if (candle.epoch < signalEpoch) return false;
      return direction === 'BUY' ? candle.high >= target : candle.low <= target;
    });
  };

  const levelsToDraw = levels ? [
    { label: 'ENTRY', value: levels.entry, color: '#f8fafc', dash: '7 5', width: 1.8 },
    { label: 'STOP LOSS', value: levels.stopLoss, color: '#fb7185', dash: '5 5', width: 1.5 },
    { label: 'TAKE PROFIT 1', value: levels.tp1, color: '#4ade80', dash: '5 5', width: 1.4 },
    { label: 'TAKE PROFIT 2', value: levels.tp2, color: '#22c55e', dash: '5 5', width: 1.4 },
    { label: 'TAKE PROFIT 3', value: levels.tp3, color: '#16a34a', dash: '5 5', width: 1.4 },
  ].filter((level, index, all) =>
    !level.label.startsWith('TAKE PROFIT') ||
    all.findIndex((candidate) => candidate.label.startsWith('TAKE PROFIT') && candidate.value === level.value) === index
  ) : [];
  // Keep nearby price-level tags readable without moving their actual price lines.
  const levelLabelY = new Map<string, number>();
  const sortedLevelLabels = levelsToDraw.map((level) => ({ label: level.label, target: y(level.value) })).sort((a, b) => a.target - b.target);
  const minimumLabelY = PAD.top + 16;
  const maximumLabelY = HEIGHT - PAD.bottom - 14;
  sortedLevelLabels.forEach((item, index) => {
    const previous = index > 0 ? (levelLabelY.get(sortedLevelLabels[index - 1].label) ?? minimumLabelY) : minimumLabelY - 23;
    levelLabelY.set(item.label, Math.max(item.target, previous + 23));
  });
  const lastLabel = sortedLevelLabels[sortedLevelLabels.length - 1];
  if (lastLabel) {
    const overflow = (levelLabelY.get(lastLabel.label) ?? 0) - maximumLabelY;
    if (overflow > 0) sortedLevelLabels.forEach((item) => levelLabelY.set(item.label, (levelLabelY.get(item.label) ?? 0) - overflow));
  }

  return (
    <section id={anchorId} className="scroll-mt-[50vh] overflow-hidden rounded-2xl border border-white/20 bg-[#080d18] text-white shadow-[0_18px_55px_-28px_rgba(0,0,0,.9)]" aria-label={`Premium ${timeframe} market chart`}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#0c1423] px-4 py-3 sm:px-5">
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <span className={`h-2.5 w-2.5 rounded-full ${direction === 'BUY' ? 'bg-blue-400' : direction === 'SELL' ? 'bg-rose-400' : 'bg-cyan-300'} shadow-[0_0_12px_currentColor]`} />
          <span className="text-xs font-bold tracking-[0.16em] text-white">{timeframe} · {direction ? 'MARKET STRUCTURE' : 'LIVE MARKET · NO CROSS SIGNAL'}</span>
          <span className="rounded-md border border-amber-300/30 bg-amber-300/10 px-2 py-1 text-[10px] font-semibold tracking-wide text-amber-200">SMA 20 · BB ±2.5σ</span>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <button type="button" onClick={() => void exportChart(true)} disabled={exporting} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-amber-300/35 bg-amber-300/10 px-2.5 text-[11px] font-semibold text-amber-100 hover:bg-amber-300/20 disabled:opacity-50" aria-label="Share chart image"><Share2 className="h-3.5 w-3.5" />{exporting ? 'Preparing…' : 'Share image'}</button>
          <button type="button" onClick={() => void exportChart(false)} disabled={exporting} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/20 bg-white/[0.04] px-2.5 text-[11px] font-semibold text-slate-200 hover:bg-white/10 disabled:opacity-50" aria-label="Download chart image"><Download className="h-3.5 w-3.5" />Download</button>
          <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-cyan-300/25 bg-cyan-300/10 px-2.5 py-1.5 font-mono text-[11px] font-bold tabular-nums text-cyan-100" aria-label="Live price and current candle countdown">
            <span className="text-cyan-200/70">LIVE</span><span>{currentPrice.toFixed(digits)}</span><span className="text-cyan-200/40">·</span><span className="text-cyan-200/70">CLOSES IN</span><span>{countdown}</span>
          </span>
          <span className="mr-1 text-[10px] tabular-nums text-slate-400">{data.length} candles</span>
          <button type="button" onClick={() => setZoom((current) => Math.max(MIN_ZOOM, current - ZOOM_STEP))} disabled={zoom === MIN_ZOOM} className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/20 bg-white/[0.04] text-slate-200 hover:border-amber-200/60 hover:bg-white/10 disabled:opacity-30" aria-label="Zoom out chart" title="Zoom out chart"><ZoomOut className="h-4 w-4" /></button>
          <span className="min-w-10 text-center text-[10px] tabular-nums text-slate-300">{zoom.toFixed(1)}×</span>
          <button type="button" onClick={() => setZoom((current) => Math.min(MAX_ZOOM, current + ZOOM_STEP))} disabled={zoom === MAX_ZOOM} className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/20 bg-white/[0.04] text-slate-200 hover:border-amber-200/60 hover:bg-white/10 disabled:opacity-30" aria-label="Zoom in chart" title="Zoom in chart"><ZoomIn className="h-4 w-4" /></button>
        </div>
      </div>

      <div ref={chartViewportRef} className="w-full overflow-x-auto overscroll-x-contain touch-auto">
        <svg ref={chartSvgRef} viewBox={`0 0 ${svgWidth} ${HEIGHT}`} role="img" aria-label="Candlestick chart showing SMA 20, Bollinger Dev 2.5 bands, independent Break and Retest price-action zone when available, and trade levels" style={{ width: zoom === 1 ? '100%' : `${svgWidth}px`, minWidth: zoom === 1 ? '720px' : undefined, maxWidth: 'none', height: 'auto', display: 'block' }}>
          <defs>
            <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="#93c5fd" stopOpacity="0.24" />
              <stop offset="50%" stopColor="#bfdbfe" stopOpacity="0.10" />
              <stop offset="100%" stopColor="#60a5fa" stopOpacity="0.20" />
            </linearGradient>
            <linearGradient id={`${gradientId}-left`} x1="0" x2="1" y1="0" y2="0">
              <stop offset="0%" stopColor={leftRegime} stopOpacity="0.42" />
              <stop offset="100%" stopColor={leftRegime} stopOpacity="0.20" />
            </linearGradient>
            <linearGradient id={`${gradientId}-right`} x1="0" x2="1" y1="0" y2="0">
              <stop offset="0%" stopColor={rightRegime} stopOpacity="0.24" />
              <stop offset="100%" stopColor={rightRegime} stopOpacity="0.42" />
            </linearGradient>
          </defs>

          {direction ? <><rect x={PAD.left} y={PAD.top} width={Math.max(0, transitionX - PAD.left)} height={plotH} fill={`url(#${gradientId}-left)`} /><rect x={transitionX} y={PAD.top} width={Math.max(0, svgWidth - PAD.right - transitionX)} height={plotH} fill={`url(#${gradientId}-right)`} /></> : null}

          {gridPrices.map((price, index) => {
            const gy = y(price);
            return <g key={index}>
              <line x1={PAD.left} x2={svgWidth - PAD.right} y1={gy} y2={gy} stroke="#cbd5e1" strokeOpacity="0.16" strokeDasharray="3 7" />
              <text x={svgWidth - PAD.right + 10} y={gy + 4} fill="#cbd5e1" fontSize="13" fontWeight="500">{price.toFixed(digits)}</text>
            </g>;
          })}

          {breakRetestSetup && (() => {
            const startIndex = data.reduce((nearest, candle, index) =>
              Math.abs(candle.epoch - breakRetestSetup.breakEpoch) < Math.abs(data[nearest].epoch - breakRetestSetup.breakEpoch) ? index : nearest, 0);
            const zoneX = x(startIndex);
            const zoneY = y(breakRetestSetup.zoneHigh);
            const zoneHeight = Math.max(2, y(breakRetestSetup.zoneLow) - zoneY);
            return <g>
              <rect x={zoneX} y={zoneY} width={Math.max(0, svgWidth - PAD.right - zoneX)} height={zoneHeight}
                fill="#f59e0b" fillOpacity="0.13" stroke="#fbbf24" strokeWidth="2" strokeDasharray="7 4" />
              <rect x={zoneX + 5} y={Math.max(PAD.top + 2, zoneY - 22)} width="190" height="18" rx="4" fill="#78350f" fillOpacity="0.92" />
              <text x={zoneX + 11} y={Math.max(PAD.top + 15, zoneY - 9)} fill="#fde68a" fontSize="10" fontWeight="800">BREAK & RETEST · PRICE ACTION</text>

            </g>;
          })()}
          {upperPath && lowerPath && <path d={`${upperPath} ${lowerPath.replace(/^M/, 'L')} Z`} fill={`url(#${gradientId})`} />}
          {upperPath && <path d={upperPath} fill="none" stroke="#ef4444" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />}
          {lowerPath && <path d={lowerPath} fill="none" stroke="#2563eb" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />}
          {linePath('mean') && <path d={linePath('mean')} fill="none" stroke="#facc15" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />}

          {levelsToDraw.map((level) => <g key={level.label}>
            <line x1={PAD.left} x2={svgWidth - PAD.right} y1={y(level.value)} y2={y(level.value)} stroke={level.color} strokeWidth={level.width} strokeDasharray={level.dash} strokeOpacity="0.92" />
            <rect x={PAD.left + 8} y={(levelLabelY.get(level.label) ?? y(level.value)) - 13} width={level.label.length * 7.4 + 22} height="21" rx="5" fill="#07111f" fillOpacity="0.96" stroke={level.color} strokeWidth="1.2" />
            <text x={PAD.left + 17} y={(levelLabelY.get(level.label) ?? y(level.value)) + 1} fill={level.color} fontSize="11" fontWeight="800" letterSpacing="0.45">{level.label}</text>
          </g>)}

          {data.map((candle, index) => {
            const up = candle.close >= candle.open;
            const color = up ? '#2563eb' : '#ef4444';
            const top = y(Math.max(candle.open, candle.close));
            const bottom = y(Math.min(candle.open, candle.close));
            const bodyHeight = Math.max(2, bottom - top);
            return <g key={candle.epoch}>
              <line x1={x(index)} x2={x(index)} y1={y(candle.high)} y2={y(candle.low)} stroke={color} strokeWidth="2" />
              <rect x={x(index) - bodyW / 2} y={top} width={bodyW} height={bodyHeight} rx="1.2" fill={color} stroke={up ? '#93c5fd' : '#fda4af'} strokeWidth="0.8" />
            </g>;
          })}

          {targetTouchMarkers.map((marker) => (
            <g key={marker.label} pointerEvents="none">
              <text x={x(marker.index)} y={y(marker.value) - 13} textAnchor="middle"
                fill={marker.color} stroke="#07111f" strokeWidth="2.5" paintOrder="stroke"
                fontSize="23" fontWeight="900">★</text>
              <title>{marker.label} first reached at {timeLabel(data[marker.index].epoch, granularity)}</title>
            </g>
          ))}

          {breakRetestSetup && breakRetestSetup.wickTouches.map((touch) => {                 const index = data.findIndex(candle => candle.epoch === touch.epoch);                 if (index < 0) return null;                 const candle = data[index];                 const bodyHigh = Math.max(candle.open, candle.close);                 const bodyLow = Math.min(candle.open, candle.close);                 const bodyTouched = bodyLow <= breakRetestSetup.zoneHigh && bodyHigh >= breakRetestSetup.zoneLow;                 const markerPrice = touch.low <= breakRetestSetup.zoneHigh && touch.low >= breakRetestSetup.zoneLow                   ? touch.low : touch.high;                 return <g key={touch.epoch}>                   <circle cx={x(index)} cy={y(markerPrice)} r="5.5" fill={bodyTouched ? "#facc15" : "#fb923c"} stroke="#fff7ed" strokeWidth="1.5" />                   <title>{bodyTouched ? "Candle body touched the retest zone" : "Wick-only touch of the retest zone"}</title>                 </g>;               })}

          {signalSegmentIndex > 0 && direction && levels && <g>
            <line x1={transitionX} x2={transitionX} y1={PAD.top} y2={HEIGHT - PAD.bottom} stroke={direction === 'BUY' ? '#93c5fd' : '#fda4af'} strokeWidth="2" strokeDasharray="5 6" />
            <rect x={Math.min(svgWidth - PAD.right - 112, transitionX + 12)} y={Math.max(PAD.top + 8, y(levels.entry) - 42)} width="96" height="27" rx="6" fill={direction === 'BUY' ? '#1d4ed8' : '#be123c'} stroke="#fff" strokeOpacity="0.65" />
            <text x={Math.min(svgWidth - PAD.right - 64, transitionX + 60)} y={Math.max(PAD.top + 26, y(levels.entry) - 24)} textAnchor="middle" fill="#fff" fontSize="12" fontWeight="800">{direction}</text>
            <circle cx={transitionX} cy={y(levels.entry)} r="7" fill={direction === 'BUY' ? '#60a5fa' : '#fb7185'} stroke="#fff" strokeWidth="2" />
          </g>}

          {latestStats && <>
            <rect x={svgWidth - PAD.right + 5} y={Math.max(PAD.top, y(latestStats.upper) - 12)} width="104" height="23" rx="4" fill="#ef4444" />
            <text x={svgWidth - PAD.right + 57} y={Math.max(PAD.top + 16, y(latestStats.upper) + 4)} textAnchor="middle" fill="#fff" fontSize="12" fontWeight="700">{latestStats.upper.toFixed(digits)}</text>
            <rect x={svgWidth - PAD.right + 5} y={Math.max(PAD.top, y(latestStats.mean) - 12)} width="104" height="23" rx="4" fill="#eab308" />
            <text x={svgWidth - PAD.right + 57} y={Math.max(PAD.top + 16, y(latestStats.mean) + 4)} textAnchor="middle" fill="#111827" fontSize="12" fontWeight="700">{latestStats.mean.toFixed(digits)}</text>
            <rect x={svgWidth - PAD.right + 5} y={Math.max(PAD.top, y(latestStats.lower) - 12)} width="104" height="23" rx="4" fill="#2563eb" />
            <text x={svgWidth - PAD.right + 57} y={Math.max(PAD.top + 16, y(latestStats.lower) + 4)} textAnchor="middle" fill="#fff" fontSize="12" fontWeight="700">{latestStats.lower.toFixed(digits)}</text>
          </>}

          <rect x={svgWidth - PAD.right + 5} y={Math.min(HEIGHT - PAD.bottom - 25, Math.max(PAD.top, y(currentPrice) - 12))} width="104" height="24" rx="4" fill="#f8fafc" />
          <text x={svgWidth - PAD.right + 57} y={Math.min(HEIGHT - PAD.bottom - 8, Math.max(PAD.top + 16, y(currentPrice) + 5))} textAnchor="middle" fill="#0f172a" fontSize="12" fontWeight="800">{currentPrice.toFixed(digits)}</text>

          {[0, 1, 2, 3, 4].map((step) => {
            const index = Math.round((data.length - 1) * step / 4);
            return <g key={step}>
              <line x1={x(index)} x2={x(index)} y1={HEIGHT - PAD.bottom} y2={HEIGHT - PAD.bottom + 5} stroke="#94a3b8" strokeOpacity="0.6" />
              <text x={x(index)} y={HEIGHT - 14} textAnchor="middle" fill="#94a3b8" fontSize="12">{timeLabel(data[index].epoch, granularity)}</text>
            </g>;
          })}
          <text x={PAD.left + 2} y={HEIGHT - 14} fill="#cbd5e1" fontSize="10" fontWeight="700" letterSpacing="1.4">SUPERTECH AI · MARKET INTELLIGENCE</text>
        </svg>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2 border-t border-white/10 bg-[#0c1423] px-4 py-3 text-[10px] text-slate-300 sm:px-5">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <span className="flex items-center gap-2"><i className="h-1 w-5 rounded-full bg-rose-500" /> Upper Dev 2.5</span>
          <span className="flex items-center gap-2"><i className="h-1 w-5 rounded-full bg-yellow-400" /> SMA 20</span>
          <span className="flex items-center gap-2"><i className="h-1 w-5 rounded-full bg-blue-500" /> Lower Dev 2.5</span>
          {breakRetestSetup && <span className="flex items-center gap-2"><i className="h-2.5 w-5 rounded-sm border border-amber-300 bg-amber-400/30" /> Break & Retest zone</span>}
          <span className="flex items-center gap-2"><i className="h-2 w-2 rounded-sm bg-blue-500" /> Bullish candle</span>
          <span className="flex items-center gap-2"><i className="h-2 w-2 rounded-sm bg-rose-500" /> Bearish candle</span>
        </div>
        <span className="min-w-0 break-words whitespace-normal font-semibold tracking-[0.08em] text-amber-200/90" title={`${assetName} (${symbol})`}>{assetName} <span className="text-white/60">·</span> {symbol}</span>
      </div>
    </section>
  );
}
