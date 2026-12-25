import { useEffect, useRef } from 'react';
import { BrandAssembly } from '@/components/BrandAssembly';

type Props = { onComplete: () => void };

const HOLIDAY_START = new Date('2026-12-25T00:00:00+03:00').getTime();
const HOLIDAY_END = new Date('2027-01-01T00:00:00+03:00').getTime();

export function BrandIntro({ onComplete }: Props) {
  const speechStarted = useRef(false);
  const greeting = Date.now() >= HOLIDAY_START && Date.now() < HOLIDAY_END
    ? 'Happy Holidays'
    : 'Be part of the AI revolution';

  useEffect(() => {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) {
      onComplete();
      return;
    }

    const finishTimer = window.setTimeout(onComplete, 9_500);
    let queued = false;
    let voiceTimer = 0;

    const speak = (retry = false) => {
      if (speechStarted.current || !('speechSynthesis' in window)) return;
      const synthesis = window.speechSynthesis;
      const voices = synthesis.getVoices();
      if (!voices.length && !retry) {
        if (!voiceTimer) voiceTimer = window.setTimeout(() => speak(true), 700);
        return;
      }
      if (queued && !retry) return;
      if (retry) synthesis.cancel();
      queued = true;
      const utterance = new SpeechSynthesisUtterance(`SuperTech A I. ${greeting}.`);
      const voice = voices.find(item => item.lang.toLowerCase() === 'en-ke')
        ?? voices.find(item => item.lang.toLowerCase().startsWith('en-gb'))
        ?? voices.find(item => item.lang.toLowerCase().startsWith('en-us'))
        ?? voices.find(item => item.lang.toLowerCase().startsWith('en'));
      if (voice) {
        utterance.voice = voice;
        utterance.lang = voice.lang;
      } else {
        utterance.lang = 'en-GB';
      }
      utterance.rate = 0.95;
      utterance.pitch = 1;
      utterance.volume = 1;
      utterance.onstart = () => { speechStarted.current = true; queued = false; };
      utterance.onend = () => { queued = false; };
      utterance.onerror = () => { queued = false; };
      synthesis.speak(utterance);
    };

    // Attempt narration on every fresh app load. If autoplay is restricted,
    // retry silently on the first real interaction without adding a speaker button.
    const retryAfterGesture = () => {
      if (!speechStarted.current) speak(true);
      window.removeEventListener('pointerdown', retryAfterGesture);
      window.removeEventListener('keydown', retryAfterGesture);
      window.removeEventListener('touchstart', retryAfterGesture);
    };
    const voicesChanged = () => speak();
    window.speechSynthesis?.addEventListener?.('voiceschanged', voicesChanged);
    speak();
    window.addEventListener('pointerdown', retryAfterGesture, { once: true });
    window.addEventListener('keydown', retryAfterGesture, { once: true });
    window.addEventListener('touchstart', retryAfterGesture, { once: true });

    return () => {
      window.clearTimeout(finishTimer);
      window.clearTimeout(voiceTimer);
      window.removeEventListener('pointerdown', retryAfterGesture);
      window.removeEventListener('keydown', retryAfterGesture);
      window.removeEventListener('touchstart', retryAfterGesture);
      window.speechSynthesis?.removeEventListener?.('voiceschanged', voicesChanged);
      window.speechSynthesis?.cancel();
    };
  }, [onComplete, greeting]);

  const handleAnimationEnd = (event: React.AnimationEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (target.classList.contains('brand-assembly__artwork') && event.animationName === 'brand-cinematic-arrive') {
      onComplete();
    }
  };

  return (
    <main className="startup-screen fixed inset-0 z-[10000] flex min-h-screen flex-col items-center justify-center overflow-hidden bg-canvas px-5 text-ink" onAnimationEnd={handleAnimationEnd}>
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(34,230,255,.10),transparent_48%),radial-gradient(ellipse_at_70%_70%,rgba(212,175,55,.09),transparent_42%)]" />
      <div className="relative z-10 flex flex-col items-center">
        <BrandAssembly size="large" label="SuperTech AI opening animation" />
        <p className="mt-8 text-center text-xs font-semibold uppercase tracking-[.28em] text-accent">{greeting}</p>
        <p className="mt-3 text-sm text-ink-2">Welcome to SuperTech Ai</p>
      </div>
    </main>
  );
}
