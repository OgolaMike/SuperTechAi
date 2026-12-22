import { useCallback, useEffect, useRef, useState } from 'react';
import type { TouchEvent, WheelEvent } from 'react';

const MIN_SCALE = 0.5;
const MAX_SCALE = 4;

function clamp(value: number) {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, value));
}

function distance(touches: TouchList) {
  const dx = touches[0].clientX - touches[1].clientX;
  const dy = touches[0].clientY - touches[1].clientY;
  return Math.hypot(dx, dy);
}

/** Persistent, independent vertical price scaling with mobile pinch and Ctrl/trackpad wheel support. */
export function useChartVerticalScale(storageKey: string) {
  const [scale, setScale] = useState(1);
  const pinchStart = useRef<{ distance: number; scale: number } | null>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(storageKey);
      if (saved) {
        const parsed = Number(saved);
        if (Number.isFinite(parsed)) setScale(clamp(parsed));
      }
    } catch {
      // Storage may be unavailable in private browsing; chart controls still work.
    }
  }, [storageKey]);

  useEffect(() => {
    try {
      window.localStorage.setItem(storageKey, String(scale));
    } catch {
      // Ignore storage restrictions without interrupting chart rendering.
    }
  }, [scale, storageKey]);

  const onTouchStart = useCallback((event: TouchEvent<SVGSVGElement>) => {
    if (event.touches.length === 2) {
      pinchStart.current = { distance: distance(event.touches), scale };
    }
  }, [scale]);

  const onTouchMove = useCallback((event: TouchEvent<SVGSVGElement>) => {
    if (event.touches.length !== 2 || !pinchStart.current) return;
    event.preventDefault();
    const ratio = distance(event.touches) / Math.max(1, pinchStart.current.distance);
    setScale(clamp(pinchStart.current.scale * ratio));
  }, []);

  const onTouchEnd = useCallback((event: TouchEvent<SVGSVGElement>) => {
    if (event.touches.length < 2) pinchStart.current = null;
  }, []);

  const onWheel = useCallback((event: WheelEvent<SVGSVGElement>) => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    setScale((current) => clamp(current * Math.exp(-event.deltaY * 0.003)));
  }, []);

  return { scale, setScale, onTouchStart, onTouchMove, onTouchEnd, onWheel };
}
