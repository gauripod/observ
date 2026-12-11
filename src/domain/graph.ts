import type { ExecutionSpaceModel, Level } from './types';

export type View = 'path' | 'all';
export type Direction = 'spread' | 'built';

export interface Point {
  x: number;
  y: number;
}

export interface MapLayout {
  ids: string[];
  pos: Record<string, Point>;
  colX: [number, number, number, number];
  height: number;
  /** Rows in a column are too close for a second label line. */
  tight: [boolean, boolean, boolean, boolean];
}

/**
 * Which nodes a view shows, per level. Change path = everything off normal.
 * With nothing off normal, the path is the plant and its groups — a calm
 * overview rather than an empty canvas.
 */
export function visibleLevels(m: ExecutionSpaceModel, view: View): string[][] {
  if (view === 'all') return m.levels.map((l) => [...l]);
  if (m.mode === 'quiet') return m.levels.map((l, i) => (i <= 1 ? [...l] : []));
  return m.levels.map((l, i) => (i === 0 ? [...l] : l.filter((id) => m.nodes[id].state !== 'normal')));
}

export const LAYOUT = {
  gutter: 28,
  labelWidth: 170, // room kept right of the last column for tag labels
  row: 32, // minimum vertical pitch per node
  top: 64, // clears the sticky column header
  bottom: 36,
};

/**
 * Columns sit on the page gutter, evenly spaced; rows fill the height and grow
 * past the viewport when a column is long (the map then scrolls).
 */
export function layoutMap(cols: string[][], width: number, viewportHeight: number): MapLayout {
  const { gutter, labelWidth, row, top, bottom } = LAYOUT;
  const usable = Math.max(320, width - gutter * 2 - labelWidth);
  const colX = [0, 1, 2, 3].map((i) => gutter + 8 + (usable * i) / 3) as MapLayout['colX'];
  const longest = Math.max(...cols.map((c) => c.length));
  const height = Math.max(viewportHeight, longest * row + top + bottom);
  const inner = height - top - bottom;

  const pos: Record<string, Point> = {};
  const tight = [false, false, false, false] as MapLayout['tight'];
  cols.forEach((ids, level) => {
    const pitch = inner / Math.max(ids.length, 1);
    tight[level] = pitch < 36;
    ids.forEach((id, i) => {
      pos[id] = { x: colX[level], y: ids.length === 1 ? top + inner / 2 : top + pitch * (i + 0.5) };
    });
  });
  return { ids: cols.flat(), pos, colX, height, tight };
}

/** The focused node, its ancestors, its children and the tags it pushes or is pushed by. */
export function focusSet(m: ExecutionSpaceModel, id: string | null): Set<string> {
  const out = new Set<string>();
  if (!id || !m.nodes[id]) return out;
  let n: string | null = id;
  while (n) {
    out.add(n);
    n = m.nodes[n].parent;
  }
  m.nodes[id].children.forEach((c) => out.add(c));
  for (const p of m.pushes) {
    if (p.from === id) out.add(p.to);
    if (p.to === id) out.add(p.from);
  }
  return out;
}

/** Column header copy for each reading direction. */
export function columnCaptions(dir: Direction, m: ExecutionSpaceModel): [string, string][] {
  if (dir === 'spread' && m.mode === 'quiet') {
    return [
      ['Plant', 'operating normally'],
      ['Group', 'nothing held'],
      ['Subgroup', 'nothing held'],
      ['Tag', 'nothing changed'],
    ];
  }
  if (dir === 'spread') {
    return [
      ['Plant', '④ held last'],
      ['Group', '③ held'],
      ['Subgroup', '② held'],
      ['Tag', '① changes first'],
    ];
  }
  return [
    ['Plant', `contains ${m.counts.units} groups`],
    ['Groups', `contain ${m.counts.loops} subgroups`],
    ['Subgroups', `contain ${m.counts.tags} tags`],
    ['Tags', 'live readings'],
  ];
}

export const nodeName = (m: ExecutionSpaceModel, id: string): string => {
  const n = m.nodes[id];
  if (!n) return id;
  return n.code ? `${n.code} · ${n.label}` : n.label;
};

export const levelOf = (m: ExecutionSpaceModel, id: string): Level => m.nodes[id].level;
