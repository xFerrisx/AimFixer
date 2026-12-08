import type { BaselineSettings, BandPosition, GamePreset } from '../baseline/types';
import type { FlickTrialMetrics, SessionMetrics } from '../metrics/types';

export type AdvisorDirection = 'increase' | 'decrease' | 'hold';
export type AdvisorConfidence = 'low' | 'medium' | 'high';

export interface AdvisorInput {
  baseline: BaselineSettings;
  preset: GamePreset;
  metrics: SessionMetrics;
  flicks: readonly FlickTrialMetrics[];
}

export interface SensitivityComfortBand {
  minCm360: number;
  maxCm360: number;
  currentCm360: number;
  measuredCm360: number | null;
  basis: 'calibration' | 'preset';
  position: BandPosition;
  note: string;
}

export interface AdvisorEvidence {
  sampleSize: number;
  overshootRatePct: number;
  undershootRatePct: number;
  meanSignedOvershootRatio: number;
  meanMicroCorrections: number;
  consistencyCv: number | null;
  medianInitialErrorRatio: number | null;
}

export interface AdvisorResult {
  direction: AdvisorDirection;
  /** Signed percentage change to the current in-game sensitivity. 0 on hold. */
  nudgePct: number;
  confidence: AdvisorConfidence;
  headline: string;
  summary: string;
  reasons: string[];
  caveats: string[];
  targetSensitivity: number;
  targetCm360: number;
  comfortBand: SensitivityComfortBand;
  evidence: AdvisorEvidence;
  /** True when the run is too noisy / small to justify a change. */
  heldForVariance: boolean;
}
