/* ------------------------------------------------------------------ *
 * API shapes — the subset of each backend response the page reads.
 * Field names match the live endpoints exactly.
 * ------------------------------------------------------------------ */

/** Per-level map vocabulary. History arrays encode these as 0 / 1 / 2. */
export type MapWord = 'operating_normally' | 'changing' | 'changed';

/** Entity-level engine vocabulary. */
export type EngineState = 'STABLE' | 'WATCH' | 'UNSTABLE' | 'CRITICAL';

export interface ApiBootstrap {
  ready: boolean;
  tags: number;
  groups: number;
  entity_id: string;
}

export interface ApiStatus {
  status: string;
  calibration: string;
  entity_id: string;
  entity_name: string;
  level: string;
}

export interface ApiFeeder {
  connected: boolean;
  paused: boolean;
  streaming: boolean;
  last_ingest_age_s: number;
  plant: string;
}

export interface ApiCalibration {
  report: { is_trusted: boolean; status: string };
  phase: string;
  progress: number;
}

/** GET /api/map/field — the backbone of the map. */
export interface ApiField {
  as_of_ms: number;
  entity: string;
  plant: { state: MapWord; held: boolean };
  units: { id: string; name: string; state: MapWord; held: boolean }[];
  loops: {
    id: string;
    name: string;
    unit: string;
    unit_name: string;
    state: MapWord;
    held: boolean;
    tags: { id: string; state: MapWord }[];
  }[];
  where: {
    origin_tag: string | null;
    origin_loop: string | null;
    changed_loops: string[];
    held_loops: string[];
  };
  history: {
    stamps: number[];
    state_words: MapWord[];
    plant: number[];
    plant_held: number[];
    units: Record<string, number[]>;
    units_held: Record<string, number[]>;
    loops: Record<string, number[]>;
    loops_held: Record<string, number[]>;
    tags: Record<string, number[]>;
    /** Engine state per step, 0 = STABLE. Reacts faster than the map. */
    engine?: number[];
  };
}

/** GET /api/v1_1/graph/live/{entity} */
export interface ApiLiveGraph {
  ts: number;
  edges: {
    source: string;
    target: string;
    abs_weight: number;
    band: 'STRONG' | 'MODERATE' | 'WEAK';
    kind: 'WHY' | 'HOW';
  }[];
  live: {
    top_drivers: string[];
    severity: number;
    instability_energy: number;
    how_actions?: Record<string, string>;
  };
}

export interface ApiEpisode {
  episodeId: string;
  status: 'OPEN' | 'CLOSED' | 'ACTIVE';
  openNow: boolean;
  startTs: number;
  endTs: number | null;
  changeStartTs: number | null;
  durationSeconds?: number;
  worstState: EngineState;
  rootCause: string;
  rootCauseImpacts: { tag: string; impact: number; role: 'PRIMARY' | 'CONTRIBUTOR' }[];
  outcome: { kind: string; label: string; ongoing: boolean };
  title: string;
}

/** GET /api/episodes?…&merged=1 */
export interface ApiEpisodeList {
  episodes: ApiEpisode[];
}

/** GET /api/dashboard/snapshot */
export interface ApiSnapshot {
  computed_at_ms: number;
  normal_until_ms: number | null;
  change_started_at_ms: number | null;
  global_state: {
    current_state: EngineState;
    instability_energy: number;
    ovxTrajectory: string;
    earlyWarning: { status: string; intensity: number };
    /** Early-warning score; the live page calls it active above 0.5. */
    early_warning?: number;
  };
  /** Always-on ranking of what moves the engine, in percent. */
  drivers?: { sensor_id: string; impact_percent: number }[];
  /** Suggested lever per tag. */
  how?: { tag: string; action: string; confidence: number }[];
  /** Time to the next state change; 7199.5 s is the forecast ceiling. */
  tti?: { value_seconds: number | null };
}

/** GET /api/v1_1/decisions */
export interface ApiDecisions {
  pending: { id?: string; kind?: string } | null;
}

/** Everything the page fetches, in one bundle. */
export interface ApiBundle {
  bootstrap: ApiBootstrap;
  status: ApiStatus;
  feeder: ApiFeeder;
  calibration: ApiCalibration;
  field: ApiField;
  graph: ApiLiveGraph;
  episodes: ApiEpisodeList;
  snapshot: ApiSnapshot;
  decisions: ApiDecisions;
}

/* ------------------------------------------------------------------ *
 * View model — what the components render. Built by adapter.ts.
 * ------------------------------------------------------------------ */

/** Colour state on the map. "held" = a parent holding because of its children. */
export type NodeState = 'normal' | 'changing' | 'changed' | 'held';

export type Level = 0 | 1 | 2 | 3; // plant, unit (group), loop (subgroup), tag
export const LEVEL_NAMES = ['Plant', 'Group', 'Subgroup', 'Tag'] as const;

export interface PlantNode {
  id: string; // "plant" | "u:MX01" | "l:<uuid>" | "t:MX01-TI202"
  level: Level;
  label: string; // "Rubber mixing", "Mixer temperature", "MX01-TI202"
  code?: string; // unit code on groups, e.g. "MX01"
  parent: string | null;
  children: string[];
  state: NodeState;
  /** Share of the change (0–100), tags only. */
  share?: number;
}

/** A tag pushing another tag (the sideways part of the spread). */
export interface Push {
  from: string;
  to: string;
  strength: number; // 0–1
  band: 'STRONG' | 'MODERATE' | 'WEAK';
}

/** One step in the order the change reached the structure. */
export interface SpreadStep {
  id: string;
  at: number; // epoch ms
  why: string;
  state: NodeState;
}

export interface Episode {
  id: string;
  tag: string; // root-cause tag id, e.g. "MX01-TI202"
  title: string;
  state: NodeState; // worst state, mapped to map colours
  startTs: number;
  endTs: number | null;
  open: boolean;
  outcome: string;
  durationS: number | null;
  /**
   * False when only the engine flagged it: it recovered before the map
   * confirmed a change at any level (a "brief flicker").
   */
  confirmed: boolean;
}

export type StageStatus = 'done' | 'now' | 'todo';
export interface Stage {
  label: string;
  status: StageStatus;
}

/** Quiet = no part of the map is off normal. Change = at least one is. */
export type Mode = 'quiet' | 'change';

export interface Driver {
  tag: string;
  share: number; // percent
  /** The engine's suggested lever, e.g. "Decrease". */
  action: string | null;
}

export interface ExecutionSpaceModel {
  asOf: number;
  entity: string;
  plantLabel: string;
  mode: Mode;
  live: { connected: boolean; streaming: boolean; ingestAgeS: number; calibrationTrusted: boolean };
  engine: {
    state: EngineState;
    trajectory: string;
    earlyWarning: { active: boolean; score: number };
    severity: number; // 0–1
    energy: number;
  };
  decisionPending: boolean;
  stages: Stage[];
  nodes: Record<string, PlantNode>;
  /** Node ids per level, in display order. */
  levels: [string[], string[], string[], string[]];
  pushes: Push[];
  origin: string | null; // node id of the starting tag
  /**
   * During a change: the open episode's attribution.
   * When quiet: the engine's always-on ranking, which is not a change.
   */
  drivers: Driver[];
  spread: SpreadStep[];
  /** Real change episodes, newest first, including the open one. */
  episodes: Episode[];
  /** Engine-only flags that recovered before the map confirmed anything. */
  flickers: Episode[];
  timing: {
    changeBegan: number | null;
    lastNormal: number | null;
    /** When the engine forecasts the next change of state; null = none within its horizon. */
    nextStateAt: number | null;
    /** End of the most recent episode or flicker. */
    lastEpisodeEnd: number | null;
  };
  counts: { tags: number; units: number; loops: number; changedTags: number; heldUnits: number };
}
