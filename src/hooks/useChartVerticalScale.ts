import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent, TouchEvent, WheelEvent } from 'react';

const MIN_SCALE = 0.5;
const MAX_SCALE = 4;

function clamp(value: number) {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, value));
}

function distance(touches: readonly [{ clientX: number; clientY: number }, { clientX: number; clientY: number }]) {
  const dx = touches[0].clientX - touches[1].clientX;
  const dy = touches[0].clientY - touches[1].clientY;
  return Math.hypot(dx, dy);
}

/** Persistent, independent vertical price scaling with mobile pinch and Ctrl/trackpad wheel support. */
export function useChartVerticalScale(storageKey: string) {
  const [scale, setScale] = useState(() => {
    try {
      const saved = window.localStorage.getItem(storageKey);
      const parsed = saved == null ? 1 : Number(saved);
      return Number.isFinite(parsed) ? clamp(parsed) : 1;
    } catch {
      return 1;
    }
  });
  const dragStart = useRef<{ y: number; scale: number } | null>(null);
  const pinchStart = useRef<{ distance: number; scale: number } | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(storageKey, String(scale));
    } catch {
      // Ignore storage restrictions without interrupting chart rendering.
    }
  }, [scale, storageKey]);

  const onTouchStart = useCallback((event: TouchEvent<SVGSVGElement>) => {
    if (event.touches.length === 2) {
      pinchStart.current = { distance: distance([event.touches[0]!, event.touches[1]!]), scale };
    }
  }, [scale]);

  const onTouchMove = useCallback((event: TouchEvent<SVGSVGElement>) => {
    if (event.touches.length !== 2 || !pinchStart.current) return;
    event.preventDefault();
    const ratio = distance([event.touches[0]!, event.touches[1]!]) / Math.max(1, pinchStart.current.distance);
    setScale(clamp(pinchStart.current.scale * ratio));
  }, []);

  const onTouchEnd = useCallback((event: TouchEvent<SVGSVGElement>) => {
    if (event.touches.length < 2) pinchStart.current = null;
  }, []);

  const onPointerDown = useCallback((event: PointerEvent<SVGSVGElement>) => {
    // Keep touch pointers exclusively for the two-finger pinch gesture. This
    // prevents a finger on the price axis from competing with mobile pinch zoom.
    if (event.pointerType !== 'mouse') return;
    const bounds = event.currentTarget.getBoundingClientRect();
    // The right-hand price axis is the dedicated drag-to-scale handle.
    if (event.clientX < bounds.right - 112) return;
    dragStart.current = { y: event.clientY, scale };
    event.currentTarget.setPointerCapture(event.pointerId);
  }, [scale]);

  const onPointerMove = useCallback((event: PointerEvent<SVGSVGElement>) => {
    if (!dragStart.current) return;
    const delta = dragStart.current.y - event.clientY;
    setScale(clamp(dragStart.current.scale * Math.exp(delta * 0.012)));
  }, []);

  const onPointerUp = useCallback(() => {
    dragStart.current = null;
  }, []);

  const onPointerCancel = useCallback(() => {
    // A cancelled gesture (for example, the browser interrupting a drag)
    // must never leave the chart in a stuck scaling state.
    dragStart.current = null;
  }, []);

  const onWheel = useCallback((event: WheelEvent<SVGSVGElement>) => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    setScale((current) => clamp(current * Math.exp(-event.deltaY * 0.003)));
  }, []);

  return { scale, setScale, onTouchStart, onTouchMove, onTouchEnd, onWheel, onPointerDown, onPointerMove, onPointerUp, onPointerCancel };
}
