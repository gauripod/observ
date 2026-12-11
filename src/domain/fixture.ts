import type { ApiBundle, ApiEpisode, ApiField, EngineState, MapWord } from './types';

/*
 * A sample in the exact shapes of the live endpoints, used when no backend is
 * configured. Structure (7 units, 15 loops, 29 tags) matches the plant; values
 * describe one illustrative change that starts at MX01-TI202.
 */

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

const loopId = (unit: string, loop: string) => `${unit}-${loop.toLowerCase().replace(/\s+/g, '-')}`;

/** Fixed "now" so the sample is stable: 12:10:32 UTC. */
export const FIXTURE_NOW = Date.UTC(2026, 11, 10, 12, 10, 32);
const STEP_MS = 15_000;
const STEPS = 120; // 30 minutes of history
const CHANGE_START = FIXTURE_NOW - 379_000; // 6 min 19 s before now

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

function buildField(): ApiField {
  const stamps = Array.from({ length: STEPS }, (_, i) => FIXTURE_NOW - (STEPS - 1 - i) * STEP_MS);
  const series = (key: string, value: number) =>
    stamps.map((t) => (key in REACHED && t >= CHANGE_START + REACHED[key] * 1000 ? value : 0));
  const word = (key: string): MapWord => (key in REACHED ? 'changed' : 'operating_normally');
  const held = (key: string) => key in REACHED;

  const units = [...new Map(LOOPS.map(([u, n]) => [u, n])).entries()];

  return {
    as_of_ms: FIXTURE_NOW,
    entity: 'demo-system',
    plant: { state: 'operating_normally', held: true },
    units: units.map(([id, name]) => ({ id, name: `${id} · ${name}`, state: 'operating_normally', held: held(id) })),
    loops: LOOPS.map(([unit, unitName, loop, tags]) => {
      const id = loopId(unit, loop);
      return {
        id,
        name: `${unit}: ${unitName} · ${loop}`,
        unit,
        unit_name: `${unit} · ${unitName}`,
        state: 'operating_normally' as MapWord,
        held: held(id),
        tags: tags.map((t) => ({ id: t, state: word(t) })),
      };
    }),
    where: {
      origin_tag: 'MX01-TI202',
      origin_loop: loopId('MX01', 'Mixer temperature'),
      changed_loops: [],
      held_loops: LOOPS.map(([u, , l]) => loopId(u, l)).filter((id) => id in REACHED),
    },
    history: {
      stamps,
      state_words: ['operating_normally', 'changing', 'changed'],
      plant: stamps.map(() => 0),
      plant_held: series('plant', 1),
      units: Object.fromEntries(units.map(([u]) => [u, stamps.map(() => 0)])),
      units_held: Object.fromEntries(units.map(([u]) => [u, series(u, 1)])),
      loops: Object.fromEntries(LOOPS.map(([u, , l]) => [loopId(u, l), stamps.map(() => 0)])),
      loops_held: Object.fromEntries(LOOPS.map(([u, , l]) => [loopId(u, l), series(loopId(u, l), 1)])),
      tags: Object.fromEntries(LOOPS.flatMap(([, , , tags]) => tags).map((t) => [t, series(t, 2)])),
    },
  };
}

/** [tag, title, worst, minutes before now, open?] — mirrors the live episode list. */
const PAST: [string, string, EngineState, number, boolean?][] = [
  ['MX01-TI202', 'Temperature Indicator 202 — Change', 'UNSTABLE', 6.3, true],
  ['TS01-SI710', 'Speed Indicator 710 — Early Deviation', 'WATCH', 6.8],
  ['TS01-SI710', 'Speed Indicator 710 — Recovered', 'WATCH', 7.6],
  ['CL01-TIC301', 'Temperature Controller 301 — Change', 'UNSTABLE', 7.7],
  ['TS01-SI710', 'Speed Indicator 710 — Early Deviation', 'WATCH', 8.1],
  ['CP01-PI404', 'Pressure Indicator 404 — Change', 'UNSTABLE', 8.9],
  ['MX01-TIC201', 'Temperature Controller 201 — Change', 'UNSTABLE', 9.2],
  ['CP02-TIC502', 'Temperature Controller 502 — Early Deviation', 'WATCH', 10.5],
  ['CP02-TIC502', 'Temperature Controller 502 — Change', 'CRITICAL', 16.0],
  ['TS01-WI703', 'Weight Indicator 703 — Change', 'UNSTABLE', 16.1],
  ['TS01-WI703', 'Weight Indicator 703 — Change', 'UNSTABLE', 16.5],
  ['CP01-PIC403', 'Pressure Controller 403 — Recovered', 'WATCH', 16.6],
  ['TS01-SI710', 'Speed Indicator 710 — Early Deviation', 'WATCH', 17.1],
  ['TS01-SI710', 'Speed Indicator 710 — Change', 'UNSTABLE', 17.7],
  ['UT01-PI101', 'Pressure Indicator 101 — Change', 'CRITICAL', 35.6],
];

function buildEpisodes(): ApiEpisode[] {
  return PAST.map(([tag, title, worst, minAgo, open], i) => {
    const start = Math.round(FIXTURE_NOW - minAgo * 60_000);
    return {
      episodeId: `chg-${start}-${i}`,
      status: open ? 'OPEN' : 'CLOSED',
      openNow: Boolean(open),
      startTs: start,
      endTs: open ? null : start + 20_000 + i * 4_000,
      changeStartTs: open ? CHANGE_START : start,
      worstState: worst,
      rootCause: tag,
      rootCauseImpacts: open
        ? [
            { tag: 'MX01-TI202', impact: 0.76, role: 'PRIMARY' },
            { tag: 'MX01-JI203', impact: 0.236, role: 'CONTRIBUTOR' },
            { tag: 'CL01-ZI304', impact: 0.004, role: 'CONTRIBUTOR' },
          ]
        : [{ tag, impact: 1, role: 'PRIMARY' }],
      outcome: open
        ? { kind: 'ongoing', label: 'Ongoing', ongoing: true }
        : { kind: 'recovered', label: 'Recovered', ongoing: false },
      title,
    };
  });
}

export function fixtureBundle(): ApiBundle {
  return {
    bootstrap: { ready: true, tags: 29, groups: 15, entity_id: 'demo-system' },
    status: {
      status: 'operational',
      calibration: 'FROZEN',
      entity_id: 'demo-system',
      entity_name: 'Plant',
      level: 'Air-spring plant · illustrative stand-in',
    },
    feeder: { connected: true, paused: false, streaming: true, last_ingest_age_s: 0.4, plant: 'CONNECTED' },
    calibration: { report: { is_trusted: true, status: 'FROZEN' }, phase: 'frozen', progress: 1 },
    field: buildField(),
    graph: {
      ts: FIXTURE_NOW,
      edges: [
        { source: 'MX01-TI202', target: 'MX01-JI203', abs_weight: 900, band: 'STRONG', kind: 'WHY' },
        { source: 'MX01-TI202', target: 'CL01-ZI304', abs_weight: 500, band: 'MODERATE', kind: 'WHY' },
        { source: 'MX01-JI203', target: 'CL01-ZI304', abs_weight: 350, band: 'WEAK', kind: 'WHY' },
        { source: 'MX01-TI202', target: 'MX01-TIC201', abs_weight: 400, band: 'MODERATE', kind: 'WHY' },
        { source: 'TS01-SI710', target: 'TS01-WI711', abs_weight: 300, band: 'WEAK', kind: 'WHY' },
        { source: 'MX01-TI202', target: 'MX01-JI203', abs_weight: 600, band: 'STRONG', kind: 'HOW' },
      ],
      live: { top_drivers: ['MX01-TI202', 'MX01-JI203', 'CL01-ZI304'], severity: 0.99, instability_energy: 28.55 },
    },
    episodes: { episodes: buildEpisodes() },
    snapshot: {
      computed_at_ms: FIXTURE_NOW,
      normal_until_ms: CHANGE_START - 1_000,
      change_started_at_ms: CHANGE_START,
      global_state: {
        current_state: 'UNSTABLE',
        instability_energy: 28.55,
        ovxTrajectory: 'Improving',
        earlyWarning: { status: 'INACTIVE', intensity: 0.04 },
        next_state_eta_ms: FIXTURE_NOW + 37_000,
      },
    },
  };
}
