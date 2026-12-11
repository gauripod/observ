import { useEffect, useMemo, useRef, useState } from 'react';
import { buildModel } from '../domain/adapter';
import { fixtureBundle, type Scenario } from '../domain/fixture';
import type { ApiBundle, ExecutionSpaceModel } from '../domain/types';
import { fetchBundle } from './api';

/** Same cadence the live page uses for the map field and onset. */
const POLL_MS = 5_000;

export type Source = 'sample' | 'live' | 'stale';

export interface ExecutionSpaceData {
  model: ExecutionSpaceModel;
  source: Source;
  /** When the current model was received (wall clock). */
  receivedAt: number;
  /** Shift applied to Date.now() so sample timestamps read as "now". */
  clockOffset: number;
  error: string | null;
  /** Which sample is showing (sample mode only). */
  scenario: Scenario;
  setScenario: (s: Scenario) => void;
}

const readScenario = (): Scenario =>
  new URLSearchParams(window.location.search).get('sample') === 'quiet' ? 'quiet' : 'change';

/**
 * Sample mode: a fixed bundle shaped like the API.
 * Live mode (__LIVE__): poll every 5 s, and refetch early when the
 * server-sent stream announces a new snapshot — the same pattern as the live page.
 */
export function useExecutionSpace(): ExecutionSpaceData {
  const [scenario, setScenarioState] = useState<Scenario>(readScenario);
  const [bundle, setBundle] = useState<ApiBundle>(() => fixtureBundle(scenario));
  const [source, setSource] = useState<Source>('sample');
  const [receivedAt, setReceivedAt] = useState(() => Date.now());
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!__LIVE__) return;
    let alive = true;

    const load = async () => {
      if (inFlight.current) return; // one request round at a time
      const ctrl = new AbortController();
      inFlight.current = ctrl;
      try {
        const next = await fetchBundle(ctrl.signal);
        if (!alive) return;
        setBundle(next);
        setSource('live');
        setReceivedAt(Date.now());
        setError(null);
      } catch (e) {
        if (!alive || ctrl.signal.aborted) return;
        setError(e instanceof Error ? e.message : String(e));
        setSource((s) => (s === 'live' ? 'stale' : s));
      } finally {
        inFlight.current = null;
      }
    };

    load();
    const timer = window.setInterval(load, POLL_MS);

    let stream: EventSource | null = null;
    let debounce: number | undefined;
    try {
      stream = new EventSource('/api/v1_1/stream');
      const nudge = () => {
        window.clearTimeout(debounce);
        debounce = window.setTimeout(load, 400);
      };
      stream.addEventListener('full_snapshot', nudge);
      stream.addEventListener('stream_delta', nudge);
    } catch {
      stream = null; // polling alone is enough
    }

    return () => {
      alive = false;
      window.clearInterval(timer);
      window.clearTimeout(debounce);
      stream?.close();
      inFlight.current?.abort();
    };
  }, []);

  const setScenario = (s: Scenario) => {
    if (__LIVE__) return;
    setScenarioState(s);
    setBundle(fixtureBundle(s));
    setReceivedAt(Date.now());
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('sample', s);
      window.history.replaceState(null, '', url);
    } catch {
      // Sandboxed frames may refuse history changes.
    }
  };

  const model = useMemo(() => buildModel(bundle), [bundle]);
  const clockOffset = useMemo(
    () => (source === 'sample' ? receivedAt - model.asOf : 0),
    [source, receivedAt, model.asOf],
  );

  return { model, source, receivedAt, clockOffset, error, scenario, setScenario };
}
