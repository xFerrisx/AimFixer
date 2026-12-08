import type { AdvisorResult } from '../advisor/types';
import type { BaselineSettings } from '../baseline/types';
import type { SessionMetrics, TrialMetrics } from '../metrics/types';

export type SessionKind = 'calibration' | 'practice' | 'tweak-before' | 'tweak-after';

export interface TrialRecord {
  id: string;
  kind: 'short-flick' | 'wide-flick' | 'tracking';
  outcome: 'hit' | 'miss' | 'timeout' | 'completed';
  metrics: TrialMetrics;
}

export interface StoredSession {
  id: string;
  kind: SessionKind;
  createdAt: string;
  completedAt: string;
  durationMs: number;
  planId: string;
  baseline: BaselineSettings;
  /** Simulated sensitivity multiplier used during this run. 1 = unchanged. */
  simulationFactor: number;
  nudgePct: number | null;
  /** Share of trials captured with Pointer Lock active. */
  pointerLockedShare: number;
  metrics: SessionMetrics;
  advisor: AdvisorResult | null;
  trials: TrialRecord[];
}

export interface SessionStoreShape {
  version: 1;
  sessions: StoredSession[];
}
