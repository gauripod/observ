import type { ApiBundle, ApiEpisode, ApiField, EngineState, MapWord } from './types';

/*
 * Two samples in the exact shapes of the live endpoints, used when no backend
 * is configured. Both use the plant's real structure (7 units, 15 loops, 29 tags).
 *
 *  quiet  — values captured from the live demo-system API on 2026-12-11 at
 *           18:56 IST: plant operating normally, while the engine briefly
 *           flagged TS01-WI711 and CP02-PI504 (2–6 s each) and recovered before
 *           the map confirmed anything. This is the state the plant is in most
 *           of the time, and where the live page reads as alarming.
 *  change — an illustrative change starting at MX01-TI202 that the map
 *           confirms and that rolls up to the plant.
 */

export type Scenario = 'quiet' | 'change';

const LOOPS: [unit: string, unitName: string, loop: string, tags: string[]][] = [
  ['UT01', 'Utilities', 'Steam header', ['UT01-PI101', 'UT01-TI102']],
  ['UT01', 'Utilities', 'Compressed air', ['UT01-PI110']],
  ['MX01', 'Rubber mixing', 'Mixer temperature', ['MX01-TIC201', 'MX01-TI202']],
  ['MX01', 'Rubber mixing', 'Mixer drive', ['MX01-JI203', 'MX01-PI204']],
  ['CL01', 'Calendering', 'Roll temperature', ['CL01-TIC301', 'CL01-TIC302']],
  ['CL01', 'Calendering', 'Line and gauge', ['CL01-SI303', 'CL01-ZI304']],
  ['CP01', 'Curing press 1', 'Platen temperature', ['CP01-TIC401', 'CP01-TIC402']],
  ['CP01', 'Curing press 1', 'Press pressure', ['CP01-PIC403', 'CP01-PI404']],
  ['CP02', 'Curing press 2', 'Platen temperature', ['CP02-TIC501', 'CP02-TIC502']],
  ['CP02', 'Curing press 2', 'Press pressure', ['CP02-PIC503', 'CP02-PI504']],
  ['AS01', 'Crimping', 'Crimp force', ['AS01-WI601']],
  ['AS01', 'Crimping', 'Crimp diameter', ['AS01-ZI602']],
  ['TS01', 'Test and validation', 'Static rig', ['TS01-PIC701', 'TS01-ZI702', 'TS01-WI703', 'TS01-PDI704']],
  ['TS01', 'Test and validation', 'Dynamic rig', ['TS01-SI710', 'TS01-WI711', 'TS01-TI712']],
  ['TS01', 'Test and validation', 'Burst', ['TS01-PI720']],
];
const ALL_TAGS = LOOPS.flatMap(([, , , t]) => t);
const UNITS = [...new Map(LOOPS.map(([u, n]) => [u, n])).entries()];
const loopId = (unit: string, loop: string) => `${unit}-${loop.toLowerCase().replace(/\s+/g, '-')}`;
const loopOfTag = (tag: string) => {
  const l = LOOPS.find(([, , , tags]) => tags.includes(tag))!;
  return loopId(l[0], l[2]);
};

/** Suggested levers per tag, as /api/v1_1/graph/live returned them at capture. */
const HOW: Record<string, string> = {
  'AS01-WI601': 'Increase', 'AS01-ZI602': 'Decrease', 'CL01-SI303': 'Decrease', 'CL01-TIC301': 'Decrease',
  'CL01-TIC302': 'Decrease', 'CL01-ZI304': 'Increase', 'CP01-PI404': 'Decrease', 'CP01-PIC403': 'Increase',
  'CP01-TIC401': 'Decrease', 'CP01-TIC402': 'Decrease', 'CP02-PI504': 'Increase', 'CP02-PIC503': 'Increase',
  'CP02-TIC501': 'Increase', 'CP02-TIC502': 'Decrease', 'MX01-JI203': 'Increase', 'MX01-PI204': 'Decrease',
  'MX01-TI202': 'Decrease', 'MX01-TIC201': 'Decrease', 'TS01-PDI704': 'Decrease', 'TS01-PI720': 'Decrease',
  'TS01-PIC701': 'Decrease', 'TS01-SI710': 'Decrease', 'TS01-TI712': 'Decrease', 'TS01-WI703': 'Decrease',
  'TS01-WI711': 'Decrease', 'TS01-ZI702': 'Increase', 'UT01-PI101': 'Increase', 'UT01-PI110': 'Increase',
  'UT01-TI102': 'Increase',
};

const WHY_EDGES: ApiBundle['graph']['edges'] = [
  { source: 'MX01-TI202', target: 'MX01-JI203', abs_weight: 900, band: 'STRONG', kind: 'WHY' },
  { source: 'MX01-TI202', target: 'CL01-ZI304', abs_weight: 500, band: 'MODERATE', kind: 'WHY' },
  { source: 'MX01-JI203', target: 'CL01-ZI304', abs_weight: 350, band: 'WEAK', kind: 'WHY' },
  { source: 'MX01-TI202', target: 'MX01-TIC201', abs_weight: 400, band: 'MODERATE', kind: 'WHY' },
  { source: 'UT01-PI101', target: 'TS01-WI711', abs_weight: 4, band: 'STRONG', kind: 'WHY' },
  { source: 'UT01-PI101', target: 'CP02-PI504', abs_weight: 2, band: 'STRONG', kind: 'WHY' },
];

const COMMON = {
  bootstrap: { ready: true, tags: 29, groups: 15, entity_id: 'demo-system' },
  status: {
    status: 'operational',
    calibration: 'FROZEN',
    entity_id: 'demo-system',
    entity_name: 'Plant',
    level: 'Air-spring plant · illustrative stand-in tags (mock feed)',
  },
  // As captured: the OPC UA client flag is false while the mock feed streams.
  feeder: { connected: false, paused: false, streaming: true, last_ingest_age_s: 0.2, plant: 'CONNECTED' },
  calibration: { report: { is_trusted: true, status: 'FROZEN' }, phase: 'frozen', progress: 1 },
  decisions: { pending: null },
} satisfies Partial<ApiBundle>;

/**
 * Map field with every level at 0 except where `marks` says otherwise.
 * marks: key (tag id, loop id, unit id or "plant") → [from, to) intervals.
 */
function buildField(
  asOf: number,
  stamps: number[],
  marks: Record<string, [number, number][]>,
  engineOn: number[],
  where: ApiField['where'],
): ApiField {
  const on = (key: string, t: number) => (marks[key] ?? []).some(([a, b]) => t >= a && t < b);
  const nowOn = (key: string) => on(key, asOf);
  const series = (key: string, v: number) => stamps.map((t) => (on(key, t) ? v : 0));
  const zeros = () => stamps.map(() => 0);

  return {
    as_of_ms: asOf,
    entity: 'demo-system',
    plant: { state: 'operating_normally', held: nowOn('plant') },
    units: UNITS.map(([id, name]) => ({ id, name: `${id} · ${name}`, state: 'operating_normally', held: nowOn(id) })),
    loops: LOOPS.map(([unit, unitName, loop, tags]) => {
      const id = loopId(unit, loop);
      return {
        id,
        name: `${unit}: ${unitName} · ${loop}`,
        unit,
        unit_name: `${unit} · ${unitName}`,
        state: 'operating_normally' as MapWord,
        held: nowOn(id),
        tags: tags.map((t) => ({ id: t, state: (nowOn(t) ? 'changed' : 'operating_normally') as MapWord })),
      };
    }),
    where,
    history: {
      stamps,
      state_words: ['operating_normally', 'changing', 'changed'],
      plant: zeros(),
      plant_held: series('plant', 1),
      units: Object.fromEntries(UNITS.map(([u]) => [u, zeros()])),
      units_held: Object.fromEntries(UNITS.map(([u]) => [u, series(u, 1)])),
      loops: Object.fromEntries(LOOPS.map(([u, , l]) => [loopId(u, l), zeros()])),
      loops_held: Object.fromEntries(LOOPS.map(([u, , l]) => [loopId(u, l), series(loopId(u, l), 1)])),
      tags: Object.fromEntries(ALL_TAGS.map((t) => [t, series(t, 2)])),
      engine: stamps.map((_, i) => (engineOn.includes(i) ? 1 : 0)),
    },
  };
}

function episode(
  id: string,
  tag: string,
  title: string,
  worst: EngineState,
  start: number,
  end: number | null,
  impacts: [string, number][] = [[tag, 1]],
): ApiEpisode {
  const open = end == null;
  return {
    episodeId: id,
    status: open ? 'OPEN' : 'CLOSED',
    openNow: open,
    startTs: start,
    endTs: end,
    changeStartTs: worst === 'STABLE' ? null : start,
    durationSeconds: end ? Math.round((end - start) / 1000) : undefined,
    worstState: worst,
    rootCause: tag,
    rootCauseImpacts: impacts.map(([t, impact], i) => ({ tag: t, impact, role: i ? 'CONTRIBUTOR' : 'PRIMARY' })),
    outcome: open ? { kind: 'ongoing', label: 'Ongoing', ongoing: true } : { kind: 'recovered', label: 'Recovered', ongoing: false },
    title,
  };
}

/* ------------------------------------------------------------------ *
 * Quiet — captured from the live API, 2026-12-11 18:56 IST.
 * ------------------------------------------------------------------ */

export const QUIET_AS_OF = 1796995573404;

function quietBundle(): ApiBundle {
  const t0 = 1796995472300; // feed restarted shortly before; 96 one-second steps
  const n = 96;
  const stamps = Array.from({ length: n }, (_, i) => Math.round(t0 + ((QUIET_AS_OF - t0) * i) / (n - 1)));

  return {
    ...COMMON,
    // The engine left STABLE at steps 0–3 and 64–69; no level of the map did.
    field: buildField(QUIET_AS_OF, stamps, {}, [0, 1, 2, 3, 64, 65, 66, 67, 68, 69], {
      origin_tag: null,
      origin_loop: null,
      changed_loops: [],
      held_loops: [],
    }),
    graph: {
      ts: QUIET_AS_OF,
      edges: WHY_EDGES,
      live: { top_drivers: ['TS01-PIC701', 'TS01-WI711', 'CP01-TIC401'], severity: 0.7554, instability_energy: 2.088, how_actions: HOW },
    },
    episodes: {
      episodes: [
        episode('chg-1796995538319', 'TS01-WI711', 'Weight Indicator 711 — Early Deviation', 'WATCH', 1796995538319, 1796995544709, [
          ['TS01-WI711', 0.7697], ['CP01-PI404', 0.0868], ['TS01-PIC701', 0.0332], ['MX01-TI202', 0.0251], ['TS01-PI720', 0.0231],
        ]),
        episode('quiet-1796995484721', 'TS01-WI711', 'Weight Indicator 711 — Stable Operation', 'STABLE', 1796995484721, 1796995486796),
        episode('chg-1796995472300', 'CP02-PI504', 'Pressure Indicator 504 — Early Deviation', 'WATCH', 1796995472300, 1796995476307, [
          ['CP02-PI504', 0.4997], ['TS01-PIC701', 0.1859], ['TS01-WI711', 0.1532], ['CP01-TIC401', 0.1328], ['CL01-SI303', 0.0107],
        ]),
      ],
    },
    snapshot: {
      computed_at_ms: QUIET_AS_OF,
      normal_until_ms: QUIET_AS_OF,
      change_started_at_ms: null,
      global_state: {
        current_state: 'STABLE',
        instability_energy: 2.088,
        ovxTrajectory: 'Improving',
        earlyWarning: { status: 'INACTIVE', intensity: 2e-13 },
        early_warning: 2e-13,
      },
      drivers: [
        { sensor_id: 'TS01-PIC701', impact_percent: 44.4 },
        { sensor_id: 'TS01-WI711', impact_percent: 38 },
        { sensor_id: 'CP01-TIC401', impact_percent: 7.1 },
        { sensor_id: 'CP02-PI504', impact_percent: 3.9 },
        { sensor_id: 'TS01-PI720', impact_percent: 2 },
        { sensor_id: 'CP01-PI404', impact_percent: 1.3 },
        { sensor_id: 'MX01-TI202', impact_percent: 1.2 },
      ],
      how: Object.entries(HOW).map(([tag, action]) => ({ tag, action, confidence: 0.8 })),
      tti: { value_seconds: 82.53 },
    },
  };
}

/* ------------------------------------------------------------------ *
 * Change — illustrative, on the real structure.
 * ------------------------------------------------------------------ */

/** Fixed "now" so the sample is stable. */
export const CHANGE_AS_OF = Date.UTC(2026, 11, 10, 12, 10, 32);
const CHANGE_START = CHANGE_AS_OF - 379_000; // 6 min 19 s before now

/** Seconds after the change start at which each node first leaves normal. */
const REACHED: Record<string, number> = {
  'MX01-TI202': 0,
  [loopId('MX01', 'Mixer temperature')]: 28,
  'MX01-JI203': 49,
  [loopId('MX01', 'Mixer drive')]: 67,
  MX01: 78,
  'CL01-ZI304': 105,
  [loopId('CL01', 'Line and gauge')]: 117,
  CL01: 132,
  plant: 147,
};

/** [tag, title, worst, minutes before now, seconds it lasted]. Short ones are engine-only flickers. */
const PAST: [string, string, EngineState, number, number][] = [
  ['TS01-SI710', 'Speed Indicator 710 — Early Deviation', 'WATCH', 6.8, 3],
  ['TS01-SI710', 'Speed Indicator 710 — Recovered', 'WATCH', 7.6, 32],
  ['CL01-TIC301', 'Temperature Controller 301 — Change', 'UNSTABLE', 7.7, 41],
  ['TS01-WI711', 'Weight Indicator 711 — Early Deviation', 'WATCH', 8.1, 4],
  ['CP01-PI404', 'Pressure Indicator 404 — Change', 'UNSTABLE', 8.9, 37],
  ['MX01-TIC201', 'Temperature Controller 201 — Change', 'UNSTABLE', 9.2, 48],
  ['CP02-TIC502', 'Temperature Controller 502 — Early Deviation', 'WATCH', 10.5, 2],
  ['CP02-TIC502', 'Temperature Controller 502 — Change', 'CRITICAL', 16.0, 65],
  ['TS01-WI703', 'Weight Indicator 703 — Change', 'UNSTABLE', 16.5, 34],
  ['CP01-PIC403', 'Pressure Controller 403 — Recovered', 'WATCH', 16.6, 30],
  ['TS01-SI710', 'Speed Indicator 710 — Change', 'UNSTABLE', 17.7, 45],
  ['UT01-PI101', 'Pressure Indicator 101 — Change', 'CRITICAL', 35.6, 80],
];

function changeBundle(): ApiBundle {
  const STEP = 15_000;
  const n = 120; // 30 minutes
  const stamps = Array.from({ length: n }, (_, i) => CHANGE_AS_OF - (n - 1 - i) * STEP);

  const marks: Record<string, [number, number][]> = {};
  const mark = (key: string, a: number, b: number) => (marks[key] ??= []).push([a, b]);
  for (const [key, s] of Object.entries(REACHED)) mark(key, CHANGE_START + s * 1000, Infinity);

  const past = PAST.map(([tag, title, worst, minAgo, secs], i) => {
    const start = Math.round(CHANGE_AS_OF - minAgo * 60_000);
    const end = start + secs * 1000;
    if (secs >= 15) {
      // The map confirmed it: the tag changed and its subgroup held.
      mark(tag, start, end + STEP);
      mark(loopOfTag(tag), start + STEP, end + STEP);
    }
    return episode(`chg-${start}-${i}`, tag, title, worst, start, end);
  });

  return {
    ...COMMON,
    field: buildField(CHANGE_AS_OF, stamps, marks, [], {
      origin_tag: 'MX01-TI202',
      origin_loop: loopId('MX01', 'Mixer temperature'),
      changed_loops: [],
      held_loops: [loopId('MX01', 'Mixer temperature'), loopId('MX01', 'Mixer drive'), loopId('CL01', 'Line and gauge')],
    }),
    graph: {
      ts: CHANGE_AS_OF,
      edges: WHY_EDGES,
      live: { top_drivers: ['MX01-TI202', 'MX01-JI203', 'CL01-ZI304'], severity: 0.99, instability_energy: 28.55, how_actions: HOW },
    },
    episodes: {
      episodes: [
        episode('chg-open', 'MX01-TI202', 'Temperature Indicator 202 — Change', 'UNSTABLE', CHANGE_START, null, [
          ['MX01-TI202', 0.76], ['MX01-JI203', 0.236], ['CL01-ZI304', 0.004],
        ]),
        ...past,
      ],
    },
    snapshot: {
      computed_at_ms: CHANGE_AS_OF,
      normal_until_ms: CHANGE_START - 1_000,
      change_started_at_ms: CHANGE_START,
      global_state: {
        current_state: 'UNSTABLE',
        instability_energy: 28.55,
        ovxTrajectory: 'Improving',
        earlyWarning: { status: 'INACTIVE', intensity: 0.04 },
        early_warning: 0.04,
      },
      drivers: [
        { sensor_id: 'MX01-TI202', impact_percent: 76 },
        { sensor_id: 'MX01-JI203', impact_percent: 23.6 },
      ],
      how: Object.entries(HOW).map(([tag, action]) => ({ tag, action, confidence: 0.8 })),
      tti: { value_seconds: 37 },
    },
    decisions: { pending: { id: 'dec-sample', kind: 'adopt' } },
  };
}

export function fixtureBundle(scenario: Scenario = 'change'): ApiBundle {
  return scenario === 'quiet' ? quietBundle() : changeBundle();
}
