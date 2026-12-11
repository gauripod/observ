import { computeSpread } from './spread';
import type {
  ApiBundle,
  ApiEpisode,
  EngineState,
  Episode,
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

  // Episodes, newest first.
  const episodes: Episode[] = [...epList.episodes]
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
    }));
  const openApi = epList.episodes.find(isOpen) ?? null;

  // Shares of the change, from the open episode's attribution.
  const impacts = openApi?.rootCauseImpacts ?? [];
  const total = impacts.reduce((s, i) => s + i.impact, 0) || 1;
  const drivers = impacts
    .map((i) => ({ tag: i.tag, share: (i.impact / total) * 100 }))
    .sort((a, b) => b.share - a.share);
  for (const d of drivers) {
    const n = nodes[`t:${d.tag}`];
    if (n) n.share = d.share;
  }

  const originTag = field.where.origin_tag ?? openApi?.rootCause ?? null;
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

  const changeBegan = snapshot.change_started_at_ms ?? openApi?.changeStartTs ?? null;
  const spread = changeBegan != null || origin ? computeSpread(field, nodes, origin, pushes, changeBegan) : [];

  const trusted = b.calibration.report.is_trusted;
  const tracing = Boolean(openApi || origin);
  const stages: Stage[] = [
    { label: `Read ${b.bootstrap.tags} tags`, status: b.bootstrap.ready ? 'done' : 'now' },
    { label: `Mapped ${levels[1].length} groups`, status: b.bootstrap.ready ? 'done' : 'todo' },
    { label: 'Learned normal', status: trusted ? 'done' : b.bootstrap.ready ? 'now' : 'todo' },
    { label: tracing ? 'Tracing a change' : 'Watching for change', status: trusted ? 'now' : 'todo' },
    { label: "Confirm it's back", status: 'todo' },
  ];

  const g = snapshot.global_state;
  return {
    asOf: field.as_of_ms,
    entity: field.entity,
    plantLabel: b.status.level,
    live: {
      connected: b.feeder.plant === 'CONNECTED' || b.feeder.connected,
      ingestAgeS: b.feeder.last_ingest_age_s,
      calibrationTrusted: trusted,
    },
    engine: {
      state: g.current_state,
      trajectory: g.ovxTrajectory,
      earlyWarning: { active: g.earlyWarning.status === 'ACTIVE', score: g.earlyWarning.intensity },
    },
    stages,
    nodes,
    levels,
    pushes,
    origin,
    drivers,
    spread,
    episodes,
    timing: {
      changeBegan,
      lastNormal: snapshot.normal_until_ms,
      nextStateAt: g.next_state_eta_ms ?? null,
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
