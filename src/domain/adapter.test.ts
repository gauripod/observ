import { describe, expect, it } from 'vitest';
import { buildModel, toNodeState } from './adapter';
import { fixtureBundle } from './fixture';
import { focusSet, layoutMap, visibleLevels } from './graph';
import { memoryStrip, relatedEpisodes } from './memory';

const model = buildModel(fixtureBundle('change'));
const quiet = buildModel(fixtureBundle('quiet'));

describe('toNodeState', () => {
  it('lets a changed word win over held', () => {
    expect(toNodeState('changed', true)).toBe('changed');
    expect(toNodeState(2, false)).toBe('changed');
  });
  it('shows held only when the word is normal', () => {
    expect(toNodeState('operating_normally', true)).toBe('held');
    expect(toNodeState(0, false)).toBe('normal');
  });
});

describe('buildModel', () => {
  it('keeps the plant structure: 7 groups, 15 subgroups, 29 tags', () => {
    expect(model.levels[1]).toHaveLength(7);
    expect(model.levels[2]).toHaveLength(15);
    expect(model.levels[3]).toHaveLength(29);
  });

  it('orders groups as the loops list them, not alphabetically', () => {
    expect(model.levels[1].slice(0, 3)).toEqual(['u:UT01', 'u:MX01', 'u:CL01']);
  });

  it('marks the origin and the shares of the change', () => {
    expect(model.origin).toBe('t:MX01-TI202');
    expect(Math.round(model.drivers[0].share)).toBe(76);
    expect(model.nodes['t:MX01-TI202'].share).toBeGreaterThan(70);
  });

  it('keeps only WHY pushes between tags that are off normal, once per pair', () => {
    const pairs = model.pushes.map((p) => `${p.from}>${p.to}`);
    expect(pairs).toContain('t:MX01-TI202>t:MX01-JI203');
    expect(pairs).not.toContain('t:MX01-TI202>t:MX01-TIC201'); // TIC201 is normal
    expect(pairs).not.toContain('t:TS01-SI710>t:TS01-WI711');
    expect(model.pushes[0].strength).toBe(1);
  });

  it('orders the spread from the tag up to the plant', () => {
    const order = model.spread.map((s) => s.id);
    expect(order[0]).toBe('t:MX01-TI202');
    expect(order[order.length - 1]).toBe('plant');
    expect(model.spread[0].why).toBe('started here');
    expect(model.spread.find((s) => s.id === 't:MX01-JI203')?.why).toMatch(/pushed by MX01-TI202/);
  });

  it('counts what the headline shows', () => {
    expect(model.counts.changedTags).toBe(3);
    expect(model.counts.heldUnits).toBe(2);
  });
});

describe('graph', () => {
  it('change path shows only off-normal nodes plus the plant', () => {
    const cols = visibleLevels(model, 'path');
    expect(cols.map((c) => c.length)).toEqual([1, 2, 3, 3]);
    expect(visibleLevels(model, 'all').flat()).toHaveLength(52);
  });

  it('grows taller than the viewport instead of squashing rows', () => {
    const layout = layoutMap(visibleLevels(model, 'all'), 1000, 400);
    expect(layout.height).toBeGreaterThan(400);
    expect(layout.tight[3]).toBe(true);
  });

  it('focus covers ancestors and push neighbours', () => {
    const f = focusSet(model, 't:MX01-JI203');
    expect(f.has('plant')).toBe(true);
    expect(f.has('t:MX01-TI202')).toBe(true);
  });
});

describe('memory', () => {
  it('puts the same subgroup first', () => {
    const rel = relatedEpisodes(model);
    expect(rel[0].episode.tag).toBe('MX01-TIC201');
    expect(rel[0].reason).toBe('same subgroup as the start');
  });

  it('buckets episodes into a strip', () => {
    const now = model.asOf;
    const cells = memoryStrip(model.episodes, now - 30 * 60_000, now, 15);
    expect(cells).toHaveLength(15);
    const inWindow = model.episodes.filter((e) => e.startTs >= now - 30 * 60_000 && e.startTs < now);
    expect(cells.reduce((s, c) => s + c.count, 0)).toBe(inWindow.length);
    expect(inWindow.length).toBeLessThan(model.episodes.length); // the 35-min-old one is outside
  });
});

describe('flickers vs changes', () => {
  it('keeps short engine-only episodes out of the change history', () => {
    expect(model.flickers.map((e) => e.tag)).toEqual(['TS01-SI710', 'TS01-WI711', 'CP02-TIC502']);
    expect(model.episodes.every((e) => e.confirmed)).toBe(true);
  });
});

describe('quiet capture (live API, 18:56)', () => {
  it('reads as quiet: nothing off normal, no origin, no spread', () => {
    expect(quiet.mode).toBe('quiet');
    expect(quiet.counts.changedTags).toBe(0);
    expect(quiet.origin).toBeNull();
    expect(quiet.spread).toEqual([]);
  });

  it('treats the engine-only episodes as flickers and drops quiet-* records', () => {
    expect(quiet.episodes).toEqual([]);
    expect(quiet.flickers.map((e) => e.tag)).toEqual(['TS01-WI711', 'CP02-PI504']);
  });

  it("shows the engine's ranking as a watch list without marking the map", () => {
    expect(quiet.drivers[0]).toMatchObject({ tag: 'TS01-PIC701', share: 44.4, action: 'Decrease' });
    expect(Object.values(quiet.nodes).every((n) => n.share == null)).toBe(true);
  });

  it('shows the plant and its groups instead of an empty change path', () => {
    expect(visibleLevels(quiet, 'path').map((c) => c.length)).toEqual([1, 7, 0, 0]);
  });

  it('forecasts the next state from tti and reports no decision', () => {
    expect(quiet.timing.nextStateAt).toBe(quiet.asOf + 82530);
    expect(quiet.decisionPending).toBe(false);
    expect(quiet.stages[3].label).toBe('Watching for change');
  });
});
