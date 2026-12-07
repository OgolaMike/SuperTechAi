import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Clock3, Download, Maximize2, RefreshCw, Share2, Target, Waves, X, ZoomIn, ZoomOut } from 'lucide-react';
import type { Asset, TfState } from '@/lib/sma';
import type { Candle } from '@/lib/deriv';
import { buildBreakRetestSetups, type BreakRetestSetup } from '@/lib/breakRetest';
import { formatDateTime, formatPrice } from '@/lib/sma';

type Props = {
  assets: Asset[];
  states: Record<string, Record<number, TfState>>;
  prices: Record<string, number>;
  selectedSetupKey?: string;
  onOpenDashboard: (symbol: string, granularity: number) => void;
}

function PriceActionChart({ setup, candles, fullscreen = false, onExpand }: {
  setup: BreakRetestSetup;
  candles: Candle[];
  fullscreen?: boolean;
  onExpand?: () => void;
}) {
  const [zoom, setZoom] = useState(1);
  const chartSvgRef = useRef<SVGSVGElement>(null);
  const [exporting, setExporting] = useState(false);
  const [exportMessage, setExportMessage] = useState('');
  const postSignalCandles = candles.filter((candle) => candle.epoch >= setup.confirmationEpoch);
  const targetReached = postSignalCandles.some((candle) => setup.direction === 'BUY' ? candle.high >= setup.target : candle.low <= setup.target);
  const stopTouched = postSignalCandles.some((candle) => setup.direction === 'BUY' ? candle.low <= setup.stopLoss : candle.high >= setup.stopLoss);
  const targetHitEpoch = postSignalCandles.find((candle) => setup.direction === 'BUY' ? candle.high >= setup.target : candle.low <= setup.target)?.epoch ?? null;
  const exportChartImage = async (share: boolean) => {
    const svg = chartSvgRef.current;
    if (!svg || exporting) return;
    setExporting(true);
    try {
      const clone = svg.cloneNode(true) as SVGSVGElement;
      clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      clone.setAttribute('width', String(W));
      clone.setAttribute('height', String(H));
      const source = new XMLSerializer().serializeToString(clone);
      const svgUrl = URL.createObjectURL(new Blob([source], { type: 'image/svg+xml;charset=utf-8' }));
      try {
        const image = new Image();
        image.decoding = 'async';
        await new Promise<void>((resolve, reject) => { image.onload = () => resolve(); image.onerror = () => reject(new Error('Chart image could not be prepared.')); image.src = svgUrl; });
        // Match the Dashboard export: spacious two-row metadata, clear price cards,
        // and a crisp 2× PNG so the details remain legible on mobile and WhatsApp.
        const HEADER_HEIGHT = 220;
        const OUTPUT_SCALE = 2;
        const canvas = document.createElement('canvas');
        canvas.width = W * OUTPUT_SCALE;
        canvas.height = (H + HEADER_HEIGHT) * OUTPUT_SCALE;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Image export is unavailable on this device.');
        context.scale(OUTPUT_SCALE, OUTPUT_SCALE);
        context.fillStyle = '#060b15';
        context.fillRect(0, 0, W, H + HEADER_HEIGHT);

        const roundedCard = (x: number, y: number, width: number, height: number) => {
          context.beginPath();
          context.roundRect(x, y, width, height, 11);
          context.fillStyle = '#0c1729';
          context.fill();
          context.strokeStyle = '#233a59';
          context.lineWidth = 1;
          context.stroke();
        };
        const drawMeta = (label: string, value: string, x: number, y: number, width: number, height: number, accent: string, fontSize = 17) => {
          roundedCard(x, y, width, height);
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

        drawMeta('ASSET', `${setup.assetName} (${setup.symbol})`, 430, 20, 270, 72, '#f8fafc', 17);
        drawMeta('TIMEFRAME', setup.timeframe, 712, 20, 145, 72, '#bfdbfe', 19);
        drawMeta('DIRECTION', setup.direction, 869, 20, 170, 72, setup.direction === 'SELL' ? '#fb7185' : '#4ade80', 19);
        drawMeta('SIGNAL TIME', formatDateTime(setup.confirmationEpoch), 1051, 20, 361, 72, '#f8fafc', 16);

        const priceCards = [
          { label: 'ENTRY PRICE', value: fmt(setup.entry), color: '#bfdbfe' },
          { label: 'BREAK LEVEL', value: fmt((setup.zoneLow + setup.zoneHigh) / 2), color: '#fbbf24' },
          { label: 'RETEST ZONE', value: `${fmt(setup.zoneLow)} – ${fmt(setup.zoneHigh)}`, color: '#c4b5fd' },
          { label: targetReached ? '✓ TAKE PROFIT HIT' : 'TAKE PROFIT', value: fmt(setup.target), color: '#4ade80' },
          { label: stopTouched ? '✓ STOP LOSS TOUCHED' : 'STOP LOSS', value: fmt(setup.stopLoss), color: '#fb7185' },
        ];
        const cardGap = 12;
        const cardWidth = (W - 56 - cardGap * 4) / 5;
        priceCards.forEach((card, index) => {
          drawMeta(card.label, card.value, 28 + index * (cardWidth + cardGap), 108, cardWidth, 82, card.color, 22);
        });

        context.fillStyle = '#1c2d45';
        context.fillRect(0, HEADER_HEIGHT - 1, W, 1);
        context.drawImage(image, 0, HEADER_HEIGHT, W, H);
        const png = await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not create chart image.')), 'image/png'));
        const safeSymbol = setup.symbol.replace(/[^a-z0-9_-]/gi, '-');
        const file = new File([png], `SuperTechAI-${safeSymbol}-${setup.timeframe}-BreakRetest.png`, { type: 'image/png' });
        const downloadImage = () => {
          const url = URL.createObjectURL(png); const link = document.createElement('a');
          link.href = url; link.download = file.name; document.body.appendChild(link); link.click(); link.remove();
          window.setTimeout(() => URL.revokeObjectURL(url), 1500);
        };
        if (share && navigator.share && (!navigator.canShare || navigator.canShare({ files: [file] }))) {
          try {
            await navigator.share({ title: `SuperTech AI · ${setup.symbol} ${setup.timeframe}`, text: `${setup.direction} Break & Retest · ${formatDateTime(setup.confirmationEpoch)} · Entry ${fmt(setup.entry)} · Target ${fmt(setup.target)}${targetReached ? ' ✓ HIT' : ''} · Stop ${fmt(setup.stopLoss)}${stopTouched ? ' (touched)' : ''}`, files: [file] });
            setExportMessage('Chart shared successfully.');
          } catch (shareError) {
            if (shareError instanceof DOMException && shareError.name === 'AbortError') return;
            downloadImage();
            setExportMessage('Your browser could not open sharing. The chart image was downloaded instead.');
          }
        } else {
          downloadImage();
          setExportMessage(share ? 'Image downloaded. Attach it in WhatsApp or another app to share.' : 'Chart image downloaded.');
        }
      } finally { URL.revokeObjectURL(svgUrl); }
    } catch (error) { console.error('SuperTech AI Break & Retest chart export failed', error); setExportMessage(error instanceof Error ? error.message : 'Chart image could not be prepared.'); }
    finally { setExporting(false); }
  };
  const [clockEpoch, setClockEpoch] = useState(() => Math.floor(Date.now() / 1000));
  useEffect(() => {
    const timer = window.setInterval(() => setClockEpoch(Math.floor(Date.now() / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const data = candles.slice(-60);
  const latestCandle = data[data.length - 1];
  const candleCloseEpoch = latestCandle ? latestCandle.epoch + setup.granularity : 0;
  const secondsRemaining = Math.max(0, candleCloseEpoch - clockEpoch);
  const daysRemaining = Math.floor(secondsRemaining / 86400);
  const hoursRemaining = Math.floor((secondsRemaining % 86400) / 3600);
  const minutesRemaining = Math.floor((secondsRemaining % 3600) / 60);
  const secondsPart = secondsRemaining % 60;
  const countdown = daysRemaining > 0
    ? `${daysRemaining}d ${String(hoursRemaining).padStart(2, '0')}:${String(minutesRemaining).padStart(2, '0')}:${String(secondsPart).padStart(2, '0')}`
    : `${String(hoursRemaining).padStart(2, '0')}:${String(minutesRemaining).padStart(2, '0')}:${String(secondsPart).padStart(2, '0')}`;
  const closedData = candles.filter(c => c.epoch + setup.granularity <= clockEpoch).slice(-60);
  const swingHighs: Array<{ index: number; price: number }> = [];
  const swingLows: Array<{ index: number; price: number }> = [];
  for (let i = 2; i < closedData.length - 2; i++) {
    const candle = closedData[i];
    if ([closedData[i-2], closedData[i-1]].every(c => candle.high >= c.high)
      && [closedData[i+1], closedData[i+2]].every(c => candle.high > c.high)) swingHighs.push({ index: i, price: candle.high });
    if ([closedData[i-2], closedData[i-1]].every(c => candle.low <= c.low)
      && [closedData[i+1], closedData[i+2]].every(c => candle.low < c.low)) swingLows.push({ index: i, price: candle.low });
  }
  const lastTwoHighs = swingHighs.slice(-2);
  const lastTwoLows = swingLows.slice(-2);
  const highTag = lastTwoHighs.length === 2 ? (lastTwoHighs[1].price > lastTwoHighs[0].price ? 'HH' : lastTwoHighs[1].price < lastTwoHighs[0].price ? 'LH' : 'EQH') : '—';
  const lowTag = lastTwoLows.length === 2 ? (lastTwoLows[1].price > lastTwoLows[0].price ? 'HL' : lastTwoLows[1].price < lastTwoLows[0].price ? 'LL' : 'EQL') : '—';
  const structureLabel = highTag === 'HH' && lowTag === 'HL' ? 'Bullish structure'
    : highTag === 'LH' && lowTag === 'LL' ? 'Bearish structure'
    : highTag !== '—' && lowTag !== '—' ? 'Mixed / transitioning' : 'Structure developing';
  const lastClosed = closedData[closedData.length - 1];
  const lastRange = lastClosed ? Math.max(lastClosed.high - lastClosed.low, 1e-12) : 1;
  const bodyPercent = lastClosed ? Math.round(Math.abs(lastClosed.close - lastClosed.open) / lastRange * 100) : null;
  const candleRead = !lastClosed ? 'Waiting for closed candle'
    : (bodyPercent ?? 0) <= 15 ? 'Indecision candle'
    : lastClosed.close > lastClosed.open ? 'Bullish close' : lastClosed.close < lastClosed.open ? 'Bearish close' : 'Flat close';
  const wickRead = !lastClosed ? '—'
    : lastClosed.high - Math.max(lastClosed.open, lastClosed.close) > (Math.min(lastClosed.open, lastClosed.close) - lastClosed.low) * 1.5 ? 'Upper-wick rejection'
    : Math.min(lastClosed.open, lastClosed.close) - lastClosed.low > (lastClosed.high - Math.max(lastClosed.open, lastClosed.close)) * 1.5 ? 'Lower-wick rejection' : 'Balanced wicks';
  if (data.length < 2) return <div className="grid h-56 place-items-center text-sm text-slate-400">Waiting for candle history…</div>;
  const W = 1200;
  const H = fullscreen ? 650 : 340;
  const P = { top: 28, right: 112, bottom: 34, left: 22 };
  const values = data.flatMap(c => [c.high, c.low]).concat([setup.zoneLow, setup.zoneHigh, setup.stopLoss, setup.target, setup.entry]);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = Math.max(max - min, Math.abs(max) * 0.00001, 0.000001);
  const plotWidth = W - P.left - P.right;
  const candleSlots = Math.max(1, data.length - 1) + 7;
  const x = (i: number) => P.left + i / candleSlots * plotWidth;
  const y = (v: number) => P.top + (max - v) / range * (H - P.top - P.bottom);
  const body = Math.max(5, Math.min(18, (W - P.left - P.right) / data.length * 0.62));
  const breakIndex = Math.max(0, data.findIndex(c => c.epoch >= setup.breakEpoch));
  const confirmIndex = Math.max(0, data.findIndex(c => c.epoch >= setup.confirmationEpoch));
  const zoneX = x(breakIndex);
  const zoneY = y(setup.zoneHigh);
  const zoneH = Math.max(3, y(setup.zoneLow) - zoneY);
  const bullish = setup.direction === 'BUY';
  const accent = bullish ? '#34d399' : '#fb7185';
  const grid = Array.from({ length: 6 }, (_, i) => max - range * i / 5);
  const fmt = (n: number) => formatPrice(n, 5);
  return <div className="w-full bg-[#080e19]">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#0b1422] px-3 py-2.5">
      <div className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-black tracking-wide ${bullish ? 'border-emerald-300/40 bg-emerald-500/15 text-emerald-300' : 'border-rose-300/40 bg-rose-500/15 text-rose-300'}`}>
        {bullish ? <ArrowUpRight className="h-4 w-4"/> : <ArrowDownRight className="h-4 w-4"/>}
        {bullish ? 'BUY' : 'SELL'} SETUP
      </div>
      <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
        <button type="button" onClick={() => void exportChartImage(true)} disabled={exporting} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-amber-300/40 bg-amber-300/10 px-2.5 text-[11px] font-semibold text-amber-100 hover:bg-amber-300/20 disabled:opacity-50" aria-label="Share chart image"><Share2 className="h-3.5 w-3.5"/>{exporting ? 'Preparing…' : 'Share image'}</button>
        <button type="button" onClick={() => void exportChartImage(false)} disabled={exporting} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/20 bg-white/[0.04] px-2.5 text-[11px] font-semibold text-slate-200 hover:bg-white/10 disabled:opacity-50" aria-label="Download chart image"><Download className="h-3.5 w-3.5"/>Download</button>
        {exportMessage && <span role="status" className="max-w-xs text-[10px] leading-relaxed text-cyan-200">{exportMessage}</span>}
      </div>
      {!fullscreen && <div className="flex shrink-0 items-center gap-1.5">
        <button type="button" onClick={()=>setZoom(v=>Math.max(1,v-0.25))} disabled={zoom<=1} className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-[#111c2c] text-white disabled:opacity-35" aria-label="Zoom out chart"><ZoomOut className="h-4 w-4"/></button>
        <span className="min-w-9 rounded-md bg-[#111c2c] px-1.5 py-1.5 text-center text-[10px] font-semibold text-white">{zoom.toFixed(2)}×</span>
        <button type="button" onClick={()=>setZoom(v=>Math.min(2,v+0.25))} disabled={zoom>=2} className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-[#111c2c] text-white disabled:opacity-35" aria-label="Zoom in chart"><ZoomIn className="h-4 w-4"/></button>
        <button type="button" onClick={onExpand} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/15 bg-[#111c2c] px-2.5 text-[11px] font-semibold text-white hover:border-amber-300/60" aria-label="Open chart full screen"><Maximize2 className="h-3.5 w-3.5"/> Full screen</button>
      </div>}
    </div>
    {latestCandle && <div className="flex justify-end border-b border-white/5 bg-[#080e19] px-3 py-2">
      <div className="rounded-lg border border-cyan-300/25 bg-[#071827] px-3 py-1.5 text-right">
        <p className="text-[9px] font-bold uppercase tracking-[0.16em] text-cyan-200/75">Live candle · closes in</p>
        <p className="font-mono text-sm font-black tabular-nums text-cyan-100">{secondsRemaining === 0 ? '00:00:00 · updating' : countdown}</p>
      </div>
    </div>}
    <div className="w-full overflow-x-auto">
    <svg ref={chartSvgRef} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Live pure price action chart showing ${setup.direction} break and retest in one zone, closed-candle confirmation and 5R risk/reward target`} style={{ width: fullscreen ? '100%' : `${zoom*100}%`, minWidth: fullscreen ? '760px' : '560px', height: fullscreen ? 'min(68vh, 650px)' : 'auto', display: 'block' }}>
      <defs>
        <linearGradient id={`zone-${setup.key.replace(/[^a-zA-Z0-9]/g,'')}`} x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor={accent} stopOpacity=".25"/><stop offset="100%" stopColor={accent} stopOpacity=".07"/></linearGradient>
      </defs>
      {grid.map((v,i)=><g key={i}><line x1={P.left} x2={W-P.right} y1={y(v)} y2={y(v)} stroke="#94a3b8" strokeOpacity=".13" strokeDasharray="3 8"/><text x={W-P.right+9} y={y(v)+4} fill="#94a3b8" fontSize="13">{fmt(v)}</text></g>)}
      <rect x={zoneX} y={zoneY} width={Math.max(12,W-P.right-zoneX)} height={zoneH} fill={`url(#zone-${setup.key.replace(/[^a-zA-Z0-9]/g,'')})`} stroke={accent} strokeWidth="2" rx="3"/>
      <text x={Math.min(W-P.right-150,zoneX+8)} y={Math.max(P.top+15,zoneY-8)} fill={accent} fontSize="13" fontWeight="800">{bullish ? 'BROKEN RESISTANCE → SUPPORT' : 'BROKEN SUPPORT → RESISTANCE'}</text>
      <line x1={P.left} x2={W-P.right} y1={y(setup.stopLoss)} y2={y(setup.stopLoss)} stroke="#fb7185" strokeWidth="2" strokeDasharray="8 6"/>
      <rect x={W-P.right+4} y={y(setup.stopLoss)-12} width="104" height="24" rx="4" fill="#be123c"/><text x={W-P.right+56} y={y(setup.stopLoss)+4} textAnchor="middle" fill="#fff" fontSize="12" fontWeight="800">STOP {fmt(setup.stopLoss)}</text>
      <line x1={P.left} x2={W-P.right} y1={y(setup.target)} y2={y(setup.target)} stroke="#fbbf24" strokeWidth="2" strokeDasharray="8 6"/>
      <rect x={W-P.right+4} y={y(setup.target)-12} width="104" height="24" rx="4" fill="#b7791f"/><text x={W-P.right+56} y={y(setup.target)+4} textAnchor="middle" fill="#fff" fontSize="12" fontWeight="800">TARGET {fmt(setup.target)}</text>
      {data.map((c,i)=>{const up=c.close>=c.open;const color=up?'#34d399':'#fb7185';const top=y(Math.max(c.open,c.close));const bottom=y(Math.min(c.open,c.close));return <g key={c.epoch}><line x1={x(i)} x2={x(i)} y1={y(c.high)} y2={y(c.low)} stroke={color} strokeWidth="2"/><rect x={x(i)-body/2} y={top} width={body} height={Math.max(2,bottom-top)} rx="1.2" fill={color}/></g>;})}
      {targetHitEpoch != null && (() => { const index = data.findIndex((candle) => candle.epoch === targetHitEpoch); if (index < 0) return null; const cx = x(index); const cy = y(setup.target); return <g pointerEvents="none" aria-label="Take profit touched"><circle cx={cx} cy={cy} r="13" fill="#facc15" stroke="#fff7cc" strokeWidth="2"/><path d={`M ${cx-5} ${cy} l 3 4 l 7 -8`} fill="none" stroke="#422006" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/><text x={cx} y={cy-20} textAnchor="middle" fill="#fde68a" fontSize="12" fontWeight="900">TARGET HIT</text></g>; })()}
      {(() => { const index = confirmIndex; const candle = data[index]; if (!candle) return null; const cy = y(setup.confirmationPrice); const labelY = bullish ? cy + 12 : cy - 30; const labelWidth = 54; const labelX = Math.max(P.left, Math.min(W - P.right - labelWidth, x(index) - labelWidth / 2)); const label = bullish ? 'BUY' : 'SELL'; return <g><line x1={x(index)} x2={x(index)} y1={P.top} y2={H-P.bottom} stroke={accent} strokeOpacity=".45" strokeDasharray="4 6"/><circle cx={x(index)} cy={cy} r={6} fill={accent} stroke="#08111f" strokeWidth="2"/><rect x={labelX} y={labelY} width={labelWidth} height="21" rx="5" fill={accent}/><text x={labelX+labelWidth/2} y={labelY+14} textAnchor="middle" fill="#07111d" fontSize="10" fontWeight="800">{label}</text></g>; })()}
      <line x1={P.left} x2={W-P.right} y1={y(setup.entry)} y2={y(setup.entry)} stroke="#e2e8f0" strokeWidth="1.8" strokeDasharray="3 5" opacity=".95"/><rect x={W-P.right+4} y={y(setup.entry)-12} width="104" height="24" rx="4" fill="#475569"/><text x={W-P.right+56} y={y(setup.entry)+4} textAnchor="middle" fill="#fff" fontSize="12" fontWeight="800">ENTRY {fmt(setup.entry)}</text>
      <text x={P.left+6} y={H-10} fill="#64748b" fontSize="11" fontWeight="700">SUPERTECH AI · PURE PRICE ACTION · {setup.timeframe}</text>
    </svg>
    </div>
    <div className="grid grid-cols-2 gap-2 border-t border-white/10 bg-[#0b1422] p-3 sm:grid-cols-4">
      <div className="min-w-0 rounded-lg border border-white/10 bg-white/[0.035] p-3">
        <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Market structure</p>
        <p className={`mt-1 text-xs font-black ${structureLabel === 'Bullish structure' ? 'text-emerald-300' : structureLabel === 'Bearish structure' ? 'text-rose-300' : 'text-amber-200'}`}>{structureLabel}</p>
        <p className="mt-1 text-[10px] text-slate-500">Confirmed swing sequence</p>
      </div>
      <div className="min-w-0 rounded-lg border border-white/10 bg-white/[0.035] p-3">
        <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Swing high</p>
        <p className="mt-1 text-xs font-black text-white">{highTag} · {lastTwoHighs.length ? fmt(lastTwoHighs[1].price) : 'Building'}</p>
        <p className="mt-1 text-[10px] text-slate-500">HH higher · LH lower</p>
      </div>
      <div className="min-w-0 rounded-lg border border-white/10 bg-white/[0.035] p-3">
        <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Swing low</p>
        <p className="mt-1 text-xs font-black text-white">{lowTag} · {lastTwoLows.length ? fmt(lastTwoLows[1].price) : 'Building'}</p>
        <p className="mt-1 text-[10px] text-slate-500">HL higher · LL lower</p>
      </div>
      <div className="min-w-0 rounded-lg border border-white/10 bg-white/[0.035] p-3">
        <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Last closed candle</p>
        <p className="mt-1 text-xs font-black text-white">{candleRead}</p>
        <p className="mt-1 text-[10px] text-slate-400">{bodyPercent == null ? '—' : `${bodyPercent}% body`} · {wickRead}</p>
      </div>
    </div>
    <p className="border-t border-white/5 bg-[#080e19] px-3 py-2 text-[10px] text-slate-500">Pure price action readings use confirmed candle highs, lows and closes only. They are context, not additional BUY/SELL signals.</p>
  </div>;
}



export function BreakRetestPanel({ assets, states, prices, selectedSetupKey, onOpenDashboard }: Props) {
  const [direction, setDirection] = useState<'ALL' | 'BUY' | 'SELL'>('ALL');
  const [expanded, setExpanded] = useState<BreakRetestSetup | null>(null);
  const setups = useMemo(() => buildBreakRetestSetups(assets, states), [assets, states]);
  const visible = setups.filter(item => direction === 'ALL' || item.direction === direction);
  useEffect(() => {
    if (!selectedSetupKey) return;
    const match = setups.find(item => item.key === selectedSetupKey);
    if (match) setExpanded(match);
  }, [selectedSetupKey, setups]);
  const timeframes = new Set(Object.values(states).flatMap(byTf => Object.values(byTf).filter(s => s.candles.length > 0).map(s => s.granularity))).size;
  const assetCount = new Set(Object.keys(states)).size;
  const candlesFor = (item: BreakRetestSetup) => {
    const state = states[item.symbol]?.[item.granularity];
    // Show the still-forming candle as well as closed candles in Break & Retest charts.
    return state?.chartCandles?.length ? state.chartCandles : state?.candles ?? [];
  };
  return <section id="break-retest-panel" className="mt-8 space-y-6">
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div><p className="text-xs font-semibold uppercase tracking-[0.2em] text-accent">Pure price action scanner</p><h2 className="mt-1 text-2xl font-semibold tracking-tight text-ink">Break &amp; Retest Setups</h2><p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-2">Clean candlestick charts only. No moving averages, Bollinger Bands, oscillators or indicator overlays. Every call requires a break and retest in the same zone, followed by a candle that closes beyond the rejection candle.</p></div>
      <div className="flex items-center gap-2 rounded-xl border border-line/10 bg-surface/[0.04] px-3 py-2 text-xs text-ink-2"><RefreshCw className="h-3.5 w-3.5 text-accent"/> Live scan · all loaded markets</div>
    </div>
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      <div className="rounded-xl border border-line/10 bg-surface/[0.04] p-4"><p className="text-xs text-ink-2">Markets scanned</p><p className="mt-1 text-2xl font-semibold text-ink">{assetCount}</p></div>
      <div className="rounded-xl border border-line/10 bg-surface/[0.04] p-4"><p className="text-xs text-ink-2">Timeframes active</p><p className="mt-1 text-2xl font-semibold text-ink">{timeframes}/10</p></div>
      <div className="col-span-2 rounded-xl border border-line/10 bg-surface/[0.04] p-4 sm:col-span-1"><p className="text-xs text-ink-2">Confirmed setups</p><p className="mt-1 text-2xl font-semibold text-ink">{setups.length}</p></div>
    </div>
    <div className="flex flex-wrap gap-2">{(['ALL','BUY','SELL'] as const).map(value=><button key={value} onClick={()=>setDirection(value)} className={`rounded-lg border px-4 py-2 text-sm font-medium transition ${direction===value?'border-accent/50 bg-accent/10 text-ink':'border-line/10 text-ink-2 hover:text-ink'}`}>{value==='ALL'?'All setups':value}</button>)}</div>
    {visible.length===0?<div className="rounded-2xl border border-dashed border-line/20 bg-surface/[0.025] px-5 py-12 text-center"><Waves className="mx-auto h-8 w-8 text-ink-2"/><h3 className="mt-3 font-semibold text-ink">No confirmed setups yet</h3><p className="mx-auto mt-2 max-w-md text-sm text-ink-2">The scanner keeps watching the available assets and timeframes. A zone touch alone will never trigger a trade call.</p></div>:<div className="grid gap-5 xl:grid-cols-2">
      {visible.map(item=>{const price=prices[item.symbol]??item.entry;const Icon=item.direction==='BUY'?ArrowUpRight:ArrowDownRight;return <article key={item.key} className="min-w-0 overflow-hidden rounded-2xl border border-line/15 bg-surface/[0.045] shadow-sm">
        <div className="flex items-start justify-between gap-3 p-4"><div><div className="flex flex-wrap items-center gap-2"><span className={`rounded-md px-2 py-1 text-xs font-bold ${item.direction==='BUY'?'bg-emerald-500/10 text-emerald-500':'bg-rose-500/10 text-rose-500'}`}><Icon className="mr-1 inline h-3.5 w-3.5"/>{item.direction} MARKET</span><span className="text-xs text-ink-2">{item.exchange} · {item.timeframe}</span></div><h3 className="mt-2 text-lg font-semibold text-ink">{item.assetName}</h3><p className="text-xs text-ink-2">{item.symbol}</p></div><div className="flex shrink-0 flex-col items-end gap-2"><span className="rounded-full border border-emerald-500/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-500">CONFIRMED</span><button type="button" onClick={() => onOpenDashboard(item.symbol, item.granularity)} className="rounded-lg bg-accent px-3 py-2 text-[11px] font-bold text-canvas">VIEW ON DASHBOARD</button></div></div>
        <PriceActionChart setup={item} candles={candlesFor(item)} onExpand={()=>setExpanded(item)}/>
        <div className="grid grid-cols-2 gap-2 p-4 sm:grid-cols-3"><div className="rounded-lg border border-accent/20 bg-surface/[0.06] p-3"><p className="flex items-center gap-1 text-[11px] font-semibold text-ink-2"><Clock3 className="h-3 w-3"/> SIGNAL CALLED</p><p className="mt-1 text-sm font-bold tabular-nums text-ink">{formatDateTime(item.confirmationEpoch)}</p></div><div className="rounded-lg border border-white/15 bg-surface/[0.06] p-3"><p className="text-[11px] font-semibold text-ink-2">ENTRY PRICE AT SIGNAL</p><p className="mt-1 text-sm font-bold tabular-nums text-ink">{formatPrice(item.entry,5)}</p></div><div className="rounded-lg bg-surface/[0.06] p-3"><p className="text-[11px] text-ink-2">LIVE MARKET PRICE</p><p className="mt-1 text-sm font-semibold tabular-nums text-ink">{formatPrice(price,5)}</p></div><div className="rounded-lg bg-surface/[0.06] p-3"><p className="text-[11px] text-ink-2">RETEST ZONE</p><p className="mt-1 text-sm font-semibold tabular-nums text-ink">{formatPrice(item.zoneLow,5)} – {formatPrice(item.zoneHigh,5)}</p></div><div className="rounded-lg border border-rose-500/20 bg-surface/[0.06] p-3"><p className="text-[11px] font-semibold text-ink-2">STOP LOSS</p><p className="mt-1 text-sm font-bold tabular-nums text-rose-500">{formatPrice(item.stopLoss,5)}</p></div><div className="rounded-lg border border-emerald-500/20 bg-surface/[0.06] p-3"><p className="text-[11px] font-semibold text-ink-2"><Target className="mr-1 inline h-3 w-3"/> PRICE TARGET · 5R</p><p className="mt-1 text-sm font-bold tabular-nums text-emerald-500">{formatPrice(item.target,5)}</p></div></div>
        
      </article>;})}
    </div>}
    {expanded&&<div className="fixed inset-0 z-[100] flex flex-col bg-[#050a12] text-white" role="dialog" aria-modal="true" aria-label={`Full-screen ${expanded.assetName} price action chart`}>
      <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3 sm:px-6"><div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-[0.18em] text-amber-300">Break &amp; Retest · Pure Price Action</p><h2 className="truncate text-lg font-bold">{expanded.assetName} <span className="text-sm font-medium text-slate-400">· {expanded.timeframe} · {expanded.direction}</span></h2><p className="mt-1 text-xs font-semibold text-slate-300">SIGNAL CALLED: {formatDateTime(expanded.confirmationEpoch)}</p></div><button type="button" onClick={()=>setExpanded(null)} className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/20 bg-white/5 hover:bg-white/10" aria-label="Close full-screen chart"><X className="h-5 w-5"/></button></div>
      <div className="flex-1 min-h-0 overflow-auto p-2 sm:p-5"><div className="mx-auto flex min-h-full max-w-[1800px] flex-col"><div className={`mb-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 px-4 py-3 ${expanded.direction==='BUY'?'border-emerald-400/70 bg-emerald-500/15':'border-rose-400/70 bg-rose-500/15'}`}><div className="flex items-center gap-3"><div className={`rounded-xl p-2 ${expanded.direction==='BUY'?'bg-emerald-500 text-[#04130d]':'bg-rose-500 text-white'}`}>{expanded.direction==='BUY'?<ArrowUpRight className="h-7 w-7"/>:<ArrowDownRight className="h-7 w-7"/>}</div><div><p className="text-xs font-bold uppercase tracking-widest text-slate-300">Confirmed trade direction</p><p className={`text-2xl font-black tracking-wide ${expanded.direction==='BUY'?'text-emerald-300':'text-rose-300'}`}>{expanded.direction==='BUY'?'BUY · UP':'SELL · DOWN'}</p></div></div></div><div className="w-full shrink-0"><PriceActionChart setup={expanded} candles={candlesFor(expanded)} fullscreen/></div><div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6"><div className="rounded-xl border border-amber-300/30 bg-amber-300/10 p-3"><p className="text-xs font-bold text-amber-200">SIGNAL CALLED</p><p className="mt-1 text-sm font-semibold tabular-nums">{formatDateTime(expanded.confirmationEpoch)}</p></div><div className="rounded-xl border border-white/15 bg-white/[0.04] p-3"><p className="text-xs text-slate-400">ENTRY PRICE AT SIGNAL</p><p className="mt-1 font-semibold tabular-nums">{formatPrice(expanded.entry,5)}</p></div><div className="rounded-xl border border-white/10 bg-white/[0.04] p-3"><p className="text-xs text-slate-400">LIVE MARKET PRICE</p><p className="mt-1 font-semibold tabular-nums">{formatPrice(prices[expanded.symbol]??expanded.entry,5)}</p></div><div className="rounded-xl border border-white/10 bg-white/[0.04] p-3"><p className="text-xs text-slate-400">RETEST ZONE</p><p className="mt-1 font-semibold tabular-nums">{formatPrice(expanded.zoneLow,5)} – {formatPrice(expanded.zoneHigh,5)}</p></div><div className="rounded-xl border border-rose-400/30 bg-rose-500/10 p-3"><p className="text-xs font-bold text-rose-300">STOP LOSS</p><p className="mt-1 font-semibold tabular-nums text-rose-300">{formatPrice(expanded.stopLoss,5)}</p></div><div className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-3"><p className="text-xs font-bold text-emerald-300">PRICE TARGET · 5R</p><p className="mt-1 font-semibold tabular-nums text-emerald-300">{formatPrice(expanded.target,5)}</p></div></div></div></div>
    </div>}
  </section>;
}
