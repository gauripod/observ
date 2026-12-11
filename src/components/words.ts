import type { EngineState, NodeState } from '../domain/types';

export const STATE_WORD: Record<NodeState, string> = {
  normal: 'operating normally',
  changing: 'changing',
  changed: 'changed',
  held: 'held',
};

/** Engine state in plain words, with the map colour it maps to. */
export const ENGINE_WORD: Record<EngineState, { word: string; cls: string }> = {
  STABLE: { word: 'Normal', cls: 'st-normal' },
  WATCH: { word: 'Watching', cls: 'st-changing' },
  UNSTABLE: { word: 'Changed', cls: 'st-changed' },
  CRITICAL: { word: 'Critical', cls: 'st-changed' },
};

export const stateClass = (s: NodeState) => `st-${s}`;
