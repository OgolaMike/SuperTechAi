import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { formatLocalDate, formatLocalTime } from '@/lib/localTime';
import { Download, Share2, ZoomIn, ZoomOut } from 'lucide-react';
import { ChartStylePicker, type ChartStyle } from '@/components/ChartStylePicker';
import { transformChartCandles } from '@/lib/chartTransforms';
import type { Candle } from '@/lib/deriv';
import type { SignalLevels } from '@/lib/signals';
import type { BacktestTradeMarker } from '@/components/BacktestTradingTerminal';
import { getLatestBreakRetestZones } from '@/lib/breakRetest';
import { calculateParabolicSar } from '@/lib/parabolicSar';
import { STRATEGY_PERIOD } from '@/lib/sma';
type ChartSignalLevels = Pick<SignalLevels, 'entry' | 'stopLoss' | 'tp1' | 'tp2' | 'tp3'> & Partial<Pick<SignalLevels, 'mean' | 'deviation'>>;

type Props = {
  candles: Candle[];
  breakRetestCandles?: Candle[];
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
  targetHitEpochs?: { tp1?: number | null; tp2?: number | null; tp3?: number | null };
  higherTimeframeCandle?: Candle;
  higherTimeframeLabel?: string;
  tradeMarkers?: BacktestTradeMarker[];
  timeframeOptions?: string[];
  onTimeframeChange?: (timeframe: string) => void;
};

const WIDTH = 1440;
const HEIGHT = 620;
const PAD = { top: 30, right: 116, bottom: 48, left: 24 };
const SMA_PERIOD = STRATEGY_PERIOD;
// Keep the full 1,000-candle window on the live chart.
// Image exports crop to the latest 150 candles inside exportChart only.
const VISIBLE_CANDLES = 1000;
const MIN_ZOOM = 1;
const MAX_ZOOM = 4;
const ZOOM_STEP = 0.5;
// Keep a small projection area after the newest live candle, like TradingView.
// Reserve a wider projection lane around the extra higher-timeframe candle.
const RIGHT_CANDLE_SPACE = 24;

function calendarBucketEpoch(epoch: number, months: number): number {
  const date = new Date(epoch * 1000);
  const monthIndex = date.getUTCFullYear() * 12 + date.getUTCMonth();
  const bucketMonth = Math.floor(monthIndex / months) * months;
  return Math.floor(Date.UTC(Math.floor(bucketMonth / 12), bucketMonth % 12, 1) / 1000);
}

function buildChartContextCandle(source: Candle[], sourceGranularity: number, targetGranularity: number, livePrice?: number): Candle | undefined {
  if (!source.length || sourceGranularity <= 0 || targetGranularity <= sourceGranularity) return undefined;
  const weekOffset = targetGranularity === 604800 ? 3 * 86400 : 0;
  const calendarMonths = targetGranularity === 2678400 ? 1
    : targetGranularity === 7948800 ? 3
    : targetGranularity === 15897600 ? 6
    : targetGranularity === 31622400 ? 12 : undefined;
  // Calendar periods must be aggregated from daily candles; weekly/monthly
  // candles can straddle calendar boundaries and distort OHLC values.
  if (calendarMonths && sourceGranularity !== 86400) return undefined;
  const ordered = [...source].sort((a, b) => a.epoch - b.epoch);
  const currentEpoch = Math.floor(Date.now() / 1000);
  const currentBucket = calendarMonths
    ? calendarBucketEpoch(currentEpoch, calendarMonths)
    : Math.floor((currentEpoch + weekOffset) / targetGranularity) * targetGranularity - weekOffset;
  const bucketForEpoch = (epoch: number) => calendarMonths
    ? calendarBucketEpoch(epoch, calendarMonths)
    : Math.floor((epoch + weekOffset) / targetGranularity) * targetGranularity - weekOffset;
  const grouped = new Map<number, Candle[]>();
  for (const candle of ordered) {
    const bucketEpoch = bucketForEpoch(candle.epoch);
    const bucket = grouped.get(bucketEpoch) ?? [];
    bucket.push(candle);
    grouped.set(bucketEpoch, bucket);
  }
  // Do not turn the last historical bucket into a "live" candle when
  // the feed has not delivered data for the current H4/W1 period.
  const bucket = grouped.get(currentBucket);
  if (!bucket?.length) return undefined;
  const bucketEpoch = currentBucket;
  const latest = bucket[bucket.length - 1];
  const close = livePrice != null && Number.isFinite(livePrice) ? livePrice : latest.close;
  return {
    epoch: bucketEpoch,
    open: bucket[0].open,
    high: Math.max(...bucket.map((item) => item.high), close),
    low: Math.min(...bucket.map((item) => item.low), close),
    close,
    symbol: latest.symbol,
  };
}

function isValidContextCandle(candle: Candle | undefined): candle is Candle {
  if (!candle) return false;
  const values = [candle.epoch, candle.open, candle.high, candle.low, candle.close];
  return values.every(Number.isFinite)
    && candle.high >= Math.max(candle.open, candle.close)
    && candle.low <= Math.min(candle.open, candle.close);
}

function applyLivePrice(candle: Candle, livePrice: number): Candle {
  return {
    ...candle,
    close: livePrice,
    high: Math.max(candle.high, livePrice),
    low: Math.min(candle.low, livePrice),
  };
}

function buildRollingStats(values: number[], startIndex: number, count: number) {
  const result: Array<ReturnType<typeof rollingFromMoments> | null> = Array.from({ length: count }, () => null);
  let sum = 0;
  let sumSquares = 0;
  const center = values[0] ?? 0;
  for (let index = 0; index < values.length; index += 1) {
    const value = values[index] - center;
    sum += value;
    sumSquares += value * value;
    if (index >= SMA_PERIOD) {
      const expired = values[index - SMA_PERIOD] - center;
      sum -= expired;
      sumSquares -= expired * expired;
    }
    if (index < SMA_PERIOD - 1) continue;
    const visibleIndex = index - startIndex;
    if (visibleIndex < 0 || visibleIndex >= count) continue;
    result[visibleIndex] = rollingFromMoments(sum, sumSquares, center);
  }
  return result;
}

function rollingFromMoments(sum: number, sumSquares: number, center: number) {
  const offsetMean = sum / SMA_PERIOD;
  const mean = center + offsetMean;
  const variance = Math.max(0, sumSquares / SMA_PERIOD - offsetMean * offsetMean);
  const deviation = Math.sqrt(variance);
  return { mean, upper25: mean + deviation * 2.5, upper3: mean + deviation * 3, upper35: mean + deviation * 3.5, lower25: mean - deviation * 2.5, lower3: mean - deviation * 3, lower35: mean - deviation * 3.5 };
}

function timeLabel(epoch: number, granularity: number) {
  const date = new Date(epoch * 1000);
  return granularity >= 86400
    ? formatLocalDate(date)
    : formatLocalTime(date);
}

function packRightAxisLabels(labels: Array<{ key: string; y: number }>, minY: number, maxY: number, gap: number): Record<string, number> {
  const ordered = [...labels].sort((a, b) => a.y - b.y);
  if (!ordered.length) return {};
  const positions = ordered.map((item) => Math.max(minY, Math.min(maxY, item.y)));
  for (let index = 1; index < positions.length; index += 1) {
    positions[index] = Math.max(positions[index], positions[index - 1] + gap);
  }
  if (positions[positions.length - 1] > maxY) {
    positions[positions.length - 1] = maxY;
    for (let index = positions.length - 2; index >= 0; index -= 1) {
      positions[index] = Math.min(positions[index], positions[index + 1] - gap);
    }
  }
  return Object.fromEntries(ordered.map((item, index) => [item.key, positions[index]]));
}

export function SignalChartSnapshot({ candles, breakRetestCandles, levels, signalEpoch, direction, timeframe, granularity = 1800, digits, assetName, symbol, anchorId, livePrice, targetHitEpochs, higherTimeframeCandle, higherTimeframeLabel, tradeMarkers = [], timeframeOptions, onTimeframeChange }: Props) {
  const gradientId = `signal-cloud-${useId().replace(/:/g, '')}`;
  // Start at the largest chart-width zoom so candles are comfortably readable on first load.
  const [zoom, setZoom] = useState(MAX_ZOOM);
  const [parabolicSarVisible, setParabolicSarVisible] = useState(true);
  const verticalScaleKey = `supertechai-chart-vertical-scale-v1:${granularity}`;
  const [verticalScale, setVerticalScale] = useState(() => {
    if (typeof window === 'undefined') return 1;
    try {
      const saved = Number(window.localStorage.getItem(verticalScaleKey));
      return Number.isFinite(saved) && saved >= 0.5 && saved <= 4 ? saved : 1;
    } catch { return 1; }
  });
  useEffect(() => {
    try { window.localStorage.setItem(verticalScaleKey, String(verticalScale)); } catch { /* chart remains usable if storage is unavailable */ }
  }, [verticalScaleKey, verticalScale]);
  const styleStorageKey = `supertechai-chart-style-v1:${granularity}`;
  const [chartStyle, setChartStyle] = useState<ChartStyle>(() => {
    if (typeof window === 'undefined') return 'candles';
    let saved: string | null = null;
    try { saved = window.localStorage.getItem(styleStorageKey); } catch { /* storage may be blocked by the browser */ }
    const valid: ChartStyle[] = ['candles', 'hollow', 'bars', 'hlc-bars', 'line', 'line-markers', 'step-line', 'area', 'baseline', 'hlc-area', 'columns', 'high-low', 'heikin-ashi', 'renko', 'line-break', 'kagi', 'point-figure'];
    return valid.includes(saved as ChartStyle) ? saved as ChartStyle : (granularity === 1 || timeframe.toLowerCase() === 's1' ? 'line' : 'candles');
  });
  const [clockEpoch, setClockEpoch] = useState(() => Math.floor(Date.now() / 1000));
  const chartViewportRef = useRef<HTMLDivElement>(null);
  const chartSvgRef = useRef<SVGSVGElement>(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    let saved: string | null = null;
    try { saved = window.localStorage.getItem(styleStorageKey); } catch { /* storage may be blocked by the browser */ }
    const valid: ChartStyle[] = ['candles', 'hollow', 'bars', 'hlc-bars', 'line', 'line-markers', 'step-line', 'area', 'baseline', 'hlc-area', 'columns', 'high-low', 'heikin-ashi', 'renko', 'line-break', 'kagi', 'point-figure'];
    if (saved && valid.includes(saved as ChartStyle)) setChartStyle(saved as ChartStyle);
    else setChartStyle(granularity === 1 || timeframe.toLowerCase() === 's1' ? 'line' : 'candles');
  }, [styleStorageKey, granularity, timeframe]);

  useEffect(() => {
    try { window.localStorage.setItem(styleStorageKey, chartStyle); } catch { /* chart style still works for this session */ }
  }, [styleStorageKey, chartStyle]);

  const exportChart = async (share: boolean) => {
    const svg = chartSvgRef.current;
    if (!svg || exporting) return;
    setExporting(true);
    try {
      const clone = svg.cloneNode(true) as SVGSVGElement;
      clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      clone.setAttribute('width', String(WIDTH));
      clone.setAttribute('height', String(HEIGHT));
      // Keep the live chart untouched. Export the latest 100 candles and retain
      // the full right-side projection lane, including the higher-timeframe candle,
      // countdown, live-price labels and signal annotations.
      const sourceViewBox = svg.viewBox.baseVal;
      const exportCandleCount = Math.min(100, candles.length);
      const exportFirstIndex = Math.max(0, candles.length - exportCandleCount);
      const exportCandleSlots = Math.max(candles.length - 1, 1) + RIGHT_CANDLE_SPACE;
      if (sourceViewBox.width > 0 && candles.length > exportCandleCount) {
        const plotWidth = sourceViewBox.width - PAD.left - PAD.right;
        const cropX = Math.max(0, (exportFirstIndex / exportCandleSlots) * plotWidth);
        // Keep the right edge fixed so the complete projection lane stays visible.
        clone.setAttribute('viewBox', `${cropX} 0 ${sourceViewBox.width - cropX} ${HEIGHT}`);
      }
      const exportedContextCandle = clone.querySelector('[data-testid="higher-timeframe-context-candle"]');
      if (exportedContextCandle) exportedContextCandle.setAttribute('data-exported-context-candle', 'true');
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

        const holidayStart = new Date('2026-12-25T00:00:00+03:00').getTime();
        const holidayEnd = new Date('2027-01-01T00:00:00+03:00').getTime();
        const holidayBranding = Date.now() >= holidayStart && Date.now() < holidayEnd;
        const logo = new Image();
        logo.decoding = 'async';
        logo.src = new URL('/supertechai-logo.png', window.location.origin).toString();
        await new Promise<void>((resolve, reject) => { logo.onload = () => resolve(); logo.onerror = () => reject(new Error('Official SuperTech AI logo could not be loaded.')); });
        const logoScale = Math.min(78 / logo.naturalWidth, 78 / logo.naturalHeight);
        const logoWidth = logo.naturalWidth * logoScale;
        const logoHeight = logo.naturalHeight * logoScale;
        context.drawImage(logo, 28, 17, logoWidth, logoHeight);
        context.fillStyle = '#f8fafc';
        context.font = '800 27px Arial, sans-serif';
        context.fillText('SUPERTECH AI', 122, 48);
        context.fillStyle = '#93c5fd';
        context.font = '14px Arial, sans-serif';
        context.fillText(holidayBranding ? 'Happy Holidays' : 'Be part of the AI revolution.', 124, 74);

        const signalDate = signalEpoch == null ? '—' : new Date(signalEpoch * 1000);
        const signalTimeText = signalEpoch == null ? '—' : `${formatLocalDate(signalDate)} · ${formatLocalTime(signalDate)}`;
        drawMeta('ASSET', `${assetName} (${symbol})`, 430, 20, 270, 72, '#f8fafc', 17);
        drawMeta('TIMEFRAME', timeframe, 712, 20, 145, 72, '#bfdbfe', 19);
        drawMeta('DIRECTION', direction ?? '—', 869, 20, 170, 72, direction === 'SELL' ? '#fb7185' : '#4ade80', 19);
        drawMeta('SIGNAL TIME', signalTimeText, 1051, 20, 361, 72, '#f8fafc', 17);

        const priceCards = [
          { label: 'ENTRY PRICE', value: levels?.entry?.toFixed(digits) ?? '—', hit: false, color: '#bfdbfe' },
          { label: 'TAKE PROFIT 1', value: levels?.tp1?.toFixed(digits) ?? '—', hit: targetHitEpochs?.tp1 != null || (livePrice != null && levels?.tp1 != null && (direction === 'BUY' ? livePrice >= levels.tp1 : direction === 'SELL' ? livePrice <= levels.tp1 : false)), color: '#4ade80' },
          { label: 'TAKE PROFIT 2', value: levels?.tp2?.toFixed(digits) ?? '—', hit: targetHitEpochs?.tp2 != null || (livePrice != null && levels?.tp2 != null && (direction === 'BUY' ? livePrice >= levels.tp2 : direction === 'SELL' ? livePrice <= levels.tp2 : false)), color: '#22c55e' },
          { label: 'TAKE PROFIT 3', value: levels?.tp3?.toFixed(digits) ?? '—', hit: targetHitEpochs?.tp3 != null || (livePrice != null && levels?.tp3 != null && (direction === 'BUY' ? livePrice >= levels.tp3 : direction === 'SELL' ? livePrice <= levels.tp3 : false)), color: '#16a34a' },
          { label: 'STOP LOSS', value: levels?.stopLoss?.toFixed(digits) ?? '—', hit: false, color: '#fb7185' },
        ];
        const cardGap = 12;
        const cardWidth = (WIDTH - 56 - cardGap * 4) / 5;
        priceCards.forEach((card, index) => {
          const cardX = 28 + index * (cardWidth + cardGap);
          drawMeta(card.hit ? `${card.label} · HIT` : card.label, card.value, cardX, 108, cardWidth, 82, card.hit ? '#86efac' : card.color, 25);
          // Put a prominent, unmistakable hit marker in the reserved right side
          // of each achieved TP card in the exported PNG (not only on-screen UI).
          if (card.hit && index >= 1 && index <= 3) {
            const tickX = cardX + cardWidth - 43;
            context.save();
            context.strokeStyle = '#86efac';
            context.lineWidth = 9;
            context.lineCap = 'round';
            context.lineJoin = 'round';
            context.shadowColor = '#22c55e';
            context.shadowBlur = 18;
            context.beginPath();
            context.moveTo(tickX - 16, 153);
            context.lineTo(tickX - 4, 166);
            context.lineTo(tickX + 22, 136);
            context.stroke();
            context.shadowBlur = 0;
            context.strokeStyle = '#dcfce7';
            context.lineWidth = 3;
            context.beginPath();
            context.moveTo(tickX - 16, 153);
            context.lineTo(tickX - 4, 166);
            context.lineTo(tickX + 22, 136);
            context.stroke();
            context.restore();
          }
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

  // Keep the normal live-chart path lightweight: only the visible candles and
  // the 359 preceding closes needed for the rolling SMA/BB window are prepared
  // on each tick. Stateful chart transforms still receive the full live history.
  const hasLivePrice = livePrice != null && Number.isFinite(livePrice) && candles.length > 0;
  const usesStatefulTransform = ['heikin-ashi', 'renko', 'line-break', 'kagi', 'point-figure'].includes(chartStyle);
  // If the selected timeframe has not delivered history yet, retain a valid
  // higher-timeframe candle as a non-rendered layout anchor. This keeps the
  // shared price scale and context candle visible without fabricating LTF bars.
  const contextAnchor = !candles.length && isValidContextCandle(higherTimeframeCandle)
    ? [higherTimeframeCandle]
    : [];
  const history = usesStatefulTransform && hasLivePrice
    ? candles.map((candle, index) => index === candles.length - 1
      ? { ...candle, close: livePrice, high: Math.max(candle.high, livePrice), low: Math.min(candle.low, livePrice) }
      : candle)
    : candles.length ? candles : contextAnchor;
  const chartHistory = useMemo(() => transformChartCandles(history, chartStyle), [history, chartStyle]);
  const signalCandleIndex = signalEpoch == null || !granularity
    ? -1
    : history.findIndex((candle) => candle.epoch === Math.floor(signalEpoch / granularity) * granularity);
  // Render the full live chart history. Image-only candle reduction happens
  // on a detached SVG clone in exportChart, never in the live chart data path.
  const visibleStart = Math.max(0, history.length - VISIBLE_CANDLES);
  const data = useMemo(() => history.slice(visibleStart), [history, visibleStart]);
  // Convert the history-wide signal index into the visible chart's local index.
  const signalIndex = signalCandleIndex - visibleStart;
  if (hasLivePrice && !usesStatefulTransform) {
    const lastIndex = data.length - 1;
    const last = data[lastIndex];
    data[lastIndex] = { ...last, close: livePrice, high: Math.max(last.high, livePrice), low: Math.min(last.low, livePrice) };
  }
  // The context anchor is used only for scale/layout calculations; never draw
  // it as an ordinary selected-timeframe candle.
  const chartData = useMemo(() => {
    if (!candles.length) return [];
    const visibleData = chartHistory.slice(visibleStart);
    if (hasLivePrice && !usesStatefulTransform) {
      const lastIndex = visibleData.length - 1;
      const last = visibleData[lastIndex];
      visibleData[lastIndex] = { ...last, close: livePrice!, high: Math.max(last.high, livePrice!), low: Math.min(last.low, livePrice!) };
    }
    return visibleData;
  }, [candles.length, chartHistory, visibleStart, hasLivePrice, usesStatefulTransform, livePrice]);
  // Detect zones from the original timeframe feed, not chart-adjusted candles.
  // A dashboard chart must only show the break/retest zone that agrees with its active signal.
  // Never let a newer opposite-direction setup override the displayed BUY or SELL.
  const breakRetestZones = getLatestBreakRetestZones(
    breakRetestCandles?.length ? breakRetestCandles : candles,
    granularity,
  ).filter((zone) => !direction || zone.direction === direction).slice(0, 1);
  // SMA/BB values for the visible window need at most 419 closes, not the
  // entire loaded history. Keep the 360-period population calculation.
  const warmupStart = Math.max(0, candles.length - VISIBLE_CANDLES - SMA_PERIOD + 1);
  const visibleCloses = useMemo(() => candles.slice(warmupStart).map((candle, index, values) => {
    const isLatest = index === values.length - 1;
    return isLatest && hasLivePrice ? livePrice! : candle.close;
  }), [candles, warmupStart, hasLivePrice, livePrice]);
  const stats = useMemo(() => buildRollingStats(visibleCloses, visibleStart - warmupStart, data.length), [data.length, visibleCloses, visibleStart, warmupStart]);
  const sarSource = useMemo(() => candles.map((candle, index) => index === candles.length - 1 && hasLivePrice ? { ...candle, close: livePrice!, high: Math.max(candle.high, livePrice!), low: Math.min(candle.low, livePrice!) } : candle), [candles, hasLivePrice, livePrice]);
  const parabolicSar = useMemo(() => calculateParabolicSar(sarSource).slice(visibleStart), [sarSource, visibleStart]);

  useEffect(() => {
    const timer = window.setInterval(() => setClockEpoch(Math.floor(Date.now() / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const chartLivePrice = livePrice != null && Number.isFinite(livePrice) ? livePrice : (data[data.length - 1]?.close ?? candles[candles.length - 1]?.close ?? 0);
  const resolvedHigherTimeframeLabel = higherTimeframeLabel
    ?? (granularity < 14400 ? 'H4' : granularity === 14400 ? 'W1' : undefined);
  const contextGranularity = resolvedHigherTimeframeLabel === 'H4' ? 14400
    : resolvedHigherTimeframeLabel === 'D1' ? 86400
    : resolvedHigherTimeframeLabel === 'W1' ? 604800
    : resolvedHigherTimeframeLabel === '1M' ? 2678400
    : resolvedHigherTimeframeLabel === '3M' ? 7948800
    : resolvedHigherTimeframeLabel === '6M' ? 15897600
    : resolvedHigherTimeframeLabel === '12M' ? 31622400 : undefined;
  const derivedContextCandle = contextGranularity
    ? buildChartContextCandle(candles, granularity, contextGranularity, chartLivePrice)
    : undefined;
  const suppliedContextCandle = isValidContextCandle(higherTimeframeCandle)
    ? higherTimeframeCandle
    : undefined;
  // A stale or malformed parent candle must never suppress the chart-local
  // aggregation. Prefer whichever valid candle belongs to the newer bucket.
  // When both sources describe the same bucket, merge their extremes and keep
  // the live market price as the shared close.
  const resolvedHigherTimeframeCandle = suppliedContextCandle && derivedContextCandle
    ? suppliedContextCandle.epoch > derivedContextCandle.epoch
      ? applyLivePrice(suppliedContextCandle, chartLivePrice)
      : derivedContextCandle.epoch > suppliedContextCandle.epoch
        ? derivedContextCandle
        : {
            ...suppliedContextCandle,
            high: Math.max(suppliedContextCandle.high, derivedContextCandle.high, chartLivePrice),
            low: Math.min(suppliedContextCandle.low, derivedContextCandle.low, chartLivePrice),
            close: chartLivePrice,
          }
    : suppliedContextCandle
      ? applyLivePrice(suppliedContextCandle, chartLivePrice)
      : derivedContextCandle;
  // Countdown follows the actual context boundary. Calendar intervals use UTC
  // calendar arithmetic rather than an approximate fixed number of seconds.
  const calendarContextMonths = resolvedHigherTimeframeLabel === '1M' ? 1
    : resolvedHigherTimeframeLabel === '3M' ? 3
    : resolvedHigherTimeframeLabel === '6M' ? 6
    : resolvedHigherTimeframeLabel === '12M' ? 12 : undefined;
  const contextCloseEpoch = resolvedHigherTimeframeCandle && contextGranularity
    ? calendarContextMonths
      ? (() => {
          const start = new Date(resolvedHigherTimeframeCandle.epoch * 1000);
          return Math.floor(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + calendarContextMonths, 1) / 1000);
        })()
      : resolvedHigherTimeframeCandle.epoch + contextGranularity
    : undefined;
  const contextSecondsRemaining = contextCloseEpoch == null
    ? undefined
    : Math.max(0, contextCloseEpoch - clockEpoch);
  const contextCountdown = contextSecondsRemaining == null
    ? ''
    : `${contextSecondsRemaining >= 86400 ? `${Math.floor(contextSecondsRemaining / 86400)}d ` : ''}${String(Math.floor((contextSecondsRemaining % 86400) / 3600)).padStart(2, '0')}:${String(Math.floor((contextSecondsRemaining % 3600) / 60)).padStart(2, '0')}:${String(contextSecondsRemaining % 60).padStart(2, '0')}`;
  const contextProgressPercent = resolvedHigherTimeframeCandle && contextCloseEpoch != null && contextCloseEpoch > resolvedHigherTimeframeCandle.epoch
    ? Math.max(0, Math.min(100, ((clockEpoch - resolvedHigherTimeframeCandle.epoch) / (contextCloseEpoch - resolvedHigherTimeframeCandle.epoch)) * 100))
    : 0;
  const plotW = (WIDTH - PAD.left - PAD.right) * zoom;
  const svgWidth = PAD.left + plotW + PAD.right;
  const contextProgressTrackWidth = Math.max(12, PAD.right - 24);
  const contextProgressTrackX = svgWidth - PAD.right + 12;
  const contextProgressFrontX = contextProgressTrackX + contextProgressTrackWidth * contextProgressPercent / 100;
  const isLineStyle = ['line', 'line-markers', 'step-line', 'area', 'baseline', 'hlc-area', 'kagi'].includes(chartStyle);
  const isPointFigureStyle = chartStyle === 'point-figure';
  // Auto-fit the vertical scale to the visible market structure and outer 3σ bands.
  // Trade levels and break/retest zones remain at their true prices, but distant levels
  // must not compress the candles and Bollinger envelope into a narrow strip.
  const visiblePriceValues = chartData.flatMap((candle, index) => isLineStyle
    ? [candle.close, stats[index]?.upper35 ?? candle.close, stats[index]?.lower35 ?? candle.close]
    : [candle.high, candle.low, stats[index]?.upper35 ?? candle.high, stats[index]?.lower35 ?? candle.low]);
  visiblePriceValues.push(chartLivePrice);
  if (resolvedHigherTimeframeCandle) visiblePriceValues.push(resolvedHigherTimeframeCandle.high, resolvedHigherTimeframeCandle.low, resolvedHigherTimeframeCandle.open, resolvedHigherTimeframeCandle.close);

  const rawMin = Math.min(...visiblePriceValues);
  const rawMax = Math.max(...visiblePriceValues);
  const rawRange = Math.max(rawMax - rawMin, Math.abs(rawMax) * 0.00001, 0.000001);
  const verticalPadding = rawRange * 0.09;
  const fittedMin = rawMin - verticalPadding;
  const fittedMax = rawMax + verticalPadding;
  const fittedRange = fittedMax - fittedMin;
  // Vertical zoom follows the live price instead of shrinking around the full
  // history midpoint. At maximum zoom, guarantee the latest 30 candles remain
  // inside the plot so the chart can never zoom itself completely out of view.
  const recentCandles = chartData.slice(-Math.min(30, chartData.length));
  const recentMin = Math.min(...recentCandles.map((candle) => candle.low));
  const recentMax = Math.max(...recentCandles.map((candle) => candle.high));
  const zoomAnchorPrice = Number.isFinite(chartLivePrice) ? chartLivePrice : chartData[chartData.length - 1]?.close ?? (fittedMin + fittedMax) / 2;
  const recentHalfRange = Math.max(zoomAnchorPrice - recentMin, recentMax - zoomAnchorPrice, rawRange * 0.002);
  const range = Math.max(fittedRange / verticalScale, recentHalfRange * 2.25);
  const min = zoomAnchorPrice - range / 2;
  const max = zoomAnchorPrice + range / 2;
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const candleSlots = Math.max(data.length - 1, 1) + RIGHT_CANDLE_SPACE;
  const x = (index: number) => PAD.left + (index / candleSlots) * plotW;
  const y = (price: number) => PAD.top + ((max - price) / range) * plotH;
  const candleSpacing = plotW / candleSlots;
  // Keep 12 candle slots between the latest selected-timeframe candle and the context candle;
  // the 24-slot projection reserve leaves 12 slots of clear space on its right.
  const higherCandleX = x(data.length - 1) + candleSpacing * 12;
  // Anchor the higher-timeframe open only to a selected-timeframe candle
  // whose opening epoch exactly matches the parent candle's opening epoch.
  // Never substitute a containing, nearest, first, or last candle: that would
  // visually claim an opening-time relationship that the feed has not supplied.
  const contextOpenAnchorIndex = resolvedHigherTimeframeCandle
    ? data.findIndex((candle) => candle.epoch === resolvedHigherTimeframeCandle.epoch)
    : -1;

  useEffect(() => {
    const viewport = chartViewportRef.current;
    if (!viewport) return;

    let frame = 0;
    const positionContextCandle = () => {
      if (frame) window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        // A chart can mount while its card is still measuring/animating into
        // layout. Do not lock in scrollLeft while the viewport has zero width;
        // ResizeObserver below will retry as soon as its real width is known.
        if (!viewport.isConnected || viewport.clientWidth <= 0 || viewport.scrollWidth <= 0) return;

        const targetX = resolvedHigherTimeframeCandle ? higherCandleX : x(data.length - 1);
        const desiredLeft = targetX - viewport.clientWidth * 0.68;
        const maxLeft = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
        viewport.scrollLeft = Math.max(0, Math.min(maxLeft, desiredLeft));
      });
    };

    positionContextCandle();
    const observer = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(positionContextCandle)
      : undefined;
    observer?.observe(viewport);
    if (chartSvgRef.current) observer?.observe(chartSvgRef.current);
    window.addEventListener('resize', positionContextCandle);

    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener('resize', positionContextCandle);
    };
  }, [zoom, data.length, higherCandleX, resolvedHigherTimeframeCandle?.epoch, resolvedHigherTimeframeLabel, svgWidth]);

  if (data.length < 1) {
    return (
      <div className="rounded-xl border border-line/20 bg-surface/[0.03] px-4 py-8 text-center text-xs text-ink-3">
        Chart will appear when enough live candle data is available.
      </div>
    );
  }

  // Width zoom changes candle bodies, not the gap between neighbouring candles.
  // Keep a 4px visual gap at normal zoom; in very dense views, scale that gap
  // proportionally so every candle still has its own slot without overlap.
  const candleGap = Math.min(4, candleSpacing * 0.28);
  const bodyW = Math.max(0.35, Math.min(42, candleSpacing - candleGap));
  const wickWidth = Math.max(0.35, Math.min(2.2, bodyW * 0.3));
  const zoneRects = breakRetestZones.map((zone) => {
    const breakIndex = data.findIndex((candle) => candle.epoch >= zone.breakEpoch);
    const startX = breakIndex < 0 ? PAD.left : x(breakIndex);
    const top = y(zone.zoneHigh);
    const bottom = y(zone.zoneLow);
    return { ...zone, startX, top, height: Math.max(3, bottom - top), color: zone.direction === 'BUY' ? '#34d399' : '#fb7185' };
  });

  const priceLinePath = chartData.map((point, index) => `${index === 0 ? 'M' : 'L'} ${x(index)} ${y(point.close)}`).join(' ');
  const stepLinePath = chartData.map((point, index) => index === 0 ? `M ${x(index)} ${y(point.close)}` : `H ${x(index)} V ${y(point.close)}`).join(' ');
  const baselinePrice = chartData[0]?.close ?? chartLivePrice;
  const baselineY = y(baselinePrice);
  const areaPath = `${priceLinePath} L ${x(chartData.length - 1)} ${y(min)} L ${x(0)} ${y(min)} Z`;
  const baselineAreaPath = `${priceLinePath} L ${x(chartData.length - 1)} ${baselineY} L ${x(0)} ${baselineY} Z`;
  const hlcAreaUpper = chartData.map((point, index) => `${index === 0 ? 'M' : 'L'} ${x(index)} ${y(point.high)}`).join(' ');
  const hlcAreaLower = chartData.slice().reverse().map((point, reverseIndex) => `L ${x(chartData.length - 1 - reverseIndex)} ${y(point.low)}`).join(' ');
  const linePath = (key: 'mean' | 'upper25' | 'upper3' | 'upper35' | 'lower25' | 'lower3' | 'lower35') => stats
    .map((item, index) => item ? `${index === 0 || !stats[index - 1] ? 'M' : 'L'} ${x(index)} ${y(item[key])}` : '')
    .filter(Boolean)
    .join(' ');
  const bb35ClipPath = [
    ...stats.map((item, index) => item ? (index === 0 || !stats[index - 1] ? 'M ' : 'L ') + x(index) + ' ' + y(item.upper35) : '').filter(Boolean),
    ...stats.map((item, index) => item ? [x(index), y(item.lower35)] as const : null).filter((point): point is readonly [number, number] => point !== null).reverse().map(([px, py]) => 'L ' + px + ' ' + py),
    'Z',
  ].join(' ');

  // Bollinger Bands define both the shaded geometry and its direction.
  // BUY fills the complete BB 3.5 envelope blue; SELL fills it red.
  const bollingerRegimeColor = direction === 'BUY' ? '#1677ff' : direction === 'SELL' ? '#ff304f' : '#64748b';
  const latest = data[data.length - 1];
  const currentPrice = chartLivePrice;
  const candleProgressPercent = granularity > 0
    ? Math.max(0, Math.min(100, ((clockEpoch - latest.epoch) / granularity) * 100))
    : 0;
  const secondsRemaining = Math.max(0, latest.epoch + granularity - clockEpoch);
  const days = Math.floor(secondsRemaining / 86400);
  const hours = Math.floor((secondsRemaining % 86400) / 3600);
  const minutes = Math.floor((secondsRemaining % 3600) / 60);
  const seconds = secondsRemaining % 60;
  const countdown = `${days > 0 ? `${days}d ` : ''}${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  const latestStats = stats[stats.length - 1];
  // Keep the three Bollinger value tags and the live-price tag legible when
  // their actual prices converge. The values remain exact; only tag positions
  // are separated in the right-hand price gutter. The context countdown has
  // its own reserved slot above this stack.
  const rightAxisLabelY = packRightAxisLabels([
    ...(latestStats ? [
      { key: 'upper25', y: y(latestStats.upper25) },
      { key: 'mean', y: y(latestStats.mean) },
      { key: 'lower25', y: y(latestStats.lower25) },
    ] : []),
    { key: 'currentPrice', y: y(currentPrice) },
  ], PAD.top + 42, HEIGHT - PAD.bottom - 16, 27);
  const gridPrices = Array.from({ length: 6 }, (_, index) => max - (range * index) / 5);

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
    <section id={anchorId} className="market-chart scroll-mt-[50vh] overflow-hidden rounded-2xl border border-white/20 bg-[#080d18] text-white shadow-[0_18px_55px_-28px_rgba(0,0,0,.9)]" aria-label={`Premium ${timeframe} market chart`}>
      <div className="market-chart__toolbar flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#0c1423] px-4 py-3 sm:px-5">
        {timeframeOptions?.length && onTimeframeChange && <div className="w-full min-w-0 rounded-xl border border-cyan-300/20 bg-black/20 p-2" data-testid="chart-timeframe-quick-switch">
          <div className="mb-1.5 flex items-center justify-between gap-2 px-1"><span className="text-[9px] font-extrabold uppercase tracking-[0.16em] text-slate-400">Quick timeframe</span><span className="rounded-md border border-cyan-300/30 bg-cyan-300/10 px-2 py-0.5 text-[10px] font-bold text-cyan-100">{timeframe}</span></div>
          <div className="flex snap-x gap-1 overflow-x-auto overscroll-x-contain pb-1 [scrollbar-width:thin]" role="group" aria-label="Switch chart timeframe">
            {timeframeOptions.map((option) => <button key={option} type="button" onClick={() => onTimeframeChange(option)} aria-pressed={timeframe === option} className={`min-w-10 shrink-0 snap-start rounded-lg border px-2.5 py-1.5 text-[10px] font-extrabold tracking-wide transition-colors ${timeframe === option ? 'border-cyan-200/70 bg-cyan-300 text-slate-950 shadow-[0_0_12px_rgba(34,211,238,0.22)]' : 'border-white/10 bg-white/[0.035] text-slate-300 hover:border-cyan-200/40 hover:bg-white/10 hover:text-white'}`}>{option}</button>)}
          </div>
        </div>}
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <span className={`h-2.5 w-2.5 rounded-full ${direction === 'BUY' ? 'bg-blue-400' : direction === 'SELL' ? 'bg-rose-400' : 'bg-cyan-300'} shadow-[0_0_12px_currentColor]`} />
          <span className="text-xs font-bold tracking-[0.16em] text-white">{timeframe} · {direction ? 'MARKET STRUCTURE' : ['10s', '15s', '30s'].includes(timeframe) ? 'LIVE TICK CHART' : 'LIVE MARKET · NO CROSS SIGNAL'}</span>{resolvedHigherTimeframeCandle && resolvedHigherTimeframeLabel && <span className="rounded-md border border-amber-300/25 bg-amber-300/[0.06] px-1.5 py-0.5 text-[9px] font-semibold text-amber-200">{resolvedHigherTimeframeLabel} context</span>}
          <span className="text-[9px] font-medium text-slate-400">SMA 360 · BB 2.5 / 3 / 3.5σ</span>
          <ChartStylePicker value={chartStyle} onChange={setChartStyle} />
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[9px] font-semibold tracking-wide text-slate-300" aria-label="Bollinger Band legend"><span className="text-red-500">UPPER · RED</span><span className="text-blue-500">LOWER · BLUE</span><span>2.5 — SOLID</span><span>3.0 – DASHED</span><span>3.5 · DOTTED</span></span>
          <button type="button" onClick={() => setParabolicSarVisible((visible) => !visible)} aria-pressed={parabolicSarVisible} className="inline-flex h-8 items-center gap-2 rounded-lg border border-sky-300/35 bg-sky-300/10 px-2.5 text-[10px] font-bold text-sky-100"><span className="h-2 w-2 rounded-full bg-sky-400" />PSAR {parabolicSarVisible ? "ON" : "OFF"}</button>
        </div>
        <div className="flex w-full min-w-0 flex-col gap-2 xl:w-auto xl:flex-row xl:items-center xl:justify-end">
          <button type="button" onClick={() => void exportChart(true)} disabled={exporting} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-amber-300/35 bg-amber-300/10 px-2.5 text-[11px] font-semibold text-amber-100 hover:bg-amber-300/20 disabled:opacity-50" aria-label="Share chart image"><Share2 className="h-3.5 w-3.5" />{exporting ? 'Preparing…' : 'Share image'}</button>
          <button type="button" onClick={() => void exportChart(false)} disabled={exporting} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/20 bg-white/[0.04] px-2.5 text-[11px] font-semibold text-slate-200 hover:bg-white/10 disabled:opacity-50" aria-label="Download chart image"><Download className="h-3.5 w-3.5" />Download</button>
          <div className="flex w-full max-w-[340px] flex-col gap-1.5 sm:w-auto">
            <span className="inline-flex flex-wrap items-center justify-end gap-x-2 gap-y-1 rounded-lg border border-cyan-300/25 bg-cyan-300/10 px-2.5 py-1.5 font-mono text-[11px] font-bold tabular-nums text-cyan-100" aria-label={`Live price and ${timeframe} candle countdown`}>
              <span className="text-cyan-200/70">LIVE</span><span>{currentPrice.toFixed(digits)}</span><span className="text-cyan-200/40">·</span><span className="text-cyan-200/70">CLOSES IN</span><span>{countdown}</span>
            </span>
            <div className="rounded-lg border border-amber-300/35 bg-[#0a1727] px-2.5 py-2 shadow-[0_0_14px_rgba(34,211,238,0.12),inset_0_0_12px_rgba(245,158,11,0.06)]" role="progressbar" aria-label={`${timeframe} candle progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={candleProgressPercent}>
              <div className="mb-1 flex items-center justify-between gap-2 text-[9px] font-bold uppercase tracking-[0.14em]">
                <span className="text-cyan-200/75">{timeframe} candle progress</span>
                <span className="font-mono tabular-nums text-amber-200">{candleProgressPercent.toFixed(1)}%</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-slate-700/80">
                <div className="relative h-full rounded-full bg-gradient-to-r from-cyan-400 via-blue-400 to-amber-300 shadow-[0_0_12px_rgba(34,211,238,0.75)] transition-[width] duration-700 ease-linear after:absolute after:right-0 after:top-1/2 after:h-3 after:w-3 after:-translate-y-1/2 after:translate-x-1/2 after:rounded-full after:bg-cyan-100 after:shadow-[0_0_6px_3px_rgba(103,232,249,0.95),0_0_16px_7px_rgba(59,130,246,0.8),0_0_28px_12px_rgba(34,211,238,0.45)] after:content-[\\'\\'] motion-safe:after:animate-pulse" style={{ width: `${candleProgressPercent}%` }} />
              </div>
            </div>
          </div>
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-black/20 px-2 py-1.5" data-testid="chart-zoom-controls">
            <span className="mr-1 text-[10px] tabular-nums text-slate-400">{data.length} {isLineStyle ? 'price points' : chartStyle === 'point-figure' ? 'price columns' : 'bars'}</span>
            <div className="flex items-center gap-1.5 rounded-md bg-cyan-300/[0.06] px-1.5 py-1" role="group" aria-label="Vertical chart zoom">
              <span className="text-[9px] font-bold uppercase tracking-wide text-cyan-100/70">Height</span>
              <button type="button" onClick={() => setVerticalScale((current) => Math.max(0.5, Number((current / 1.25).toFixed(2))))} disabled={verticalScale <= 0.5} className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/20 bg-white/[0.04] text-slate-200 hover:border-cyan-200/60 hover:bg-white/10 disabled:opacity-30" aria-label="Reduce candle height" title="Reduce candle height"><ZoomOut className="h-4 w-4" /></button>
              <span className="min-w-10 text-center text-[10px] tabular-nums text-cyan-100" title="Vertical candle scale">{verticalScale.toFixed(2)}×</span>
              <button type="button" onClick={() => setVerticalScale((current) => Math.min(4, Number((current * 1.25).toFixed(2))))} disabled={verticalScale >= 4} className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/20 bg-white/[0.04] text-cyan-200 hover:border-cyan-200/60 hover:bg-white/10 disabled:opacity-30" aria-label="Increase candle height" title="Increase candle height"><ZoomIn className="h-4 w-4" /></button>
            </div>
            <div className="flex items-center gap-1.5 rounded-md bg-amber-300/[0.06] px-1.5 py-1" role="group" aria-label="Horizontal chart zoom">
              <span className="text-[9px] font-bold uppercase tracking-wide text-amber-100/70">Width</span>
              <button type="button" onClick={() => setZoom((current) => Math.max(MIN_ZOOM, current - ZOOM_STEP))} disabled={zoom === MIN_ZOOM} className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/20 bg-white/[0.04] text-slate-200 hover:border-amber-200/60 hover:bg-white/10 disabled:opacity-30" aria-label="Zoom out chart" title="Zoom out chart"><ZoomOut className="h-4 w-4" /></button>
              <span className="min-w-10 text-center text-[10px] tabular-nums text-slate-100">{zoom.toFixed(1)}×</span>
              <button type="button" onClick={() => setZoom((current) => Math.min(MAX_ZOOM, current + ZOOM_STEP))} disabled={zoom === MAX_ZOOM} className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/20 bg-white/[0.04] text-slate-200 hover:border-amber-200/60 hover:bg-white/10 disabled:opacity-30" aria-label="Zoom in chart" title="Zoom in chart"><ZoomIn className="h-4 w-4" /></button>
            </div>
          </div>
        </div>
      </div>

      <div ref={chartViewportRef} data-testid="chart-viewport" className="relative min-h-[620px] w-full min-w-0 overflow-x-auto overflow-y-hidden overscroll-x-contain overscroll-y-auto touch-auto">
        <svg ref={chartSvgRef} data-context-candle={resolvedHigherTimeframeCandle ? "ready" : "missing"} data-context-timeframe={resolvedHigherTimeframeLabel ?? ""} data-horizontal-zoom={zoom} data-vertical-zoom={verticalScale} viewBox={`0 0 ${svgWidth} ${HEIGHT}`} role="img" aria-label={`${chartStyle} chart with live market data, volatility bands, moving average, entry, stop-loss and take-profit levels`} style={{ width: `${svgWidth}px`, minWidth: `${svgWidth}px`, maxWidth: 'none', height: `${HEIGHT}px`, minHeight: `${HEIGHT}px`, flex: '0 0 auto', display: 'block' }}>
          <defs>
            <clipPath id={gradientId + '-bb35-clip'}><path d={bb35ClipPath} /></clipPath>
            <filter id={`${gradientId}-context-progress-glow`} x="-250%" y="-250%" width="600%" height="600%">
              <feGaussianBlur stdDeviation="2.8" result="blur" />
              <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
            </filter>
          </defs>

          

          {gridPrices.map((price, index) => {
            const gy = y(price);
            return <g key={index}>
              <line x1={PAD.left} x2={svgWidth - PAD.right} y1={gy} y2={gy} stroke="#cbd5e1" strokeOpacity="0.16" strokeDasharray="3 7" />
              <text x={svgWidth - PAD.right + 10} y={gy + 4} fill="var(--chart-text)" fontSize="13" fontWeight="500">{price.toFixed(digits)}</text>
            </g>;
          })}

          {direction && bb35ClipPath && <g data-testid="bollinger-direction-zones" data-shading-geometry="bollinger" data-bollinger-direction={direction}><path d={bb35ClipPath} fill={bollingerRegimeColor} fillOpacity="0.32" /></g>}
          {linePath('upper25') && <path d={linePath('upper25')} fill="none" stroke="#ff304f" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />}
          {linePath('upper3') && <path d={linePath('upper3')} fill="none" stroke="#ef4444" strokeWidth="2.5" strokeDasharray="8 5" strokeLinecap="round" strokeLinejoin="round" />}
          {linePath('upper35') && <path d={linePath('upper35')} fill="none" stroke="#ef4444" strokeWidth="2.5" strokeDasharray="2 5" strokeLinecap="round" strokeLinejoin="round" />}
          {linePath('lower25') && <path d={linePath('lower25')} fill="none" stroke="#1677ff" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />}
          {linePath('lower3') && <path d={linePath('lower3')} fill="none" stroke="#2563eb" strokeWidth="2.5" strokeDasharray="8 5" strokeLinecap="round" strokeLinejoin="round" />}
          {linePath('lower35') && <path d={linePath('lower35')} fill="none" stroke="#2563eb" strokeWidth="2.5" strokeDasharray="2 5" strokeLinecap="round" strokeLinejoin="round" />}
          {linePath('mean') && <path d={linePath('mean')} fill="none" stroke="#f5b700" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />}

          {levelsToDraw.map((level) => <g key={level.label}>
            <line x1={PAD.left} x2={svgWidth - PAD.right} y1={y(level.value)} y2={y(level.value)} stroke={level.color} strokeWidth={level.width} strokeDasharray={level.dash} strokeOpacity="0.92" />
            <rect x={PAD.left + 8} y={(levelLabelY.get(level.label) ?? y(level.value)) - 13} width={level.label.length * 6.4 + 18} height="18" rx="4" fill="#07111f" fillOpacity="0.82" stroke={level.color} strokeOpacity="0.72" strokeWidth="1" />
            <text x={PAD.left + 17} y={(levelLabelY.get(level.label) ?? y(level.value)) + 1} fill={level.color} fontSize="9" fontWeight="700" letterSpacing="0.25">{level.label}</text>
          </g>)}

          {isLineStyle ? <g>
            {chartStyle === 'area' && <path d={areaPath} fill="#38bdf8" fillOpacity="0.15" />}
            {chartStyle === 'baseline' && <><line x1={PAD.left} x2={svgWidth - PAD.right} y1={baselineY} y2={baselineY} stroke="#fbbf24" strokeDasharray="5 5" strokeOpacity=".75" />{chartData.length > 0 && <path d={baselineAreaPath} fill={chartData[chartData.length - 1].close >= baselinePrice ? '#34d399' : '#fb7185'} fillOpacity=".18" />}</>}
            {chartStyle === 'hlc-area' && <path d={hlcAreaUpper + ' ' + hlcAreaLower + ' Z'} fill="#38bdf8" fillOpacity=".14" stroke="#38bdf8" strokeOpacity=".5" />}
            <path d={chartStyle === 'step-line' ? stepLinePath : priceLinePath} fill="none" stroke={chartStyle === 'kagi' ? '#f5d778' : '#38bdf8'} strokeWidth={chartStyle === 'kagi' ? '4' : '3.5'} strokeLinecap="round" strokeLinejoin="round" />
            {chartStyle === 'line-markers' && chartData.map((point, index) => <circle key={point.epoch} cx={x(index)} cy={y(point.close)} r="3.2" fill="#38bdf8" stroke="#e0f2fe" strokeWidth="1.2" />)}
            {chartData.length > 0 && <circle cx={x(chartData.length - 1)} cy={y(chartData[chartData.length - 1].close)} r="5" fill="#38bdf8" stroke="#e0f2fe" strokeWidth="2" />}
          </g> : chartStyle === 'columns' ? chartData.map((point, index) => {
            const base = y(baselinePrice);
            const top = y(point.close);
            return <rect key={point.epoch} x={x(index) - bodyW / 2} y={Math.min(top, base)} width={bodyW} height={Math.max(1.5, Math.abs(base - top))} fill={point.close >= baselinePrice ? '#38bdf8' : '#fb7185'} fillOpacity=".78" rx="1" />;
          }) : isPointFigureStyle ? chartData.map((point, index) => {
            const up = point.close >= point.open;
            const color = up ? '#38bdf8' : '#fb7185';
            const mid = (y(point.high) + y(point.low)) / 2;
            return <g key={point.epoch} stroke={color} strokeWidth="2.2" strokeLinecap="round">
              {up ? <><path d={'M ' + (x(index)-4) + ' ' + (mid-5) + ' L ' + (x(index)+4) + ' ' + (mid+5) + ' M ' + (x(index)+4) + ' ' + (mid-5) + ' L ' + (x(index)-4) + ' ' + (mid+5)} /><text x={x(index)} y={mid-9} textAnchor="middle" fill={color} stroke="none" fontSize="10" fontWeight="900">X</text></> : <><circle cx={x(index)} cy={mid} r="5" fill="none" /><text x={x(index)} y={mid+3} textAnchor="middle" fill={color} stroke="none" fontSize="9" fontWeight="900">O</text></>}
            </g>;
          }) : chartData.map((candle, index) => {
            const up = candle.close >= candle.open;
            const color = up ? '#2563eb' : '#ef4444';
            const top = y(Math.max(candle.open, candle.close));
            const bottom = y(Math.min(candle.open, candle.close));
            const bodyHeight = Math.max(2, bottom - top);
            if (chartStyle === 'bars' || chartStyle === 'hlc-bars' || chartStyle === 'high-low') return <g key={candle.epoch}>
              <line x1={x(index)} x2={x(index)} y1={y(candle.high)} y2={y(candle.low)} stroke={color} strokeWidth={wickWidth} />
              {chartStyle === 'bars' && <line x1={x(index)-bodyW*.42} x2={x(index)} y1={y(candle.open)} y2={y(candle.open)} stroke={color} strokeWidth={wickWidth} />}{chartStyle !== 'high-low' && <line x1={x(index)} x2={x(index)+bodyW*.42} y1={y(candle.close)} y2={y(candle.close)} stroke={color} strokeWidth={wickWidth} />}
            </g>;
            const hollow = chartStyle === 'hollow' && up;
            return <g key={candle.epoch}>
              <line x1={x(index)} x2={x(index)} y1={y(candle.high)} y2={y(candle.low)} stroke={color} strokeWidth="2" />
              <rect x={x(index) - bodyW / 2} y={top} width={bodyW} height={bodyHeight} rx="1.2" fill={hollow ? '#080d18' : color} stroke={up ? '#93c5fd' : '#fda4af'} strokeWidth={hollow ? Math.max(1, wickWidth) : Math.max(0.55, wickWidth * 0.45)} />
            </g>;
          })}

          {parabolicSarVisible && parabolicSar.map((sar, index) => sar == null || index >= data.length ? null : <circle key={data[index].epoch} data-testid="parabolic-sar-dot" cx={x(index)} cy={y(sar)} r="3.2" fill={sar > data[index].close ? '#ef4444' : '#2563eb'} stroke={sar > data[index].close ? '#fecaca' : '#bfdbfe'} strokeWidth="0.9" />)}
          {resolvedHigherTimeframeCandle && resolvedHigherTimeframeLabel && contextOpenAnchorIndex >= 0 && <g
            data-testid="higher-timeframe-open-connector"
            data-context-timeframe={resolvedHigherTimeframeLabel}
            aria-label={`${resolvedHigherTimeframeLabel} candle open connected to its originating ${timeframe} candle`}>
            <line
              x1={x(contextOpenAnchorIndex)}
              x2={higherCandleX}
              y1={y(resolvedHigherTimeframeCandle.open)}
              y2={y(resolvedHigherTimeframeCandle.open)}
              stroke="#f5b700"
              strokeWidth="1.25"
              strokeDasharray="3 5"
              strokeOpacity="0.42"
              vectorEffect="non-scaling-stroke"
            />
            <circle cx={x(contextOpenAnchorIndex)} cy={y(resolvedHigherTimeframeCandle.open)} r="3" fill="#f5b700" fillOpacity="0.62" />
          </g>}
          {resolvedHigherTimeframeCandle && resolvedHigherTimeframeLabel && <g data-testid="higher-timeframe-context-candle" data-context-timeframe={resolvedHigherTimeframeLabel} data-left-spacing-slots="12" data-right-spacing-slots="12" aria-label={`Current ${resolvedHigherTimeframeLabel} candle`}>
            <line x1={higherCandleX} x2={higherCandleX} y1={y(resolvedHigherTimeframeCandle.high)} y2={y(resolvedHigherTimeframeCandle.low)} stroke={resolvedHigherTimeframeCandle.close >= resolvedHigherTimeframeCandle.open ? '#2563eb' : '#ef4444'} strokeWidth="4" strokeLinecap="round" />
            <rect x={higherCandleX - 9} y={y(Math.max(resolvedHigherTimeframeCandle.open, resolvedHigherTimeframeCandle.close))} width="18" height={Math.max(3, y(Math.min(resolvedHigherTimeframeCandle.open, resolvedHigherTimeframeCandle.close)) - y(Math.max(resolvedHigherTimeframeCandle.open, resolvedHigherTimeframeCandle.close)))} rx="2" fill={resolvedHigherTimeframeCandle.close >= resolvedHigherTimeframeCandle.open ? '#2563eb' : '#ef4444'} stroke="#f8df91" strokeWidth="1.2" />
            <rect x={higherCandleX - 62} y={HEIGHT - PAD.bottom + 10} width="124" height="22" rx="6" fill="var(--chart-tag)" stroke="#b7791f" strokeOpacity=".7" />
            <text x={higherCandleX} y={HEIGHT - PAD.bottom + 24} fill="#fbbf24" fontSize="9" fontWeight="800" textAnchor="middle">CURRENT {resolvedHigherTimeframeLabel} CANDLE</text>
          </g>}
          {Number.isFinite(chartLivePrice) && chartLivePrice > 0 && <g data-testid="live-price-line" aria-label={`Live price ${chartLivePrice.toFixed(digits)}`}>
            <line x1={PAD.left} x2={svgWidth - PAD.right} y1={y(chartLivePrice)} y2={y(chartLivePrice)} stroke="#67e8f9" strokeWidth="2.2" strokeOpacity=".96" />
            <rect x={svgWidth - PAD.right + 4} y={y(chartLivePrice) - 11} width={PAD.right - 8} height="22" rx="5" fill="#083344" stroke="#67e8f9" strokeOpacity=".9" />
            <text x={svgWidth - PAD.right + 8} y={y(chartLivePrice) + 4} fill="#cffafe" fontSize="11" fontWeight="800">{chartLivePrice.toFixed(digits)}</text>
          </g>}
          {resolvedHigherTimeframeCandle && resolvedHigherTimeframeLabel && contextCountdown && <g
            data-testid="context-candle-countdown"
            data-context-timeframe={resolvedHigherTimeframeLabel}
            aria-label={`${resolvedHigherTimeframeLabel} candle closes in ${contextCountdown}; ${contextProgressPercent.toFixed(1)} percent elapsed`}>
            <rect
              x={svgWidth - PAD.right + 4}
              y={PAD.top + 3}
              width={PAD.right - 8}
              height="34"
              rx="5"
              fill="#111d2e"
              stroke="#d6b85f"
              strokeOpacity=".78"
            />
            <text
              x={svgWidth - PAD.right + PAD.right / 2}
              y={PAD.top + 16}
              fill="#ffe7a0"
              fontSize="8"
              fontWeight="800"
              textAnchor="middle"
              letterSpacing=".2">
              {resolvedHigherTimeframeLabel} CLOSE · {contextCountdown}
            </text>
            <rect x={contextProgressTrackX} y={PAD.top + 27} width={contextProgressTrackWidth} height="2.5" rx="1.25" fill="#334155" />
            <rect x={contextProgressTrackX} y={PAD.top + 27} width={contextProgressTrackWidth * contextProgressPercent / 100} height="2.5" rx="1.25" fill="#38bdf8" filter={`url(#${gradientId}-context-progress-glow)`} />
            <circle cx={contextProgressFrontX} cy={PAD.top + 28.25} r="4.2" fill="#e0f2fe" opacity=".9" filter={`url(#${gradientId}-context-progress-glow)`} className="animate-pulse" />
            <circle cx={contextProgressFrontX} cy={PAD.top + 28.25} r="1.7" fill="#ffffff" />
            <path d={`M ${contextProgressFrontX - 6} ${PAD.top + 28.25} L ${contextProgressFrontX - 3} ${PAD.top + 28.25} M ${contextProgressFrontX + 3} ${PAD.top + 28.25} L ${contextProgressFrontX + 6} ${PAD.top + 28.25} M ${contextProgressFrontX} ${PAD.top + 22.5} L ${contextProgressFrontX} ${PAD.top + 25} M ${contextProgressFrontX} ${PAD.top + 31.5} L ${contextProgressFrontX} ${PAD.top + 34}`} stroke="#cffafe" strokeWidth="1" strokeLinecap="round" filter={`url(#${gradientId}-context-progress-glow)`} />
          </g>}

          {zoneRects.map((zone) => <g key={zone.direction} pointerEvents="none">
            <rect x={zone.startX} y={zone.top} width={Math.max(12, svgWidth - PAD.right - zone.startX)} height={zone.height}
              rx="3" fill={zone.color} fillOpacity="0.24" stroke={zone.color} strokeWidth="3" strokeDasharray="9 3" />
            <rect x={zone.startX + 5} y={Math.max(PAD.top + 4, zone.top + 4)} width="118" height="22" rx="4" fill={zone.color} fillOpacity="0.95" />
            <text x={zone.startX + 12} y={Math.max(PAD.top + 19, zone.top + 19)} fill="#ffffff" fontSize="12" fontWeight="900">
              {zone.direction} · BREAK / RETEST
            </text>
            <text x={Math.min(svgWidth - PAD.right - 220, zone.startX + 132)} y={Math.max(PAD.top + 19, zone.top + 19)}
              fill={zone.color} fontSize="12" fontWeight="900">
              {((zone.zoneLow + zone.zoneHigh) / 2).toFixed(digits)}
            </text>
          </g>)}

          {direction && signalIndex >= 0 && signalIndex < data.length && <g data-testid="signal-origin-label" data-candle-gap-px="12" pointerEvents="none">
            {(() => {
              const origin = data[signalIndex];
              const isBuy = direction === 'BUY';
              const anchorPrice = isBuy ? origin.low : origin.high;
              const labelGap = 12;
              const labelHalfHeight = 13;
              const labelY = Math.max(PAD.top + 18, Math.min(HEIGHT - PAD.bottom - 18, y(anchorPrice) + (isBuy ? 1 : -1) * (labelGap + labelHalfHeight)));
              const labelX = Math.max(PAD.left + 40, Math.min(svgWidth - PAD.right - 40, x(signalIndex)));
              const color = isBuy ? '#00a86b' : '#e11d48';
              return <g><line x1={labelX} x2={labelX} y1={y(anchorPrice)} y2={labelY + (isBuy ? -13 : 13)} stroke={color} strokeWidth="2.5" strokeDasharray="3 2" /><rect x={labelX - 42} y={labelY - 13} width="84" height="26" rx="7" fill={color} stroke="#ffffff" strokeWidth="1.8" /><text x={labelX} y={labelY + 5} textAnchor="middle" fill="#ffffff" fontSize="13" fontWeight="900" letterSpacing=".6">{direction}</text></g>;
            })()}
          </g>}
          {direction && levels && <g data-testid="entry-direction-label" pointerEvents="none">
            <rect
              x={svgWidth - PAD.right + 5}
              y={Math.max(PAD.top + 42, Math.min(HEIGHT - PAD.bottom - 22, y(levels.entry) - 11))}
              width="104"
              height="22"
              rx="5"
              fill={direction === 'BUY' ? '#1d4ed8' : '#be123c'}
              stroke={direction === 'BUY' ? '#93c5fd' : '#fda4af'}
              strokeWidth="1.2"
            />
            <text
              x={svgWidth - PAD.right + 57}
              y={Math.max(PAD.top + 42, Math.min(HEIGHT - PAD.bottom - 22, y(levels.entry) - 11)) + 15}
              textAnchor="middle"
              fill="#fff"
              fontSize="11"
              fontWeight="900"
              letterSpacing=".5">{direction} · ENTRY</text>
          </g>}

          {latestStats && <>
            <rect data-testid="bb-upper-price-label" x={svgWidth - PAD.right + 5} y={rightAxisLabelY.upper25 - 11} width="104" height="22" rx="4" fill="#ef4444" />
            <text x={svgWidth - PAD.right + 57} y={rightAxisLabelY.upper25 + 4} textAnchor="middle" fill="#fff" fontSize="12" fontWeight="700">{latestStats.upper25.toFixed(digits)}</text>
            <rect data-testid="bb-mean-price-label" x={svgWidth - PAD.right + 5} y={rightAxisLabelY.mean - 11} width="104" height="22" rx="4" fill="#f5b700" stroke="#713f12" strokeWidth="1.2" />
            <text x={svgWidth - PAD.right + 57} y={rightAxisLabelY.mean + 4} textAnchor="middle" fill="#1f2937" fontSize="12" fontWeight="900">{latestStats.mean.toFixed(digits)}</text>
            <rect data-testid="bb-lower-price-label" x={svgWidth - PAD.right + 5} y={rightAxisLabelY.lower25 - 11} width="104" height="22" rx="4" fill="#2563eb" />
            <text x={svgWidth - PAD.right + 57} y={rightAxisLabelY.lower25 + 4} textAnchor="middle" fill="#fff" fontSize="12" fontWeight="700">{latestStats.lower25.toFixed(digits)}</text>
          </>}


          {tradeMarkers.filter(marker => marker.openedAt <= (data[data.length - 1]?.epoch ?? 0)).map(marker => {
            const entryIndex = data.findIndex((item, index) => item.epoch <= marker.openedAt && (data[index + 1]?.epoch ?? Infinity) > marker.openedAt);
            const entryY = y(marker.entryPrice);
            if (entryIndex < 0 || entryY < PAD.top || entryY > HEIGHT - PAD.bottom) return null;
            const color = marker.side === 'BUY' ? '#38bdf8' : '#fb7185';
            const exitIndex = marker.closedAt == null ? -1 : data.findIndex((item, index) => item.epoch <= marker.closedAt! && (data[index + 1]?.epoch ?? Infinity) > marker.closedAt!);
            const exitY = marker.closePrice == null ? null : y(marker.closePrice);
            return <g key={marker.id} data-testid={`backtest-trade-${marker.id}`}>
              <line x1={x(entryIndex)} x2={svgWidth - PAD.right} y1={entryY} y2={entryY} stroke={color} strokeWidth="1.8" strokeDasharray="5 4" opacity=".9"/>
              <circle cx={x(entryIndex)} cy={entryY} r="6" fill={color} stroke="#fff" strokeWidth="1.5"/>
              <text x={x(entryIndex) + 9} y={entryY - 9} fill={color} fontSize="11" fontWeight="900">{marker.side} {marker.id} ENTRY</text>
              {exitIndex >= 0 && exitY != null && exitY >= PAD.top && exitY <= HEIGHT - PAD.bottom && <g>
                <line x1={x(exitIndex)} x2={svgWidth - PAD.right} y1={exitY} y2={exitY} stroke="#fbbf24" strokeWidth="1.5" strokeDasharray="3 5" opacity=".85"/>
                <path d={`M ${x(exitIndex)-6} ${exitY-6} L ${x(exitIndex)+6} ${exitY+6} M ${x(exitIndex)+6} ${exitY-6} L ${x(exitIndex)-6} ${exitY+6}`} stroke="#fbbf24" strokeWidth="2.5"/>
                <text x={x(exitIndex) + 9} y={exitY + 16} fill="#fbbf24" fontSize="10" fontWeight="900">EXIT {marker.id}</text>
              </g>}
            </g>;
          })}
\n          <line x1={PAD.left} x2={svgWidth - PAD.right} y1={y(currentPrice)} y2={y(currentPrice)} stroke="#22d3ee" strokeWidth="2.2" strokeDasharray="8 5" strokeOpacity="0.98" />
          <circle cx={x(data.length - 1)} cy={y(currentPrice)} r="4.5" fill="#22d3ee" stroke="#ecfeff" strokeWidth="1.5" />
          <rect data-testid="live-price-axis-label" x={svgWidth - PAD.right + 5} y={rightAxisLabelY.currentPrice - 12} width="104" height="24" rx="4" fill="#0891b2" stroke="#67e8f9" strokeWidth="1" />
          <text x={svgWidth - PAD.right + 57} y={rightAxisLabelY.currentPrice + 5} textAnchor="middle" fill="#ecfeff" fontSize="12" fontWeight="800">{currentPrice.toFixed(digits)}</text>

          {[0, 1, 2, 3, 4].map((step) => {
            const index = Math.round((data.length - 1) * step / 4);
            return <g key={step}>
              <line x1={x(index)} x2={x(index)} y1={HEIGHT - PAD.bottom} y2={HEIGHT - PAD.bottom + 5} stroke="#94a3b8" strokeOpacity="0.6" />
              <text x={x(index)} y={HEIGHT - 14} textAnchor="middle" fill="var(--chart-muted)" fontSize="12">{timeLabel(data[index].epoch, granularity)}</text>
            </g>;
          })}
          <text x={PAD.left + 2} y={HEIGHT - 14} fill="var(--chart-muted)" fontSize="10" fontWeight="700" letterSpacing="1.4">SUPERTECH AI · MARKET INTELLIGENCE</text>
        </svg>
      </div>

      <div className="market-chart__footer flex flex-wrap items-center justify-between gap-x-5 gap-y-2 border-t border-white/10 bg-[#0c1423] px-4 py-3 text-[10px] text-slate-300 sm:px-5">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <span className="flex items-center gap-2"><i className="h-1 w-5 rounded-full bg-rose-500" /> Upper band</span>
          <span className="flex items-center gap-2"><i className="h-1 w-5 rounded-full bg-yellow-400" /> SMA 360</span>
          <span className="flex items-center gap-2"><i className="h-1 w-5 rounded-full bg-blue-500" /> Lower band</span>
          <span className="flex items-center gap-2"><i className="h-2 w-2 rounded-full bg-rose-500" /> PSAR above · red</span><span className="flex items-center gap-2"><i className="h-2 w-2 rounded-full bg-blue-500" /> PSAR below · blue</span>
          {isLineStyle ? <span className="flex items-center gap-2"><i className="h-1 w-5 rounded-full bg-sky-400" /> {chartStyle === 'area' ? 'Price area' : chartStyle === 'baseline' ? 'Baseline view' : 'Live price line'}</span> : chartStyle === 'columns' ? <span className="flex items-center gap-2"><i className="h-2 w-2 rounded-sm bg-sky-400" /> Price columns</span> : <><span className="flex items-center gap-2"><i className="h-2 w-2 rounded-sm bg-blue-500" /> Bullish</span><span className="flex items-center gap-2"><i className="h-2 w-2 rounded-sm bg-rose-500" /> Bearish</span></>}
        </div>
        <span className="min-w-0 break-words whitespace-normal font-semibold tracking-[0.08em] text-amber-200/90" title={`${assetName} (${symbol})`}>{assetName} <span className="text-white/60">·</span> {symbol}</span>
      </div>
    </section>
  );
}
