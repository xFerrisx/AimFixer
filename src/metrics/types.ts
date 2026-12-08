import type { FlickOutcome } from '../telemetry/types';

export interface FlickTrialMetrics {
  mode: 'flick';
  kind: 'short-flick' | 'wide-flick';
  outcome: FlickOutcome;
  hit: boolean;
  targetDistancePx: number;
  targetRadiusPx: number;
  canvasWidthPx: number;
  reactionMs: number | null;
  timeToClickMs: number | null;
  timeToHitMs: number | null;
  initialErrorPx: number | null;
  /** First-flick error expressed in target radii. */
  initialErrorRatio: number | null;
  /** Peak progress minus target distance. Positive means overshoot. */
  signedOvershootPx: number;
  overshootPx: number;
  undershootPx: number;
  /** Signed peak error in target radii; +1 means one radius beyond centre. */
  signedOvershootRatio: number;
  microCorrections: number;
  pathEfficiency: number | null;
  projectedCounts: number | null;
  pointerLocked: boolean;
  sampleCount: number;
}

export interface TrackingTrialMetrics {
  mode: 'tracking';
  pointerLocked: boolean;
  targetRadiusPx: number;
  durationMs: number;
  sampleCount: number;
  meanErrorPx: number;
  medianErrorPx: number;
  p90ErrorPx: number;
  /** Mean distance from target centre, in target radii. */
  meanErrorRatio: number;
  onTargetPct: number;
  /** Positive means the cursor follows behind the target. */
  lagMs: number | null;
  lagConfidence: number;
}

export type TrialMetrics = FlickTrialMetrics | TrackingTrialMetrics;

export interface FlickKindSummary {
  count: number;
  hitCount: number;
  accuracyPct: number;
  medianReactionMs: number | null;
  medianTimeToHitMs: number | null;
  medianInitialErrorPx: number | null;
  medianInitialErrorRatio: number | null;
  overshootRatePct: number;
  undershootRatePct: number;
  meanSignedOvershootPx: number;
  meanMicroCorrections: number;
  consistencyCv: number | null;
}

export interface TrackingAggregate {
  trialCount: number;
  durationMs: number;
  meanErrorPx: number | null;
  medianErrorPx: number | null;
  p90ErrorPx: number | null;
  meanErrorRatio: number | null;
  onTargetPct: number | null;
  lagMs: number | null;
  lagConfidence: number | null;
}

export interface ScoreComponents {
  accuracy: number;
  precision: number;
  speed: number;
  corrections: number;
  tracking: number;
  consistency: number;
}

export interface StabilityAssessment {
  label: 'stable' | 'variable' | 'high-variance' | 'insufficient-data';
  cv: number | null;
  isHighVariance: boolean;
  validFlickTrials: number;
  note: string;
}

export interface SessionMetrics {
  score: number;
  grade: 'S' | 'A' | 'B' | 'C' | 'D';
  trialCount: number;
  flickTrialCount: number;
  trackingTrialCount: number;
  hitCount: number;
  accuracyPct: number;
  medianReactionMs: number | null;
  medianTimeToHitMs: number | null;
  medianInitialErrorPx: number | null;
  medianInitialErrorRatio: number | null;
  meanSignedOvershootPx: number;
  overshootRatePct: number;
  undershootRatePct: number;
  meanMicroCorrections: number;
  flickConsistencyCv: number | null;
  tracking: TrackingAggregate | null;
  short: FlickKindSummary | null;
  wide: FlickKindSummary | null;
  measuredCm360: number | null;
  stability: StabilityAssessment;
  components: ScoreComponents;
}

export interface MetricComparison {
  key: string;
  label: string;
  before: number;
  after: number;
  delta: number;
  deltaPct: number | null;
  /** Direction in which this metric is considered to improve. */
  betterWhen: 'higher' | 'lower';
  meaningful: boolean;
  unit: 'score' | 'pct' | 'px' | 'ms' | 'count' | 'radii';
  status: 'better' | 'worse' | 'flat';
}

export interface TweakComparison {
  verdict: 'improved' | 'mixed' | 'inconclusive' | 'worse';
  headline: string;
  summary: string;
  scoreDelta: number;
  comparisons: MetricComparison[];
  caveats: string[];
}
