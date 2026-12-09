import { BrandAssembly } from '@/components/BrandAssembly';
import { Activity, Radio, TrendingDown, TrendingUp, Volume2 } from 'lucide-react';
import type { ConnectionStatus } from '@/lib/deriv';
import { formatDateTime } from '@/lib/sma';

const STATUS_META: Record<ConnectionStatus, { label: string; dot: string; text: string }> = {
  connecting: { label: 'Connecting', dot: 'bg-warn', text: 'text-warn' },
  open: { label: 'Live', dot: 'bg-up', text: 'text-up' },
  closed: { label: 'Disconnected', dot: 'bg-ink-3', text: 'text-ink-2' },
  reconnecting: { label: 'Reconnecting', dot: 'bg-warn', text: 'text-warn' },
  error: { label: 'Error', dot: 'bg-down', text: 'text-down' },
};

type Props = {
  status: ConnectionStatus;
  detail?: string;
  lastTick: number | null;
  monitoredCount: number;
  saveError: string | null;
};

export function StatusBar({ status, detail, lastTick, monitoredCount, saveError }: Props) {
  const meta = STATUS_META[status];
  const pulsing = status === 'connecting' || status === 'reconnecting';
  return (
    <div className="status-ribbon relative flex flex-col gap-3 overflow-hidden rounded-2xl border border-line/15 bg-surface/[0.045] px-4 py-3.5 shadow-[0_14px_45px_-35px_rgba(34,230,255,.55)] backdrop-blur-xl sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-center gap-3">
        <span className={`inline-flex h-2.5 w-2.5 flex-shrink-0 rounded-full ${meta.dot} ${pulsing ? 'animate-pulse' : ''}`} />
        <span className={`text-sm font-medium tracking-wide ${meta.text}`}>{meta.label}</span>
        {detail && status !== 'open' && <span className="max-w-[260px] break-words text-xs text-ink-3">{detail}</span>}
      </div>
      <div className="flex flex-wrap items-center gap-4 text-xs text-ink-2">
        {saveError && <span className="max-w-[320px] break-words text-down">Signals not saved: {saveError}</span>}
        <div className="flex items-center gap-1.5"><Radio className="h-3.5 w-3.5 text-accent" /><span>{monitoredCount} monitored</span></div>
        <div className="flex items-center gap-1.5"><Activity className="h-3.5 w-3.5 text-ink-3" /><span className="tabular-nums">{lastTick ? formatDateTime(lastTick) : '—'}</span></div>
      </div>
    </div>
  );
}

function playBrandIntro() {
  if (typeof window === 'undefined') return;

  // A short, original rising electronic signature. Audio is started only after a tap,
  // so mobile browsers do not block it as unsolicited autoplay.
  try {
    const AudioContextClass = window.AudioContext;
    if (AudioContextClass) {
      const context = new AudioContextClass();
      void context.resume().then(() => {
        const now = context.currentTime;
        [392, 523.25, 783.99].forEach((frequency, index) => {
          const oscillator = context.createOscillator();
          const gain = context.createGain();
          oscillator.type = 'sine';
          oscillator.frequency.setValueAtTime(frequency, now + index * 0.13);
          gain.gain.setValueAtTime(0.0001, now + index * 0.13);
          gain.gain.exponentialRampToValueAtTime(0.12, now + index * 0.13 + 0.035);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + index * 0.13 + 0.48);
          oscillator.connect(gain);
          gain.connect(context.destination);
          oscillator.start(now + index * 0.13);
          oscillator.stop(now + index * 0.13 + 0.5);
        });
        window.setTimeout(() => { void context.close(); }, 1200);
      }).catch(() => undefined);
    }
  } catch {
    // Speech remains available if Web Audio is unsupported.
  }

  if ('speechSynthesis' in window) {
    window.speechSynthesis.cancel();
    const spoken = new SpeechSynthesisUtterance('SuperTech. A. I. Be part of the A. I. revolution.');
    const voices = window.speechSynthesis.getVoices();
    spoken.voice = voices.find((voice) => voice.lang.toLowerCase() === 'en-ke')
      ?? voices.find((voice) => voice.lang.toLowerCase().startsWith('en-gb'))
      ?? voices.find((voice) => voice.lang.toLowerCase().startsWith('en-us'))
      ?? voices.find((voice) => voice.lang.toLowerCase().startsWith('en'))
      ?? null;
    spoken.rate = 0.84;
    spoken.pitch = 0.96;
    spoken.volume = 1;
    window.speechSynthesis.speak(spoken);
  }
}

export function HeaderBrand() {
  return (
    <div className="inline-flex min-w-0 items-center gap-2">
      <a href="/" aria-label="SuperTechAi home" className="inline-flex min-w-0 items-center">
        <BrandAssembly size="small" label="SuperTechAi official gold and electric-blue lightning logo" />
      </a>
      <button
        type="button"
        onClick={playBrandIntro}
        title="Hear the SuperTech AI signature"
        aria-label="Play SuperTech AI intro sound and spoken tagline"
        className="brand-intro-sound inline-flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full border border-accent/35 bg-accent/10 text-accent shadow-[0_0_18px_rgba(34,230,255,.14)] hover:bg-accent/20"
      >
        <Volume2 className="h-4 w-4" />
      </button>
    </div>
  );
}

export function TrendIcons() {
  return (
    <div className="hidden items-center gap-2 sm:flex">
      <TrendingUp className="h-4 w-4 text-up" />
      <TrendingDown className="h-4 w-4 text-down" />
    </div>
  );
}
