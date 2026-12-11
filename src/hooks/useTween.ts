import { useEffect, useRef, useState } from 'react';
import type { Point } from '../domain/graph';

const reduceMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * Slide nodes from where they were to where the new layout puts them, so a
 * change of view reads as the same map rearranging rather than a new picture.
 * Nodes that are new slide in from a short distance to the left.
 */
export function useTweenedPositions(target: Record<string, Point>, ms = 420): Record<string, Point> {
  const [pos, setPos] = useState(target);
  const current = useRef(target);

  useEffect(() => {
    if (reduceMotion()) {
      current.current = target;
      setPos(target);
      return;
    }
    const from = current.current;
    const start = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - start) / ms);
      const e = 1 - Math.pow(1 - k, 3);
      const next: Record<string, Point> = {};
      for (const id in target) {
        const b = target[id];
        const a = from[id] ?? { x: b.x - 16, y: b.y };
        next[id] = { x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e };
      }
      current.current = next;
      setPos(next);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);

  return pos;
}
