import type { GamePreset } from '../baseline/types';
import type {
  FlickKindSummary,
  FlickTrialMetrics,
  ScoreComponents,
  SessionMetrics,
  StabilityAssessment,
  TrackingAggregate,
  TrackingTrialMetrics,
  TrialMetrics,
} from './types';
import { clamp, coefficientOfVariation, mean, median, round } from './utils';

export interface SessionAnalysisOptions {
  preset: GamePreset;
  dpi: number;
}

const SCORE_WEIGHTS = {
  accuracy: 0.27,
  precision: 0.22,
  speed: 0.15,
  corrections: 0.12,
  tracking: 0.14,
  consistency: 0.1,
} as const;

export function analyzeSession(
  trialMetrics: readonly TrialMetrics[],
  options: SessionAnalysisOptions,
): SessionMetrics {
  const flicks = trialMetrics.filter(isFlickMetrics);
  const trackingTrials = trialMetrics.filter(isTrackingMetrics);
  // Only trials with an actual click contain a committed flick. A timeout is
  // still a missed trial for accuracy, but its "error" is just the distance
  // from a stationary cursor and must not masquerade as an undershoot.
  const committedFlicks = flicks.filter((trial) => trial.timeToClickMs !== null);
  const hits = flicks.filter((trial) => trial.hit);
  const accuracyPct = flicks.length > 0 ? (hits.length / flicks.length) * 100 : 0;
  const errorRatios = committedFlicks
    .map((trial) => trial.initialErrorRatio)
    .filter((value): value is number => value !== null && Number.isFinite(value));
  const consistencyCv = coefficientOfVariation(errorRatios);
  const overshootRate = rateOf(
    committedFlicks,
    (trial) => trial.signedOvershootPx > Math.max(8, trial.targetRadiusPx * 0.5),
  );
  const undershootRate = rateOf(
    committedFlicks,
    (trial) => trial.signedOvershootPx < -Math.max(8, trial.targetRadiusPx * 0.5),
  );
  const meanCorrections = mean(committedFlicks.map((trial) => trial.microCorrections)) ?? 0;
  const stability = assessStability(
    committedFlicks,
    consistencyCv,
    overshootRate,
    undershootRate,
    meanCorrections,
  );
  const tracking = aggregateTracking(trackingTrials);
  const medianReactionMs = median(
    committedFlicks
      .map((trial) => trial.reactionMs)
      .filter((value): value is number => value !== null),
  );
  const medianTimeToHitMs = median(
    committedFlicks
      .map((trial) => trial.timeToHitMs)
      .filter((value): value is number => value !== null),
  );
  const medianInitialErrorPx = median(
    committedFlicks
      .map((trial) => trial.initialErrorPx)
      .filter((value): value is number => value !== null),
  );
  const medianInitialErrorRatio = median(errorRatios);
  const meanSignedOvershootPx =
    mean(committedFlicks.map((trial) => trial.signedOvershootPx)) ?? 0;

  const components: ScoreComponents = {
    accuracy: round(accuracyPct, 1),
    precision:
      medianInitialErrorRatio === null
        ? 0
        : round(clamp(100 - medianInitialErrorRatio * 48, 0, 100), 1),
    speed:
      medianReactionMs === null
        ? 0
        : round(clamp(115 - medianReactionMs * 0.13, 0, 100), 1),
    corrections:
      committedFlicks.length === 0
        ? 0
        : round(clamp(100 - meanCorrections * 16, 0, 100), 1),
    tracking:
      tracking?.onTargetPct === null || tracking === null
        ? 0
        : round(clamp(tracking.onTargetPct, 0, 100), 1),
    consistency:
      consistencyCv === null
        ? 0
        : round(clamp(100 - consistencyCv * 65, 0, 100), 1),
  };

  const weighted = scoreComponents(components, tracking !== null && consistencyCv !== null);
  const score = round(weighted, 0);

  return {
    score,
    grade: gradeForScore(score),
    trialCount: trialMetrics.length,
    flickTrialCount: flicks.length,
    trackingTrialCount: trackingTrials.length,
    hitCount: hits.length,
    accuracyPct: round(accuracyPct, 1),
    medianReactionMs: medianReactionMs === null ? null : round(medianReactionMs, 0),
    medianTimeToHitMs: medianTimeToHitMs === null ? null : round(medianTimeToHitMs, 0),
    medianInitialErrorPx:
      medianInitialErrorPx === null ? null : round(medianInitialErrorPx, 1),
    medianInitialErrorRatio:
      medianInitialErrorRatio === null ? null : round(medianInitialErrorRatio, 2),
    meanSignedOvershootPx: round(meanSignedOvershootPx, 1),
    overshootRatePct: round(overshootRate, 0),
    undershootRatePct: round(undershootRate, 0),
    meanMicroCorrections: round(meanCorrections, 1),
    flickConsistencyCv: consistencyCv === null ? null : round(consistencyCv, 2),
    tracking,
    short: summarizeFlicks(flicks.filter((trial) => trial.kind === 'short-flick')),
    wide: summarizeFlicks(flicks.filter((trial) => trial.kind === 'wide-flick')),
    measuredCm360: estimateMeasuredCm360(flicks, options),
    stability,
    components,
  };
}

export function summarizeFlicks(flicks: readonly FlickTrialMetrics[]): FlickKindSummary | null {
  if (flicks.length === 0) return null;
  const committed = flicks.filter((flick) => flick.timeToClickMs !== null);
  const hits = flicks.filter((flick) => flick.hit);
  const errorRatios = committed
    .map((flick) => flick.initialErrorRatio)
    .filter((value): value is number => value !== null);

  return {
    count: flicks.length,
    hitCount: hits.length,
    accuracyPct: round((hits.length / flicks.length) * 100, 1),
    medianReactionMs: roundedMedian(
      committed.map((flick) => flick.reactionMs).filter((value): value is number => value !== null),
      0,
    ),
    medianTimeToHitMs: roundedMedian(
      committed.map((flick) => flick.timeToHitMs).filter((value): value is number => value !== null),
      0,
    ),
    medianInitialErrorPx: roundedMedian(
      committed.map((flick) => flick.initialErrorPx).filter((value): value is number => value !== null),
      1,
    ),
    medianInitialErrorRatio: roundedMedian(errorRatios, 2),
    overshootRatePct: round(
      rateOf(committed, (flick) => flick.signedOvershootPx > Math.max(8, flick.targetRadiusPx * 0.5)),
      0,
    ),
    undershootRatePct: round(
      rateOf(committed, (flick) => flick.signedOvershootPx < -Math.max(8, flick.targetRadiusPx * 0.5)),
      0,
    ),
    meanSignedOvershootPx: round(mean(committed.map((flick) => flick.signedOvershootPx)) ?? 0, 1),
    meanMicroCorrections: round(mean(committed.map((flick) => flick.microCorrections)) ?? 0, 1),
    consistencyCv: nullableRound(coefficientOfVariation(errorRatios), 2),
  };
}

function aggregateTracking(trials: readonly TrackingTrialMetrics[]): TrackingAggregate | null {
  if (trials.length === 0) return null;
  const totalDuration = trials.reduce((sum, trial) => sum + trial.durationMs, 0);
  const weight = (trial: TrackingTrialMetrics): number =>
    totalDuration > 0 ? trial.durationMs / totalDuration : 1 / trials.length;
  const lagTrials = trials.filter((trial) => trial.lagMs !== null);

  return {
    trialCount: trials.length,
    durationMs: round(totalDuration, 0),
    meanErrorPx: round(
      trials.reduce((sum, trial) => sum + trial.meanErrorPx * weight(trial), 0),
      1,
    ),
    medianErrorPx: nullableRound(median(trials.map((trial) => trial.medianErrorPx)), 1),
    p90ErrorPx: round(trials.reduce((sum, trial) => sum + trial.p90ErrorPx * weight(trial), 0), 1),
    meanErrorRatio: round(
      trials.reduce((sum, trial) => sum + trial.meanErrorRatio * weight(trial), 0),
      2,
    ),
    onTargetPct: round(
      trials.reduce((sum, trial) => sum + trial.onTargetPct * weight(trial), 0),
      1,
    ),
    lagMs: nullableRound(median(lagTrials.map((trial) => trial.lagMs as number)), 0),
    lagConfidence: nullableRound(
      median(lagTrials.map((trial) => trial.lagConfidence)),
      2,
    ),
  };
}

function assessStability(
  flicks: readonly FlickTrialMetrics[],
  cv: number | null,
  overshootRatePct: number,
  undershootRatePct: number,
  meanCorrections: number,
): StabilityAssessment {
  const validFlickTrials = flicks.filter((flick) => flick.initialErrorRatio !== null).length;
  const mixedBias = overshootRatePct >= 25 && undershootRatePct >= 25 && meanCorrections >= 2;
  const isHighVariance = (cv !== null && cv > 0.55) || mixedBias;

  if (validFlickTrials < 5 || cv === null) {
    return {
      label: 'insufficient-data',
      cv: cv === null ? null : round(cv, 2),
      isHighVariance: true,
      validFlickTrials,
      note: 'Not enough clean flick samples to judge run-to-run consistency yet. Keep your settings and collect another run before changing sensitivity.',
    };
  }

  if (isHighVariance) {
    return {
      label: 'high-variance',
      cv: round(cv, 2),
      isHighVariance: true,
      validFlickTrials,
      note: 'Your flick results spread widely from target to target. That makes a sensitivity nudge mostly guesswork; keeping sens and practicing repeatability is the safer move.',
    };
  }

  if (cv > 0.4) {
    return {
      label: 'variable',
      cv: round(cv, 2),
      isHighVariance: false,
      validFlickTrials,
      note: 'There is some run-to-run spread. Treat any small nudge as a test, not a correction.',
    };
  }

  return {
    label: 'stable',
    cv: round(cv, 2),
    isHighVariance: false,
    validFlickTrials,
    note: 'Your first-flick results were reasonably repeatable for a short sample.',
  };
}

/**
 * Approximate cm/360 from wide-flick hand travel. Browser pointer deltas are not
 * guaranteed raw DPI counts, so this is a broad comfort estimate and is labelled
 * accordingly throughout the UI.
 */
export function estimateMeasuredCm360(
  flicks: readonly FlickTrialMetrics[],
  options: SessionAnalysisOptions,
): number | null {
  const wide = flicks.filter(
    (flick) =>
      flick.kind === 'wide-flick' &&
      flick.pointerLocked &&
      flick.projectedCounts !== null &&
      flick.projectedCounts > 10 &&
      flick.canvasWidthPx > 0,
  );
  const pool = wide.length >= 4 ? wide : flicks.filter((flick) => flick.projectedCounts !== null);
  if (pool.length < 3) return null;

  const estimates = pool
    .map((flick) => {
      const angleDeg =
        (flick.targetDistancePx / Math.max(1, flick.canvasWidthPx)) * options.preset.fovDeg;
      if (angleDeg < 1) return null;
      const counts = flick.projectedCounts as number;
      const estimate = (360 * 2.54 * counts) / (angleDeg * Math.max(1, options.dpi));
      return Number.isFinite(estimate) && estimate >= 5 && estimate <= 200 ? estimate : null;
    })
    .filter((value): value is number => value !== null);

  if (estimates.length < 3) return null;
  return round(median(estimates) ?? 0, 1);
}

function scoreComponents(components: ScoreComponents, includeConditionalWeights: boolean): number {
  const entries: Array<[number, number]> = [
    [components.accuracy, SCORE_WEIGHTS.accuracy],
    [components.precision, SCORE_WEIGHTS.precision],
    [components.speed, SCORE_WEIGHTS.speed],
    [components.corrections, SCORE_WEIGHTS.corrections],
    [components.consistency, SCORE_WEIGHTS.consistency],
  ];
  if (includeConditionalWeights) {
    entries.push([components.tracking, SCORE_WEIGHTS.tracking]);
  }
  const totalWeight = entries.reduce((sum, [, weight]) => sum + weight, 0);
  return entries.reduce((sum, [value, weight]) => sum + value * (weight / totalWeight), 0);
}

export function gradeForScore(score: number): SessionMetrics['grade'] {
  if (score >= 88) return 'S';
  if (score >= 78) return 'A';
  if (score >= 68) return 'B';
  if (score >= 55) return 'C';
  return 'D';
}

function rateOf<T>(values: readonly T[], predicate: (value: T) => boolean): number {
  if (values.length === 0) return 0;
  return (values.filter(predicate).length / values.length) * 100;
}

function roundedMedian(values: readonly number[], digits: number): number | null {
  const value = median(values);
  return value === null ? null : round(value, digits);
}

function nullableRound(value: number | null, digits: number): number | null {
  return value === null ? null : round(value, digits);
}

export function isFlickMetrics(metrics: TrialMetrics): metrics is FlickTrialMetrics {
  return metrics.mode === 'flick';
}

export function isTrackingMetrics(metrics: TrialMetrics): metrics is TrackingTrialMetrics {
  return metrics.mode === 'tracking';
}
