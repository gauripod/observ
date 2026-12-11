import type {
  ApiBootstrap,
  ApiBundle,
  ApiCalibration,
  ApiDecisions,
  ApiEpisodeList,
  ApiFeeder,
  ApiField,
  ApiLiveGraph,
  ApiSnapshot,
  ApiStatus,
} from '../domain/types';

async function get<T>(path: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(path, { signal, headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`${path} → ${res.status}`);
  return (await res.json()) as T;
}

/** How far back the memory reaches. Matches the live page's default range. */
export const MEMORY_WINDOW_MS = 60 * 60_000;

/**
 * Fetch everything the page needs in one round. Same endpoints the live page
 * uses; relative paths so the dev proxy (or same-origin hosting) resolves them.
 */
export async function fetchBundle(signal?: AbortSignal): Promise<ApiBundle> {
  const bootstrap = await get<ApiBootstrap>('/api/system/bootstrap', signal);
  const entity = encodeURIComponent(bootstrap.entity_id);
  const now = Date.now();

  const [status, feeder, calibration, field, graph, episodes, snapshot, decisions] = await Promise.all([
    get<ApiStatus>('/api/system/status', signal),
    get<ApiFeeder>('/api/system/feeder', signal),
    get<ApiCalibration>('/api/v1_1/calibration/status', signal),
    get<ApiField>(`/api/map/field?entity_id=${entity}`, signal),
    get<ApiLiveGraph>(`/api/v1_1/graph/live/${entity}`, signal),
    get<ApiEpisodeList>(`/api/episodes?start=${now - MEMORY_WINDOW_MS}&end=${now}&limit=500&merged=1`, signal),
    get<ApiSnapshot>('/api/dashboard/snapshot', signal),
    get<ApiDecisions>('/api/v1_1/decisions', signal).catch(() => ({ pending: null })),
  ]);

  return { bootstrap, status, feeder, calibration, field, graph, episodes, snapshot, decisions };
}
