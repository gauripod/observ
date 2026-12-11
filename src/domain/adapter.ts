import { computeSpread } from './spread';
import type {
  ApiBundle,
  ApiEpisode,
  ApiField,
  Driver,
  EngineState,
  Episode,
  Mode,
  ExecutionSpaceModel,
  MapWord,
  NodeState,
  PlantNode,
  Push,
  Stage,
} from './types';

/** Map word + held flag → one colour state. A changed node wins over held. */
export function toNodeState(word: MapWord | number | undefined, held: boolean): NodeState {
  if (word === 'changed' || word === 2) return 'changed';
  if (word === 'changing' || word === 1) return 'changing';
  return held ? 'held' : 'normal';
}

/** Engine severity → map colour, for episodes. */
export function engineToNodeState(s: EngineState): NodeState {
  if (s === 'WATCH') return 'changing';
  if (s === 'UNSTABLE' || s === 'CRITICAL') return 'changed';
  return 'normal';
}

const isOpen = (e: ApiEpisode) => e.openNow || e.status === 'OPEN' || e.status === 'ACTIVE';

/** "MX01: Rubber mixing · Mixer temperature" → "Mixer temperature" */
const loopLabel = (name: string) => name.split(' · ').pop() ?? name;
/** "MX01 · Rubber mixing" / "MX01: Rubber mixing" / "Rubber mixing" → ["MX01", "Rubber mixing"] */
const splitUnit = (name: string, id: string): [string, string] => {
  const label = name.replace(new RegExp(`^${id}\\s*[:·]\\s*`), '').trim();
  return [id, label || id];
};

/**
 * Turn the raw API responses into the page's view model.
 * Pure: same input, same output. Tested in adapter.test.ts.
 */
export function buildModel(b: ApiBundle): ExecutionSpaceModel {
  const { field, graph, episodes: epList, snapshot } = b;
  const nodes: Record<string, PlantNode> = {};
  const levels: ExecutionSpaceModel['levels'] = [['plant'], [], [], []];

  nodes.plant = {
    id: 'plant',
    level: 0,
    label: b.status.entity_name || 'Plant',
    parent: null,
    children: [],
    state: toNodeState(field.plant.state, field.plant.held),
  };

  // Units in the order the loops list them (process order), not alphabetical.
  const unitById = new Map(field.units.map((u) => [u.id, u]));
  for (const loop of field.loops) {
    const uid = `u:${loop.unit}`;
    if (!nodes[uid]) {
      const u = unitById.get(loop.unit);
      const [code, label] = splitUnit(u?.name ?? loop.unit_name, loop.unit);
      nodes[uid] = {
        id: uid,
        level: 1,
        code,
        label,
        parent: 'plant',
        children: [],
        state: toNodeState(u?.state, u?.held ?? false),
      };
      nodes.plant.children.push(uid);
      levels[1].push(uid);
    }
    const lid = `l:${loop.id}`;
    nodes[lid] = {
      id: lid,
      level: 2,
      label: loopLabel(loop.name),
      parent: uid,
      children: [],
      state: toNodeState(loop.state, loop.held),
    };
    nodes[uid].children.push(lid);
    levels[2].push(lid);
    for (const t of loop.tags) {
      const tid = `t:${t.id}`;
      nodes[tid] = { id: tid, level: 3, label: t.id, parent: lid, children: [], state: toNodeState(t.state, false) };
      nodes[lid].children.push(tid);
      levels[3].push(tid);
    }
  }

  const mode: Mode = Object.values(nodes).some((n) => n.state !== 'normal') ? 'change' : 'quiet';

  // Episodes. "quiet-*" / STABLE records are not changes and are dropped.
  // A closed episode the map never confirmed at any level is a brief flicker.
  const confirmedByMap = mapConfirmation(field);
  const all: Episode[] = epList.episodes
    .filter((e) => e.worstState !== 'STABLE' && !e.episodeId.startsWith('quiet-'))
    .sort((a, b) => b.startTs - a.startTs)
    .map((e) => ({
      id: e.episodeId,
      tag: e.rootCause,
      title: e.title,
      state: engineToNodeState(e.worstState),
      startTs: e.changeStartTs ?? e.startTs,
      endTs: e.endTs,
      open: isOpen(e),
      outcome: e.outcome?.label ?? '',
      durationS: e.durationSeconds ?? (e.endTs ? (e.endTs - e.startTs) / 1000 : null),
      confirmed: isOpen(e) ? mode === 'change' : confirmedByMap(e),
    }));
  const episodes = all.filter((e) => e.confirmed);
  const flickers = all.filter((e) => !e.confirmed);
  const openApi = mode === 'change' ? (epList.episodes.find(isOpen) ?? null) : null;

  // Suggested levers, from the snapshot or the live graph.
  const actionOf = new Map<string, string>([
    ...Object.entries(graph.live.how_actions ?? {}),
    ...(snapshot.how ?? []).map((h) => [h.tag, h.action] as [string, string]),
  ]);

  // During a change: the open episode's attribution. When quiet: the engine's
  // always-on ranking, shown as "what it is watching", never as a cause.
  let drivers: Driver[];
  if (openApi?.rootCauseImpacts?.length) {
    const total = openApi.rootCauseImpacts.reduce((s, i) => s + i.impact, 0) || 1;
    drivers = openApi.rootCauseImpacts.map((i) => ({ tag: i.tag, share: (i.impact / total) * 100, action: actionOf.get(i.tag) ?? null }));
  } else {
    drivers = (snapshot.drivers ?? [])
      .filter((d) => d.impact_percent >= 1)
      .slice(0, 5)
      .map((d) => ({ tag: d.sensor_id, share: d.impact_percent, action: actionOf.get(d.sensor_id) ?? null }));
  }
  drivers.sort((a, b) => b.share - a.share);
  if (mode === 'change') {
    for (const d of drivers) {
      const n = nodes[`t:${d.tag}`];
      if (n) n.share = d.share;
    }
  }

  const originTag = mode === 'change' ? (field.where.origin_tag ?? openApi?.rootCause ?? null) : null;
  const origin = originTag && nodes[`t:${originTag}`] ? `t:${originTag}` : null;

  // Sideways spread: WHY edges between tags that are off normal.
  const off = (id: string) => nodes[`t:${id}`] && nodes[`t:${id}`].state !== 'normal';
  const why = graph.edges.filter((e) => e.kind === 'WHY' && off(e.source) && off(e.target) && e.source !== e.target);
  const maxW = Math.max(1e-9, ...why.map((e) => e.abs_weight));
  const seen = new Set<string>();
  const pushes: Push[] = [];
  for (const e of why.sort((a, b) => b.abs_weight - a.abs_weight)) {
    const key = [e.source, e.target].sort().join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    pushes.push({ from: `t:${e.source}`, to: `t:${e.target}`, strength: e.abs_weight / maxW, band: e.band });
  }

  const changeBegan = mode === 'change' ? (snapshot.change_started_at_ms ?? openApi?.changeStartTs ?? null) : null;
  const spread = mode === 'change' ? computeSpread(field, nodes, origin, pushes, changeBegan) : [];

  const trusted = b.calibration.report.is_trusted;
  const ready = b.bootstrap.ready;
  const stages: Stage[] = [
    { label: `Read ${b.bootstrap.tags} tags`, status: ready ? 'done' : 'now' },
    { label: `Mapped ${levels[1].length} groups`, status: ready ? 'done' : 'todo' },
    { label: 'Learned normal', status: trusted ? 'done' : ready ? 'now' : 'todo' },
    { label: mode === 'change' ? 'Tracing a change' : 'Watching for change', status: trusted ? 'now' : 'todo' },
    mode === 'change'
      ? { label: "Confirm it's back", status: 'todo' }
      : { label: 'Back to normal', status: trusted && all.length ? 'done' : 'todo' },
  ];

  const g = snapshot.global_state;
  const ewScore = g.early_warning ?? g.earlyWarning.intensity ?? 0;
  const tti = snapshot.tti?.value_seconds;
  const ends = all.map((e) => e.endTs).filter((t): t is number => t != null);

  return {
    asOf: field.as_of_ms,
    entity: field.entity,
    plantLabel: b.status.level,
    mode,
    live: {
      connected: b.feeder.plant === 'CONNECTED' || b.feeder.connected,
      streaming: b.feeder.streaming,
      ingestAgeS: b.feeder.last_ingest_age_s,
      calibrationTrusted: trusted,
    },
    engine: {
      state: g.current_state,
      trajectory: g.ovxTrajectory,
      earlyWarning: { active: g.earlyWarning.status === 'ACTIVE' || ewScore > 0.5, score: ewScore },
      severity: graph.live.severity,
      energy: g.instability_energy,
    },
    decisionPending: Boolean(b.decisions?.pending),
    stages,
    nodes,
    levels,
    pushes,
    origin,
    drivers,
    spread,
    episodes,
    flickers,
    timing: {
      changeBegan,
      lastNormal: snapshot.normal_until_ms,
      nextStateAt: tti != null && tti < TTI_CEILING_S ? field.as_of_ms + tti * 1000 : null,
      lastEpisodeEnd: ends.length ? Math.max(...ends) : null,
    },
    counts: {
      tags: levels[3].length,
      units: levels[1].length,
      loops: levels[2].length,
      changedTags: levels[3].filter((id) => nodes[id].state !== 'normal').length,
      heldUnits: levels[1].filter((id) => nodes[id].state !== 'normal').length,
    },
  };
}

/** The engine's forecast ceiling: at or above this, no change is expected. */
const TTI_CEILING_S = 7199.5;
/** Without map history for an episode, anything this short is treated as a flicker. */
const FLICKER_MAX_S = 15;
/** The map confirms a few readings after the engine; look this far past the end. */
const MAP_LAG_MS = 5_000;

/**
 * Did the map leave normal anywhere (tag word, or any level held) while this
 * episode ran? The engine reacts in a reading or two; the map confirms over
 * several, so an episode the map never saw is an engine-only flicker.
 */
function mapConfirmation(field: ApiField) {
  const h = field.history;
  const levels = [h.tags, h.loops, h.loops_held, h.units, h.units_held, { plant: h.plant }, { plant: h.plant_held }];
  return (e: ApiEpisode): boolean => {
    const from = e.changeStartTs ?? e.startTs;
    const to = (e.endTs ?? field.as_of_ms) + MAP_LAG_MS;
    const idx: number[] = [];
    h.stamps.forEach((t, i) => {
      if (t >= from && t <= to) idx.push(i);
    });
    if (!idx.length || from < h.stamps[0]) return (e.durationSeconds ?? Infinity) >= FLICKER_MAX_S;
    return levels.some((rec) => Object.values(rec).some((series) => idx.some((i) => (series?.[i] ?? 0) > 0)));
  };
}
