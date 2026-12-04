import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { saveBubble, markBubble } from '@/lib/bubbleHistory';
import { ArrowDownRight, ArrowUpRight, ShieldAlert, Target, X } from 'lucide-react';
import type { Toast } from '@/hooks/useSignalAlerts';
import { formatPrice, formatDateTime } from '@/lib/sma';

type Props = { toasts: Toast[]; onDismiss: (id: string) => void; onOpenChart: (symbol: string, granularity: number, chartTargetId?: string, selectedSignalKey?: string) => void };

export function Toasts({ toasts, onDismiss, onOpenChart }: Props) {
  useEffect(() => { toasts.forEach(saveBubble); }, [toasts]);
  const visibleToasts = toasts.slice(0, 4);
  const signals = visibleToasts.filter((toast) => toast.kind === 'signal' || toast.kind === 'reversal' || toast.kind === 'break-retest');
  const hits = visibleToasts.filter((toast) => toast.kind === 'hit');
  return <>
    <div aria-live="polite" className="pointer-events-none fixed inset-0 z-[70] overflow-hidden">
      {signals.map((toast, index) => <SignalBubble key={toast.id} toast={toast} index={index} onDismiss={onDismiss} onOpenChart={onOpenChart} />)}
      {hits.map((toast, index) => <HitBubble key={toast.id} toast={toast} index={index + signals.length} onDismiss={onDismiss} onOpenChart={onOpenChart} />)}
    </div>
  </>;
}



type BubbleSound = 'pop' | 'open' | 'push';

function playBubbleSound(kind: BubbleSound) {
  try {
    const AudioContextClass = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;
    const context = new AudioContextClass();
    const now = context.currentTime;
    const makeTone = (frequency: number, endFrequency: number, start: number, duration: number, wave: OscillatorType, volume: number) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = wave;
      oscillator.frequency.setValueAtTime(frequency, now + start);
      oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, endFrequency), now + start + duration);
      gain.gain.setValueAtTime(0.0001, now + start);
      gain.gain.exponentialRampToValueAtTime(volume, now + start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + start + duration);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(now + start);
      oscillator.stop(now + start + duration + 0.02);
    };
    if (kind === 'pop') {
      makeTone(360, 720, 0, 0.09, 'sine', 0.12);
      makeTone(740, 180, 0.07, 0.18, 'sine', 0.2);
      makeTone(1200, 600, 0.11, 0.12, 'triangle', 0.07);
    }
    else if (kind === 'open') {
      makeTone(520, 690, 0, 0.12, 'triangle', 0.12);
      makeTone(760, 980, 0.095, 0.15, 'sine', 0.1);
    } else makeTone(260, 95, 0, 0.11, 'triangle', 0.075);
    window.setTimeout(() => { void context.close().catch(() => undefined); }, 500);
    if (context.state === 'suspended') void context.resume();
  } catch {
    // Audio is an enhancement; gestures and visual feedback still work when audio is unavailable.
  }
}

function useBubbleGestures(toastId: string, onDismiss: (id: string) => void, onOpen: () => void) {
  const tapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTap = useRef(0);
  const pointerStart = useRef<{ x: number; y: number } | null>(null);
  const [exitDirection, setExitDirection] = useState<'up' | 'left' | 'right' | null>(null);
  const [exitMode, setExitMode] = useState<'pop' | 'push' | null>(null);
  const [burst, setBurst] = useState(false);

  useEffect(() => () => { if (tapTimer.current) clearTimeout(tapTimer.current); }, []);

  const dismiss = (direction: 'up' | 'left' | 'right', mode: 'pop' | 'push' = 'push') => {
    if (tapTimer.current) clearTimeout(tapTimer.current);
    tapTimer.current = null;
    markBubble(toastId, 'dismissed');
    setExitMode(mode);
    if (mode === 'pop') {
      setBurst(true);
      try { if ('vibrate' in navigator) navigator.vibrate([12, 24, 10]); } catch { /* Haptics are optional. */ }
    }
    playBubbleSound(mode);
    setExitDirection(direction);
    window.setTimeout(() => onDismiss(toastId), mode === 'pop' ? 1580 : 220);
  };

  const onPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    pointerStart.current = { x: event.clientX, y: event.clientY };
    try { if ('vibrate' in navigator) navigator.vibrate(7); } catch { /* Haptics are optional. */ }
  };

  const onPointerUp = (event: PointerEvent<HTMLButtonElement>) => {
    if (!pointerStart.current) return;
    const dx = event.clientX - pointerStart.current.x;
    const dy = event.clientY - pointerStart.current.y;
    pointerStart.current = null;
    if (Math.max(Math.abs(dx), Math.abs(dy)) > 38) {
      dismiss(Math.abs(dy) >= Math.abs(dx) ? 'up' : (dx < 0 ? 'left' : 'right'), 'push');
      return;
    }
    const now = Date.now();
    if (now - lastTap.current < 300) {
      if (tapTimer.current) clearTimeout(tapTimer.current);
      tapTimer.current = null;
      lastTap.current = 0;
      markBubble(toastId, 'opened');
      playBubbleSound('open');
      onOpen();
      return;
    }
    lastTap.current = now;
    tapTimer.current = setTimeout(() => {
      tapTimer.current = null;
      dismiss('up', 'pop');
    }, 300);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (tapTimer.current) clearTimeout(tapTimer.current);
      tapTimer.current = null;
      markBubble(toastId, 'opened');
      playBubbleSound('open');
      onOpen();
    }
  };

  const style: React.CSSProperties = exitDirection
    ? exitMode === 'pop'
      // Let the CSS pop keyframes own transform and opacity. Inline values here
      // would override the keyframes and make the burst disappear instantly.
      ? { animationPlayState: 'running', transition: 'none', pointerEvents: 'none' }
      : {
          animationPlayState: 'paused',
          transition: 'transform 220ms ease, opacity 220ms ease',
          transform: exitDirection === 'up' ? 'translate(-50%, -120vh) scale(.72)' : `translate(calc(-50% + ${exitDirection === 'left' ? '-120vw' : '120vw'}), 0) scale(.72)`,
          opacity: 0,
          pointerEvents: 'none',
        }
    : {};

  return { onPointerDown, onPointerUp, onKeyDown, style, exiting: !!exitDirection, burst };
}


const CONFETTI_COLORS = [
  '#FF3B6B', '#FF8A00', '#FFD400', '#8BE000', '#00D68F', '#00D5FF',
  '#278BFF', '#6657FF', '#A855F7', '#F044D8', '#FF6EC7', '#FFFFFF',
  '#F7B7D2', '#9BF6FF', '#B8F28B', '#FFD6A5',
];
const CONFETTI_PARTICLES = Array.from({ length: 76 }, (_, index) => {
  const angle = (index / 76) * Math.PI * 2 + (index % 3) * 0.035;
  const radius = 150 + (index % 8) * 23 + (index % 2) * 12;
  return {
    x: Math.round(Math.cos(angle) * radius),
    y: Math.round(Math.sin(angle) * radius),
    rotate: (index * 67) % 720 - 360,
    delay: 260 + (index % 9) * 13,
    color: CONFETTI_COLORS[index % CONFETTI_COLORS.length],
  };
});
const WATER_DROPLETS = Array.from({ length: 20 }, (_, index) => {
  const angle = (index / 20) * Math.PI * 2;
  const radius = 48 + (index % 4) * 12;
  return {
    x: Math.round(Math.cos(angle) * radius),
    y: Math.round(Math.sin(angle) * radius),
    delay: (index % 5) * 12,
    size: 5 + (index % 4) * 2,
  };
});

function WaterBubbleBurst() {
  return <span aria-hidden="true" className="supertech-water-burst pointer-events-none absolute inset-0 z-20 overflow-visible">
    <i className="supertech-water-ring supertech-water-ring-one" />
    <i className="supertech-water-ring supertech-water-ring-two" />
    {WATER_DROPLETS.map((drop, index) => <i key={index} className="supertech-water-drop" style={{
      '--water-x': `${drop.x}px`,
      '--water-y': `${drop.y}px`,
      '--water-delay': `${drop.delay}ms`,
      '--water-size': `${drop.size}px`,
    } as React.CSSProperties} />)}
  </span>;
}

function ConfettiBurst() {
  return <span aria-hidden="true" className="pointer-events-none absolute inset-0 z-30 overflow-visible">
    {CONFETTI_PARTICLES.map((particle, index) => (
      <i key={index} className="supertech-bubble-confetti" style={{
        '--confetti-x': `${particle.x}px`,
        '--confetti-y': `${particle.y}px`,
        '--confetti-rotate': `${particle.rotate}deg`,
        '--confetti-color': particle.color,
        animationDelay: `${particle.delay}ms`,
      } as React.CSSProperties} />
    ))}
  </span>;
}

function SignalBubble({ toast, index, onDismiss, onOpenChart }: { toast: Toast; index: number; onDismiss: (id: string) => void; onOpenChart: (symbol: string, granularity: number, chartTargetId?: string, selectedSignalKey?: string) => void }) {
  const [open, setOpen] = useState(false);
  const gestures = useBubbleGestures(toast.id, onDismiss, () => setOpen(true));
  const buy = toast.direction === 'BUY';
  const displayName = toast.assetName || toast.symbol;
  const bubbleSize = Math.min(132, Math.max(104, 88 + displayName.length * 1.4));
  return <>
    <button type="button" aria-label={`Open ${toast.direction} ${toast.timeframe} signal details`} {...gestures}
      className={`signal-bubble ${gestures.burst ? 'is-popping' : ''} pointer-events-auto absolute flex -translate-x-1/2 flex-col items-center justify-center gap-0.5 overflow-visible rounded-full border-2 px-3 py-3 shadow-[0_0_30px_-8px] backdrop-blur-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${buy ? 'border-up/80 bg-up/15 text-up shadow-up/40' : 'border-down/80 bg-down/15 text-down shadow-down/40'}`}
      style={{ width: bubbleSize, height: bubbleSize, left: index % 2 === 0 ? '25%' : '75%', bottom: '-150px', animationDelay: `${index * 850}ms`, animationPlayState: open || gestures.exiting ? 'paused' : 'running', ...gestures.style }} onAnimationEnd={() => { if (!open && !gestures.exiting) { markBubble(toast.id, 'expired'); onDismiss(toast.id); } }}>
      {gestures.burst && <><WaterBubbleBurst /><ConfettiBurst /></>}
      <span className="bubble-face pointer-events-none relative z-10 flex flex-col items-center justify-center gap-0.5">
        {buy ? <ArrowUpRight className="h-7 w-7" strokeWidth={2.6} /> : <ArrowDownRight className="h-7 w-7" strokeWidth={2.6} />}
        <span className="text-sm font-black tracking-wider">{toast.direction}</span>
        <span className="text-[10px] font-bold tracking-[0.16em] opacity-85">{toast.kind === 'break-retest' ? 'BREAK & RETEST' : toast.timeframe}</span>
        <BubbleAssetName name={displayName} size={bubbleSize} id={toast.id} />
        <span className="bubble-pop-hint">✦ TAP TO POP ✦</span>
      </span>
    </button>
    {open && <SignalDetails toast={toast} onClose={() => setOpen(false)} onDismiss={() => onDismiss(toast.id)} onOpenChart={() => onOpenChart(toast.symbol, toast.granularity, toast.chartTargetId, toast.id.startsWith('super:') ? toast.id.slice(6) : undefined)} />}
  </>;
}


function HitBubble({ toast, index, onDismiss, onOpenChart }: { toast: Toast; index: number; onDismiss: (id: string) => void; onOpenChart: (symbol: string, granularity: number, chartTargetId?: string) => void }) {
  const [open, setOpen] = useState(false);
  const gestures = useBubbleGestures(toast.id, onDismiss, () => setOpen(true));
  const isStop = toast.tone === 'STOP';
  const hitLabel = toast.tag.split('|').pop() ?? 'TARGET';
  const displayName = toast.assetName || toast.symbol;
  const bubbleSize = Math.min(132, Math.max(104, 88 + displayName.length * 1.4));
  return <>
    <button type="button" aria-label={`Open ${toast.message} details for ${toast.symbol}`} {...gestures}
      className={`signal-bubble ${gestures.burst ? 'is-popping' : ''} pointer-events-auto absolute flex -translate-x-1/2 flex-col items-center justify-center gap-1 overflow-visible rounded-full border-2 px-3 py-3 shadow-[0_0_30px_-8px] backdrop-blur-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${isStop ? 'border-down/80 bg-down/15 text-down shadow-down/40' : 'border-warn/80 bg-warn/15 text-warn shadow-warn/40'}`}
      style={{ width: bubbleSize, height: bubbleSize, left: index % 2 === 0 ? '25%' : '75%', bottom: '-150px', animationDelay: `${index * 850}ms`, animationPlayState: open || gestures.exiting ? 'paused' : 'running', ...gestures.style }} onAnimationEnd={() => { if (!open && !gestures.exiting) { markBubble(toast.id, 'expired'); onDismiss(toast.id); } }}>
      {gestures.burst && <><WaterBubbleBurst /><ConfettiBurst /></>}
      <span className="bubble-face pointer-events-none relative z-10 flex flex-col items-center justify-center gap-1">
        {isStop ? <ShieldAlert className="h-6 w-6" /> : <Target className="h-6 w-6" />}
        <span className="text-xs font-black tracking-wider">{isStop ? 'STOP' : hitLabel}</span>
        <BubbleAssetName name={displayName} size={bubbleSize} id={toast.id} />
        <span className="bubble-pop-hint">✦ TAP TO POP ✦</span>
      </span>
    </button>
    {open && <HitDetails toast={toast} onClose={() => setOpen(false)} onDismiss={() => onDismiss(toast.id)} onOpenChart={() => onOpenChart(toast.symbol, toast.granularity, toast.chartTargetId)} />}
  </>;
}

function BubbleAssetName({ name, size, id }: { name: string; size: number; id: string }) {
  const safeId = id.replace(/[^a-zA-Z0-9_-]/g, '');
  const pathId = `asset-smile-${safeId}`;
  const label = name.toUpperCase().trim();
  const fontSize = (label.length > 22 ? 5.5 : label.length > 17 ? 6.2 : label.length > 12 ? 7.2 : 8.2) * 3;
  const textWidth = Math.min(112, Math.max(42, label.length * fontSize * 0.62));
  return (
    <svg
      aria-label={name}
      role="img"
      viewBox="0 0 120 36"
      width={Math.max(76, size - 26)}
      height="32"
      className="pointer-events-none block shrink-0 overflow-hidden"
    >
      <defs><path id={pathId} d="M 4 5 Q 60 34 116 5" /></defs>
      <text
        fill="currentColor"
        fontSize={fontSize}
        fontWeight="900"
        letterSpacing=".35"
        textAnchor="middle"
        opacity=".98"
      >
        <textPath
          href={`#${pathId}`}
          startOffset="50%"
          textLength={textWidth}
          lengthAdjust="spacingAndGlyphs"
        >{label}</textPath>
      </text>
    </svg>
  );
}

function HitDetails({ toast, onClose, onDismiss, onOpenChart }: { toast: Toast; onClose: () => void; onDismiss: () => void; onOpenChart: () => void }) {
  return <div className="pointer-events-auto fixed inset-0 z-[90] flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm" onClick={onClose}>
    <section role="dialog" aria-modal="true" aria-label="Target or stop details" onClick={(event) => event.stopPropagation()} className="w-full max-w-sm rounded-3xl border border-line/30 bg-canvas p-5 shadow-2xl">
      <div className="flex items-start justify-between gap-3"><div><p className="text-[10px] font-bold uppercase tracking-[0.2em] text-ink-3">Trade update</p><h2 className={`mt-1 text-2xl font-black ${toast.tone === 'STOP' ? 'text-down' : 'text-up'}`}>{toast.message}</h2><p className="text-sm text-ink-2">{toast.assetName} ({toast.symbol}) · {toast.timeframe}</p></div><button type="button" onClick={onClose} aria-label="Close details" className="rounded-full p-2 text-ink-2 hover:bg-surface/10"><X className="h-5 w-5" /></button></div>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <Detail label="Hit price" value={formatPrice(toast.price, toast.digits)} tone={toast.tone === 'STOP' ? 'text-down' : 'text-up'} />
        <Detail label="Entry" value={formatPrice(toast.levels.entry, toast.digits)} />
        {toast.kind === 'break-retest' ? <><Detail label="Retest boundary" value={formatPrice(toast.levels.stopLoss, toast.digits)} /><Detail label="Previous swing target" value={formatPrice(toast.levels.tp1, toast.digits)} tone="text-up" /></> : <><Detail label="Stop-loss" value={formatPrice(toast.levels.stopLoss, toast.digits)} tone="text-down" /><Detail label="Take-profit 1" value={formatPrice(toast.levels.tp1, toast.digits)} tone="text-up" /><Detail label="Take-profit 2" value={formatPrice(toast.levels.tp2, toast.digits)} tone="text-up" /><Detail label="Take-profit 3" value={formatPrice(toast.levels.tp3, toast.digits)} tone="text-up" /></>}
      </div>
      <div className="mt-5 grid grid-cols-2 gap-2">
        <button type="button" onClick={onClose} className="min-w-0 rounded-xl border border-line/25 bg-surface/10 px-3 py-3 text-sm font-bold text-ink">Close</button>
        <button type="button" onClick={() => { onOpenChart(); onDismiss(); onClose(); }} className="min-w-0 rounded-xl bg-accent px-3 py-3 text-sm font-bold text-canvas">Open Chart</button>
      </div>
    </section>
  </div>;
}

function SignalDetails({ toast, onClose, onDismiss, onOpenChart }: { toast: Toast; onClose: () => void; onDismiss: () => void; onOpenChart: () => void }) {
  const buy = toast.direction === 'BUY';
  return <div className="pointer-events-auto fixed inset-0 z-[90] flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm" onClick={onClose}>
    <section role="dialog" aria-modal="true" aria-label="Signal details" onClick={(event) => event.stopPropagation()} className="w-full max-w-sm rounded-3xl border border-line/30 bg-canvas p-5 shadow-2xl">
      <div className="flex items-start justify-between gap-3"><div><p className="text-[10px] font-bold uppercase tracking-[0.2em] text-ink-3">{toast.kind === 'break-retest' ? 'Break & Retest alert' : 'Signal details'}</p><h2 className={`mt-1 text-2xl font-black ${buy ? 'text-up' : 'text-down'}`}>{toast.direction} · {toast.timeframe}</h2><p className="text-sm text-ink-2">{toast.assetName} ({toast.symbol})</p></div><button type="button" onClick={onClose} aria-label="Close details" className="rounded-full p-2 text-ink-2 hover:bg-surface/10"><X className="h-5 w-5" /></button></div>
      <p className="mt-3 text-xs text-ink-3">{toast.message}</p>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <Detail label="Market entry" value={formatPrice(toast.levels.entry, toast.digits)} />
        {toast.kind === 'break-retest' ? <>
          <Detail label="Retest-zone invalidation" value={formatPrice(toast.levels.stopLoss, toast.digits)} tone="text-down" />
          <Detail label="Previous swing target" value={formatPrice(toast.levels.tp1, toast.digits)} tone="text-up" />
          <Detail label="Confirmation" value={toast.direction === 'BUY' ? 'Higher high' : 'Lower low'} />
        </> : <>
          <Detail label="Stop-loss" value={formatPrice(toast.levels.stopLoss, toast.digits)} tone="text-down" />
          <Detail label="Take-profit 1" value={formatPrice(toast.levels.tp1, toast.digits)} tone="text-up" />
          <Detail label="Take-profit 2" value={formatPrice(toast.levels.tp2, toast.digits)} tone="text-up" />
          <Detail label="Take-profit 3" value={formatPrice(toast.levels.tp3, toast.digits)} tone="text-up" />
        </>}
        <Detail label="Signal time" value={formatDateTime(toast.at)} />
      </div>
      <div className="mt-5 grid grid-cols-2 gap-2">
        <button type="button" onClick={onClose} className="min-w-0 rounded-xl border border-line/25 bg-surface/10 px-3 py-3 text-sm font-bold text-ink">Close</button>
        <button type="button" onClick={() => { onOpenChart(); onDismiss(); onClose(); }} className="min-w-0 rounded-xl bg-accent px-3 py-3 text-sm font-bold text-canvas">Open Chart</button>
      </div>
    </section>
  </div>;
}

function Detail({ label, value, tone = 'text-ink' }: { label: string; value: string; tone?: string }) {
  return <div className="rounded-xl border border-line/15 bg-surface/[0.04] p-3"><div className="text-[10px] uppercase tracking-wider text-ink-3">{label}</div><div className={`mt-1 break-all font-mono text-sm font-bold tabular-nums ${tone}`}>{value}</div></div>;
}

