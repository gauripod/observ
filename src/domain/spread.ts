import type { ApiField, NodeState, PlantNode, Push, SpreadStep } from './types';

/**
 * Order in which the change reached each affected node.
 *
 * The map history holds one value per step for every level (0 normal, 1 changing,
 * 2 changed) plus a parallel *_held series. A node is "reached" at the first step
 * at or after the change start where its word is non-zero or it is held.
 */
export function computeSpread(
  field: ApiField,
  nodes: Record<string, PlantNode>,
  origin: string | null,
  pushes: Push[],
  since: number | null,
): SpreadStep[] {
  const h = field.history;
  const stamps = h.stamps;
  const start = since ?? stamps[0] ?? 0;

  const seriesFor = (n: PlantNode): [number[] | undefined, number[] | undefined] => {
    if (n.level === 0) return [h.plant, h.plant_held];
    const raw = n.id.slice(2);
    if (n.level === 1) return [h.units[raw], h.units_held[raw]];
    if (n.level === 2) return [h.loops[raw], h.loops_held[raw]];
    return [h.tags[raw], undefined];
  };

  const firstReached = (n: PlantNode): number | null => {
    const [word, held] = seriesFor(n);
    for (let i = 0; i < stamps.length; i++) {
      if (stamps[i] < start) continue;
      if ((word?.[i] ?? 0) > 0 || (held?.[i] ?? 0) > 0) return stamps[i];
    }
    return null;
  };

  const affected = Object.values(nodes).filter((n) => n.state !== 'normal');
  const steps: SpreadStep[] = affected.map((n) => ({
    id: n.id,
    at: firstReached(n) ?? start + (3 - n.level) * 1000, // fall back to level order
    why: whyText(n, nodes, origin, pushes),
    state: n.state,
  }));

  // Earliest first; on ties, deeper levels first (the cause rolls up).
  return steps.sort((a, b) => a.at - b.at || nodes[b.id].level - nodes[a.id].level);
}

function whyText(n: PlantNode, nodes: Record<string, PlantNode>, origin: string | null, pushes: Push[]): string {
  const kids = n.children.map((c) => nodes[c]);
  const hit = kids.filter((k) => k.state !== 'normal').length;
  switch (n.level) {
    case 3: {
      if (n.id === origin) return 'started here';
      const by = pushes.filter((p) => p.to === n.id).sort((a, b) => b.strength - a.strength)[0];
      return by ? `pushed by ${nodes[by.from]?.label ?? by.from} · ${by.band.toLowerCase()}` : 'changed on its own';
    }
    case 2:
      return hit === 1 && kids.length > 1 ? 'rolled up from its tag' : `${hit} of ${kids.length} tags changed`;
    case 1:
      return hit === kids.length ? 'all subgroups held' : `${hit} of ${kids.length} subgroups held`;
    default:
      return `${hit} of ${kids.length} groups held`;
  }
}

/** id → time the node was reached, for replay. */
export function reachedIndex(spread: SpreadStep[]): Record<string, number> {
  return Object.fromEntries(spread.map((s) => [s.id, s.at]));
}

/** During replay a node is lit once the clock passes its reach time. */
export function isLit(id: string, state: NodeState, replayAt: number | null, reached: Record<string, number>): boolean {
  if (replayAt == null) return state !== 'normal';
  const at = reached[id];
  return at != null && at <= replayAt;
}
