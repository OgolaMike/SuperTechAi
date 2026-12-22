import { useEffect, useState } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';

/** Expands the nearest chart panel without leaving the current dashboard. */
export function ChartFullscreenButton() {
  const [active, setActive] = useState(false);

  useEffect(() => {
    const sync = () => setActive(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);

  const toggle = async () => {
    const target = document.activeElement instanceof HTMLElement
      ? document.activeElement.closest<HTMLElement>('[data-chart-fullscreen]')
      : null;
    if (!target) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (target.requestFullscreen) {
        await target.requestFullscreen();
      }
    } catch {
      // Fullscreen can be denied by browser policy; keep the chart usable inline.
    }
  };

  return (
    <button
      type="button"
      onClick={toggle}
      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-current/20 bg-current/[0.04] px-2.5 text-[10px] font-semibold text-inherit opacity-80 transition hover:opacity-100"
      aria-label={active ? 'Exit full-screen chart' : 'Open full-screen chart'}
      title={active ? 'Exit full-screen' : 'Expand chart'}
    >
      {active ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
      <span>{active ? 'Exit' : 'Full screen'}</span>
    </button>
  );
}
