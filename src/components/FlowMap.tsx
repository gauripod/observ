import { memo, useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import { clock, pct } from '../domain/format';
import {
  columnCaptions,
  focusSet,
  layoutMap,
  nodeName,
  visibleLevels,
  type Direction,
  type Point,
  type View,
} from '../domain/graph';
import { pastCount } from '../domain/memory';
import { isLit } from '../domain/spread';
import type { ExecutionSpaceModel, PlantNode, SpreadStep } from '../domain/types';
import { useElementSize } from '../hooks/useElementSize';
import { useTweenedPositions } from '../hooks/useTween';
import { STATE_WORD, stateClass } from './words';

interface Props {
  model: ExecutionSpaceModel;
  view: View;
  dir: Direction;
  selected: string | null;
  onSelect: (id: string | null) => void;
  replayAt: number | null;
  reached: Record<string, number>;
  spread: SpreadStep[];
}

const RADIUS = [9, 7, 6, 5] as const;
const HEADER_H = 46;

/* ---- small geometry helpers ---- */
type Cubic = [Point, Point, Point, Point];
const at = ([a, b, c, d]: Cubic, t: number): Point => {
  const u = 1 - t;
  return {
    x: u * u * u * a.x + 3 * u * u * t * b.x + 3 * u * t * t * c.x + t * t * t * d.x,
    y: u * u * u * a.y + 3 * u * u * t * b.y + 3 * u * t * t * c.y + t * t * t * d.y,
  };
};
const angleAt = ([a, b, c, d]: Cubic, t: number): number => {
  const u = 1 - t;
  const dx = 3 * u * u * (b.x - a.x) + 6 * u * t * (c.x - b.x) + 3 * t * t * (d.x - c.x);
  const dy = 3 * u * u * (b.y - a.y) + 6 * u * t * (c.y - b.y) + 3 * t * t * (d.y - c.y);
  return Math.atan2(dy, dx);
};
const pathOf = ([a, b, c, d]: Cubic) => `M${a.x},${a.y} C${b.x},${b.y} ${c.x},${c.y} ${d.x},${d.y}`;

function Chevron({ p, angle, className }: { p: Point; angle: number; className: string }) {
  return (
    <path
      className={className}
      d="M-3,-3.5 L1.5,0 L-3,3.5"
      transform={`translate(${p.x} ${p.y}) rotate(${(angle * 180) / Math.PI})`}
    />
  );
}

/**
 * The map: four columns (plant · group · subgroup · tag) laid out on one grid.
 * SVG so labels stay crisp and every node is focusable; positions tween between
 * views so the reader keeps their place.
 */
export const FlowMap = memo(function FlowMap({ model, view, dir, selected, onSelect, replayAt, reached, spread }: Props) {
  const [wrapRef, size] = useElementSize<HTMLDivElement>();
  const [hover, setHover] = useState<string | null>(null);

  const cols = useMemo(() => visibleLevels(model, view), [model, view]);
  const layout = useMemo(
    () => layoutMap(cols, size.width || 1000, Math.max(320, size.height || 600)),
    [cols, size.width, size.height],
  );
  const pos = useTweenedPositions(layout.pos);
  const focus = useMemo(() => focusSet(model, hover ?? selected), [model, hover, selected]);
  const captions = columnCaptions(dir, model);
  const visible = useMemo(() => new Set(layout.ids), [layout.ids]);

  const lit = (id: string) => isLit(id, model.nodes[id].state, replayAt, reached);
  const newest = replayAt == null ? null : [...spread].reverse().find((s) => s.at <= replayAt)?.id ?? null;
  const dimmed = (...ids: string[]) => focus.size > 0 && ids.some((id) => !focus.has(id));

  // Keep a node picked from the side panel in view.
  useEffect(() => {
    const el = wrapRef.current;
    const p = selected ? layout.pos[selected] : null;
    if (!el || !p) return;
    const top = p.y - HEADER_H;
    if (top < el.scrollTop + 40 || p.y > el.scrollTop + el.clientHeight - 40) {
      el.scrollTo({ top: Math.max(0, p.y - el.clientHeight / 2), behavior: 'smooth' });
    }
  }, [selected, layout.pos, wrapRef]);

  const onKey = (id: string) => (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelect(id);
    }
  };

  /* ---- containment edges: parent ↔ child ---- */
  const edges = layout.ids
    .map((id) => model.nodes[id])
    .filter((n): n is PlantNode & { parent: string } => n.parent != null && visible.has(n.parent))
    .map((n) => {
      const a = pos[n.parent];
      const b = pos[n.id];
      if (!a || !b) return null;
      const mx = (a.x + b.x) / 2;
      const c: Cubic = [a, { x: mx, y: a.y }, { x: mx, y: b.y }, b];
      const on = n.state !== 'normal' && lit(n.id);
      const showChevron = on || (view === 'path' && dir === 'built');
      const angle = angleAt(c, 0.5) + (dir === 'spread' ? Math.PI : 0);
      return (
        <g key={`e-${n.id}`} className={`${stateClass(n.state)} ${dimmed(n.id, n.parent) ? 'dim' : ''}`}>
          <path className={`edge ${on ? 'on' : ''}`} d={pathOf(c)} />
          {showChevron && <Chevron p={at(c, 0.5)} angle={angle} className={`chev ${on ? 'on' : ''}`} />}
        </g>
      );
    });

  /* ---- sideways pushes: tag → tag, only when reading the spread ---- */
  const pushes =
    dir !== 'spread'
      ? []
      : model.pushes
          .filter((p) => visible.has(p.from) && visible.has(p.to) && pos[p.from] && pos[p.to])
          .map((p) => {
            const a = pos[p.from];
            const b = pos[p.to];
            const k = 110 + Math.abs(b.y - a.y) * 0.18;
            const c: Cubic = [a, { x: a.x + k, y: a.y }, { x: b.x + k, y: b.y }, b];
            const on = lit(p.to);
            if (!on) return null;
            const target = model.nodes[p.to];
            return (
              <g
                key={`p-${p.from}-${p.to}`}
                className={`${stateClass(target.state)} ${dimmed(p.from, p.to) ? 'dim' : ''}`}
                style={{ opacity: 0.45 + 0.55 * p.strength }}
              >
                <path className={`push ${replayAt != null ? 'flow' : ''}`} d={pathOf(c)} />
                <Chevron p={at(c, 0.9)} angle={angleAt(c, 0.9)} className="chev on" />
                <title>{`${p.from.slice(2)} pushes ${p.to.slice(2)} · ${p.band.toLowerCase()}`}</title>
              </g>
            );
          });

  /* ---- nodes ---- */
  const nodes = layout.ids.map((id) => {
    const n = model.nodes[id];
    const p = pos[id];
    if (!p) return null;
    const r = RADIUS[n.level];
    const on = n.state !== 'normal' && lit(id);
    const tight = layout.tight[n.level];
    const isOrigin = id === model.origin;
    // Memory ring on tags only: on parents it would mark nearly everything.
    const past = n.level === 3 ? pastCount(model, id) : 0;
    const share = n.share != null ? pct(n.share) : '';
    const line1 = n.code ? `${n.code} · ${n.label}` : n.label;
    const line2 = on ? `${STATE_WORD[n.state]}${share ? ` · ${share}` : ''}` : '';
    const twoLines = !tight && line2;
    const tx = p.x + r + 9;

    return (
      <g
        key={id}
        className={`node fadein ${stateClass(n.state)} ${n.state} ${on ? 'on' : ''} ${dimmed(id) ? 'dim' : ''}`}
        role="button"
        tabIndex={0}
        aria-label={`${nodeName(model, id)}: ${STATE_WORD[n.state]}${isOrigin ? ', where the change started' : ''}`}
        aria-pressed={selected === id}
        onClick={(e) => {
          e.stopPropagation();
          onSelect(selected === id ? null : id);
        }}
        onKeyDown={onKey(id)}
        onMouseEnter={() => setHover(id)}
        onMouseLeave={() => setHover(null)}
        onFocus={() => setHover(id)}
        onBlur={() => setHover(null)}
      >
        <circle className="hit" cx={p.x} cy={p.y} r={14} />
        {newest === id && <circle className="pulse" cx={p.x} cy={p.y} r={r + 2} />}
        {past > 0 && <circle className="ring-mem" cx={p.x} cy={p.y} r={r + (isOrigin && on ? 8 : 4)} />}
        {isOrigin && on && <circle className="ring-start" cx={p.x} cy={p.y} r={r + 4} />}
        {selected === id && <circle className="ring-sel" cx={p.x} cy={p.y} r={r + 11} />}
        <circle className="dot" cx={p.x} cy={p.y} r={r} />
        {twoLines ? (
          <>
            <text className="l1" x={tx} y={p.y - 2}>
              {line1}
            </text>
            <text className="l2" x={tx} y={p.y + 13}>
              {line2}
            </text>
          </>
        ) : (
          <text className="l1" x={tx} y={p.y + 4.5}>
            {line1}
            {on && share && (
              <tspan className="l2" dx={8}>
                {share}
              </tspan>
            )}
          </text>
        )}
        {past > 0 && <title>{`${past} past episode${past > 1 ? 's' : ''} here in the last hour`}</title>}
      </g>
    );
  });

  const litCount = replayAt == null ? 0 : spread.filter((s) => s.at <= replayAt).length;

  return (
    <div className="mapwrap" ref={wrapRef} onClick={() => onSelect(null)}>
      <div className="cols" aria-hidden>
        {captions.map(([title, sub], i) => (
          <div key={title} className="col" style={{ left: layout.colX[i] - 4 }}>
            <b>{title}</b>
            <span>{sub}</span>
          </div>
        ))}
        {[0, 1, 2].map((i) => (
          <span key={i} className="arrow" style={{ left: (layout.colX[i] + layout.colX[i + 1]) / 2 + 20 }}>
            {dir === 'spread' ? '←' : '→'}
          </span>
        ))}
      </div>

      <svg className="map" width={size.width || 1000} height={layout.height} role="group" aria-label="Plant map">
        <g>{edges}</g>
        <g>{pushes}</g>
        <g>{nodes}</g>
      </svg>

      {replayAt != null && (
        <div className="replay-clock" role="status">
          Replay <b>{clock(replayAt)}</b>
          <span>
            {litCount} of {spread.length} reached
          </span>
        </div>
      )}
    </div>
  );
});
