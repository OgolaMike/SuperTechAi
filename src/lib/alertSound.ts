export type AlertTone = 'BUY' | 'SELL' | 'TARGET' | 'STOP';

const TONES: Record<AlertTone, { from: number; to: number }> = {
  BUY: { from: 740, to: 1040 },
  SELL: { from: 420, to: 280 },
  TARGET: { from: 880, to: 1320 },
  STOP: { from: 330, to: 220 },
};

let sharedContext: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  const AudioContextClass = window.AudioContext ||
    (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextClass) return null;
  if (!sharedContext || sharedContext.state === 'closed') sharedContext = new AudioContextClass();
  return sharedContext;
}

/** Call from a real user gesture to satisfy mobile-browser audio autoplay rules. */
export async function unlockAlertAudio(): Promise<void> {
  const context = getAudioContext();
  if (context?.state === 'suspended') {
    try { await context.resume(); } catch { /* browser may still require another gesture */ }
  }
}

export function playAlertTone(tone: AlertTone) {
  const context = getAudioContext();
  if (!context) return;
  const play = () => {
    if (context.state !== 'running') return;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const { from, to } = TONES[tone];
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(from, context.currentTime);
    oscillator.frequency.exponentialRampToValueAtTime(to, context.currentTime + 0.18);
    gain.gain.setValueAtTime(0.0001, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.12, context.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.3);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start();
    oscillator.stop(context.currentTime + 0.32);
  };
  if (context.state === 'running') play();
  else void context.resume().then(play).catch(() => undefined);
}
