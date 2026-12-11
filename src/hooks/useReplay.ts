import { useCallback, useEffect, useRef, useState } from 'react';
import type { SpreadStep } from '../domain/types';

/** Real spread time is compressed into this many seconds of animation. */
const PLAY_SECONDS = 7;
const HOLD_END_MS = 1200;

export interface Replay {
  /** Spread-clock time being shown, or null when showing live state. */
  at: number | null;
  playing: boolean;
  start: () => void;
  stop: () => void;
}

/**
 * Plays the spread back in order: the map lights each node at the time the
 * change reached it. Opt-in only — nothing moves until the user asks.
 */
export function useReplay(steps: SpreadStep[]): Replay {
  const [at, setAt] = useState<number | null>(null);
  const raf = useRef(0);
  const endTimer = useRef<number | undefined>(undefined);

  const stop = useCallback(() => {
    cancelAnimationFrame(raf.current);
    window.clearTimeout(endTimer.current);
    setAt(null);
  }, []);

  const start = useCallback(() => {
    if (!steps.length) return;
    cancelAnimationFrame(raf.current);
    window.clearTimeout(endTimer.current);
    const t0 = steps[0].at;
    const t1 = steps[steps.length - 1].at;
    const span = Math.max(1, t1 - t0);
    const lead = span * 0.06; // a beat of "nothing yet" before the first step
    const began = performance.now();
    const tick = (now: number) => {
      const k = Math.min(1, (now - began) / (PLAY_SECONDS * 1000));
      setAt(t0 - lead + (span + lead) * k);
      if (k < 1) raf.current = requestAnimationFrame(tick);
      else endTimer.current = window.setTimeout(() => setAt(null), HOLD_END_MS);
    };
    raf.current = requestAnimationFrame(tick);
  }, [steps]);

  useEffect(() => stop, [stop]);
  useEffect(() => stop(), [steps, stop]); // new data ends a running replay

  return { at, playing: at != null, start, stop };
}
