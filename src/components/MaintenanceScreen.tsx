import { useEffect, useState } from 'react';
import { RefreshCw, ShieldCheck, Volume2, VolumeX } from 'lucide-react';
import { BrandAssembly } from '@/components/BrandAssembly';

type Props = { onRetry?: () => void };

export function MaintenanceScreen({ onRetry }: Props) {
  const [isSpeaking, setIsSpeaking] = useState(false);

  const speakBrand = () => {
    if (!('speechSynthesis' in window)) return;
    const speaker = window.speechSynthesis;
    if (isSpeaking) {
      speaker.cancel();
      setIsSpeaking(false);
      return;
    }

    speaker.cancel();
    const line = new SpeechSynthesisUtterance('Super Tech. A. I. Be part of the A. I. revolution.');
    const voices = speaker.getVoices();
    const preferredVoice = voices.find(voice => voice.lang.toLowerCase() === 'en-ke')
      ?? voices.find(voice => voice.lang.toLowerCase().startsWith('en-gb'))
      ?? voices.find(voice => voice.lang.toLowerCase().startsWith('en-us'))
      ?? voices.find(voice => voice.lang.toLowerCase().startsWith('en'));
    if (preferredVoice) {
      line.voice = preferredVoice;
      line.lang = preferredVoice.lang;
    } else {
      line.lang = 'en-GB';
    }
    line.rate = 0.84;
    line.pitch = 0.96;
    line.volume = 1;
    line.onstart = () => setIsSpeaking(true);
    line.onend = () => setIsSpeaking(false);
    line.onerror = () => setIsSpeaking(false);
    speaker.speak(line);
  };

  useEffect(() => {
    const retry = () => { if (navigator.onLine) onRetry?.(); };
    const retry = () => { if (navigator.onLine) onRetry?.(); };
    window.addEventListener('online', retry);
    const interval = window.setInterval(retry, 30_000);
    return () => { window.removeEventListener('online', retry); window.clearInterval(interval); };
  }, [onRetry]);

  return (
    <main className="maintenance-screen relative flex min-h-screen items-center justify-center overflow-hidden bg-canvas px-5 py-12 text-ink">
      <div className="maintenance-grid" aria-hidden="true" />
      <div className="maintenance-orb maintenance-orb--one" aria-hidden="true" />
      <div className="maintenance-orb maintenance-orb--two" aria-hidden="true" />
      <section className="maintenance-panel relative z-10 mx-auto flex w-full max-w-xl flex-col items-center rounded-[2rem] border border-line/20 bg-surface/[.82] px-6 py-10 text-center shadow-2xl backdrop-blur-2xl sm:px-10 sm:py-12">
        <div className="maintenance-emblem">
          <BrandAssembly size="large" />
        </div>
        {'speechSynthesis' in window && (
          <button
            type="button"
            onClick={speakBrand}
            aria-label={isSpeaking ? 'Stop brand pronunciation' : 'Hear SuperTech AI name and tagline'}
            className="mt-5 inline-flex items-center gap-2 rounded-full border border-accent/30 bg-accent/10 px-4 py-2.5 text-xs font-bold text-accent shadow-[0_0_24px_rgb(var(--accent)/.12)] transition hover:border-accent/60 hover:bg-accent/15"
          >
            {isSpeaking ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            {isSpeaking ? 'Stop brand voice' : 'Hear our name & tagline'}
          </button>
        )}
        <p className="mt-6 flex items-center gap-2 rounded-full border border-accent/25 bg-accent/10 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[.22em] text-accent">
          <span className="maintenance-live-dot" /> Service care mode
        </p>
        <h1 className="mt-5 text-2xl font-bold tracking-tight text-ink sm:text-3xl">SuperTech Ai is currently under maintenance</h1>
        <p className="mt-4 max-w-md text-sm leading-7 text-ink-2 sm:text-base">
          We’re restoring a secure connection to our services. Your account and saved information remain protected. Please try again shortly.
        </p>
        <div className="maintenance-progress mt-8" aria-label="Service recovery animation"><span /></div>
        <p className="mt-3 text-xs text-ink-3">We’ll check automatically when the service becomes available.</p>
        <button type="button" onClick={onRetry} className="mt-7 inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-3 text-sm font-bold text-white shadow-lg shadow-accent/20 transition hover:brightness-110">
          <RefreshCw className="h-4 w-4" /> Check connection
        </button>
        <div className="mt-8 flex items-center gap-2 text-[11px] text-ink-3"><ShieldCheck className="h-4 w-4 text-up" /> Your account security remains a priority</div>
      </section>
      <div className="maintenance-footer absolute bottom-5 left-0 right-0 text-center text-[10px] font-semibold tracking-[.28em] text-ink-3">SUPERTECH AI · BE PART OF THE AI REVOLUTION</div>
    </main>
  );
}
