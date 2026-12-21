import { useLayoutEffect, useRef, useState, type TouchEvent } from 'react';

export function canPullToRefresh(pathname: string, panel: string | undefined, pending: boolean) {
  return !panel && !pending && (pathname === '/' || pathname === '/reports');
}

export function getPullDistance(dx: number, dy: number) {
  if (dy < 0 || Math.abs(dx) > dy) return null;
  return Math.min(dy * 0.45, 96);
}

export function usePullToRefresh(enabled: boolean) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const distance = useRef(0);
  const [pullDistance, setPullDistance] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const resetGesture = () => {
    start.current = null;
    distance.current = 0;
    setPullDistance(0);
  };

  useLayoutEffect(() => {
    if (!enabled) {
      resetGesture();
      setIsRefreshing(false);
      return;
    }
    if (!isRefreshing) return;
    const timer = window.setTimeout(() => window.location.reload(), 350);
    return () => window.clearTimeout(timer);
  }, [enabled, isRefreshing]);

  const atTop = () => (document.getElementById('root')?.scrollTop ?? 0) <= 0;
  const handleTouchStart = (event: TouchEvent) => {
    resetGesture();
    if (!enabled || !navigator.onLine || isRefreshing || event.touches.length !== 1 || !atTop()) return;
    if (event.target instanceof Element && event.target.closest('dialog,input,textarea,select')) return;
    const touch = event.touches[0];
    start.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleTouchMove = (event: TouchEvent) => {
    if (!start.current) return;
    if (!enabled || !atTop() || event.touches.length !== 1) return resetGesture();
    const touch = event.touches[0];
    const pull = getPullDistance(touch.clientX - start.current.x, touch.clientY - start.current.y);
    if (pull === null) return resetGesture();
    distance.current = pull;
    setPullDistance(distance.current);
  };

  const handleTouchEnd = () => {
    if (enabled && navigator.onLine && start.current && atTop() && distance.current >= 64) {
      setIsRefreshing(true);
    }
    resetGesture();
  };

  return { pullDistance, isRefreshing, handleTouchStart, handleTouchMove, handleTouchEnd, handleTouchCancel: resetGesture };
}
