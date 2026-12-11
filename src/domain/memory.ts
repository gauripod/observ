import type { Episode, ExecutionSpaceModel, NodeState } from './types';

/** All tag ids at or under a node. */
export function tagsUnder(m: ExecutionSpaceModel, id: string): string[] {
  const n = m.nodes[id];
  if (!n) return [];
  if (n.level === 3) return [n.label];
  return n.children.flatMap((c) => tagsUnder(m, c));
}

/** Episodes (and, optionally, brief flickers) rooted at or under this node, newest first. */
export function episodesFor(m: ExecutionSpaceModel, id: string, withFlickers = false): Episode[] {
  const tags = new Set(tagsUnder(m, id));
  const pool = withFlickers ? [...m.episodes, ...m.flickers].sort((a, b) => b.startTs - a.startTs) : m.episodes;
  return pool.filter((e) => tags.has(e.tag));
}

/** Closed episodes and flickers per node, for the dashed "has history" ring. */
export function pastCount(m: ExecutionSpaceModel, id: string): number {
  return episodesFor(m, id, true).filter((e) => !e.open).length;
}

export interface RelatedEpisode {
  episode: Episode;
  reason: string;
}

/**
 * Past episodes on the parts this change touched, closest relation first:
 * same tag → same subgroup → same group.
 */
export function relatedEpisodes(m: ExecutionSpaceModel): RelatedEpisode[] {
  const open = m.episodes.find((e) => e.open);
  if (!open) return m.episodes.slice(0, 3).map((episode) => ({ episode, reason: '' }));
  const touched = Object.values(m.nodes).filter((n) => n.state !== 'normal' && n.level > 0);
  const out: (RelatedEpisode & { rank: number })[] = [];
  for (const e of m.episodes) {
    if (e.open) continue;
    const tagNode = m.nodes[`t:${e.tag}`];
    if (!tagNode) continue;
    if (touched.some((n) => n.id === tagNode.id)) {
      out.push({ episode: e, reason: 'same tag', rank: 0 });
      continue;
    }
    const loop = tagNode.parent!;
    const unit = m.nodes[loop].parent!;
    const originLoop = m.origin ? m.nodes[m.origin].parent : null;
    if (loop === originLoop) out.push({ episode: e, reason: 'same subgroup as the start', rank: 1 });
    else if (touched.some((n) => n.id === loop)) out.push({ episode: e, reason: 'same subgroup as this change', rank: 1 });
    else if (touched.some((n) => n.id === unit)) out.push({ episode: e, reason: `same group (${m.nodes[unit].code})`, rank: 2 });
  }
  return out.sort((a, b) => a.rank - b.rank || b.episode.startTs - a.episode.startTs).map(({ episode, reason }) => ({ episode, reason }));
}

export interface StripCell {
  from: number;
  to: number;
  count: number;
  worst: NodeState | null;
}

/** Fixed-width time buckets coloured by the worst episode that started in each. */
export function memoryStrip(episodes: Episode[], from: number, to: number, cells = 15): StripCell[] {
  const w = (to - from) / cells;
  const rank: Record<NodeState, number> = { normal: 0, held: 1, changing: 2, changed: 3 };
  return Array.from({ length: cells }, (_, i) => {
    const a = from + i * w;
    const b = a + w;
    const inCell = episodes.filter((e) => e.startTs >= a && e.startTs < b);
    const worst = inCell.reduce<NodeState | null>((acc, e) => (!acc || rank[e.state] > rank[acc] ? e.state : acc), null);
    return { from: a, to: b, count: inCell.length, worst };
  });
}
