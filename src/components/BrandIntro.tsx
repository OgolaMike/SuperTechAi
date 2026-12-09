import { useEffect, useRef } from 'react';
import { BrandAssembly } from '@/components/BrandAssembly';

type Props = { onComplete: () => void };

export function BrandIntro({ onComplete }: Props) {
  const spoken = useRef(false);

  useEffect(() => {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) {
      onComplete();
      return;
    }

    const finishTimer = window.setTimeout(onComplete, 26_000);
    const speak = () => {
      if (spoken.current || !('speechSynthesis' in window)) return;
      spoken.current = true;
      const synthesis = window.speechSynthesis;
      synthesis.cancel();
      const utterance = new SpeechSynthesisUtterance('SuperTech A I. Be part of the A I revolution.');
      const voices = synthesis.getVoices();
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
      utterance.rate = 1.68;
      utterance.pitch = 1;
      utterance.volume = 1;
      synthesis.speak(utterance);
    };

    // Attempt automatic narration on every fresh app load. Some browsers defer
    // speech until a user gesture; the first interaction is a silent fallback.
    speak();
    const retryAfterGesture = () => {
      if (!spoken.current) speak();
      window.removeEventListener('pointerdown', retryAfterGesture);
      window.removeEventListener('keydown', retryAfterGesture);
      window.removeEventListener('touchstart', retryAfterGesture);
    };
    window.addEventListener('pointerdown', retryAfterGesture, { once: true });
    window.addEventListener('keydown', retryAfterGesture, { once: true });
    window.addEventListener('touchstart', retryAfterGesture, { once: true });

    return () => {
      window.clearTimeout(finishTimer);
      window.removeEventListener('pointerdown', retryAfterGesture);
      window.removeEventListener('keydown', retryAfterGesture);
      window.removeEventListener('touchstart', retryAfterGesture);
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    };
  }, [onComplete]);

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
        <p className="mt-8 text-center text-xs font-semibold uppercase tracking-[.28em] text-accent">Be part of the AI revolution</p>
        <p className="mt-3 text-sm text-ink-2">Welcome to SuperTech Ai</p>
      </div>
    </main>
  );
}
