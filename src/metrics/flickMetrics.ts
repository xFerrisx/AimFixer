import type { FlickTrialTelemetry, TelemetrySample } from '../telemetry/types';
import type { FlickTrialMetrics } from './types';
import { clamp, distance, ratio, round } from './utils';

const REACTION_PROGRESS_PX = 2.5;
const MIN_REVERSAL_MOVE_PX = 2;
const NEAR_TARGET_MIN_PX = 56;

/**
 * Analyze one flick without any knowledge of the rendering loop.
 *
 * First-flick error is measured at peak forward progress along the spawn→target
 * axis. That point is a practical proxy for where the initial ballistic motion
 * ended; it intentionally includes overshoot instead of hiding it by using the
 * final click position.
 */
export function analyzeFlickTrial(trial: FlickTrialTelemetry): FlickTrialMetrics {
  const targetDistance = Math.max(
    0.001,
    distance(trial.start.x, trial.start.y, trial.target.x, trial.target.y),
  );
  const ux = (trial.target.x - trial.start.x) / targetDistance;
  const uy = (trial.target.y - trial.start.y) / targetDistance;

  const samples = prepareSamples(trial);
  const reactionMs = findReactionMs(samples, trial);
  const peak = findPeakProgress(samples, trial, ux, uy);
  const signedOvershootPx = peak.progress - targetDistance;
  const initialErrorPx = Math.hypot(
    targetDistance - peak.progress,
    peak.crossTrackPx,
  );
  const microCorrections = countMicroCorrections(samples, trial);
  const pathEfficiency = calculatePathEfficiency(samples, trial, reactionMs, targetDistance);
  const projectedCounts = calculateProjectedCounts(samples, trial, ux, uy);
  const timeToHitMs = findTimeToHitMs(samples, trial);

  return {
    mode: 'flick',
    kind: trial.kind,
    outcome: trial.outcome,
    hit: trial.hit,
    targetDistancePx: round(targetDistance, 1),
    targetRadiusPx: round(trial.targetRadiusPx, 1),
    canvasWidthPx: round(trial.canvasWidthPx, 1),
    reactionMs: reactionMs === null ? null : round(reactionMs, 0),
    timeToClickMs:
      trial.click === null ? null : round(Math.max(0, trial.click.t - trial.spawnTime), 0),
    timeToHitMs: timeToHitMs === null ? null : round(timeToHitMs, 0),
    initialErrorPx: round(initialErrorPx, 1),
    initialErrorRatio: ratio(initialErrorPx, trial.targetRadiusPx),
    signedOvershootPx: round(signedOvershootPx, 1),
    overshootPx: round(Math.max(0, signedOvershootPx), 1),
    undershootPx: round(Math.max(0, -signedOvershootPx), 1),
    signedOvershootRatio: ratio(signedOvershootPx, trial.targetRadiusPx) ?? 0,
    microCorrections,
    pathEfficiency:
      pathEfficiency === null ? null : round(clamp(pathEfficiency, 0, 1), 3),
    projectedCounts:
      projectedCounts === null ? null : round(projectedCounts, 1),
    pointerLocked: trial.pointerLocked,
    sampleCount: samples.length,
  };
}

function prepareSamples(trial: FlickTrialTelemetry): TelemetrySample[] {
  const samples = trial.samples
    .filter((sample) => Number.isFinite(sample.t) && sample.t >= trial.spawnTime - 1)
    .map((sample) => ({ ...sample }))
    .sort((a, b) => a.t - b.t);

  if (samples.length === 0) {
    samples.push(makeSyntheticSample(trial, trial.spawnTime, trial.start.x, trial.start.y));
  }

  const click = trial.click;
  if (click && (samples.length === 0 || click.t > (samples.at(-1)?.t ?? -Infinity) + 1)) {
    samples.push(makeSyntheticSample(trial, click.t, click.x, click.y));
  }

  return samples;
}

function makeSyntheticSample(
  trial: FlickTrialTelemetry,
  t: number,
  x: number,
  y: number,
): TelemetrySample {
  return {
    t,
    x,
    y,
    targetX: trial.target.x,
    targetY: trial.target.y,
    targetRadius: trial.targetRadiusPx,
    rawDx: 0,
    rawDy: 0,
    locked: trial.pointerLocked,
    source: 'spawn',
  };
}

function findReactionMs(
  samples: readonly TelemetrySample[],
  trial: FlickTrialTelemetry,
): number | null {
  const targetDistance = Math.max(
    0.001,
    distance(trial.start.x, trial.start.y, trial.target.x, trial.target.y),
  );
  const ux = (trial.target.x - trial.start.x) / targetDistance;
  const uy = (trial.target.y - trial.start.y) / targetDistance;

  for (const sample of samples) {
    const progress =
      (sample.x - trial.start.x) * ux + (sample.y - trial.start.y) * uy;
    if (progress >= REACTION_PROGRESS_PX) {
      return Math.max(0, sample.t - trial.spawnTime);
    }
  }
  return null;
}

function findPeakProgress(
  samples: readonly TelemetrySample[],
  trial: FlickTrialTelemetry,
  ux: number,
  uy: number,
): { progress: number; crossTrackPx: number } {
  let best = {
    progress: 0,
    crossTrackPx: 0,
  };

  for (const sample of samples) {
    const dx = sample.x - trial.start.x;
    const dy = sample.y - trial.start.y;
    const progress = dx * ux + dy * uy;
    const crossTrackPx = dx * -uy + dy * ux;
    if (progress > best.progress) {
      best = { progress, crossTrackPx };
    }
  }

  return best;
}

function findTimeToHitMs(
  samples: readonly TelemetrySample[],
  trial: FlickTrialTelemetry,
): number | null {
  if (!trial.hit) return null;

  for (const sample of samples) {
    if (
      distance(sample.x, sample.y, trial.target.x, trial.target.y) <=
      trial.targetRadiusPx + 0.01
    ) {
      return Math.max(0, sample.t - trial.spawnTime);
    }
  }

  // A synthetic click sample can occasionally be the only in-target sample.
  return trial.click === null ? null : Math.max(0, trial.click.t - trial.spawnTime);
}

function calculatePathEfficiency(
  samples: readonly TelemetrySample[],
  trial: FlickTrialTelemetry,
  reactionMs: number | null,
  targetDistance: number,
): number | null {
  if (samples.length < 2) return null;
  const startTime = trial.spawnTime + (reactionMs ?? 0);
  let path = 0;
  let previous: TelemetrySample | null = null;

  for (const sample of samples) {
    if (sample.t < startTime) continue;
    if (previous) {
      const step = distance(previous.x, previous.y, sample.x, sample.y);
      // Ignore absurd jumps from a pointer release / window focus change.
      if (step < 500) path += step;
    }
    previous = sample;
  }

  if (path < 1) return null;
  return targetDistance / path;
}

function countMicroCorrections(
  samples: readonly TelemetrySample[],
  trial: FlickTrialTelemetry,
): number {
  const nearThreshold = Math.max(NEAR_TARGET_MIN_PX, trial.targetRadiusPx * 4);
  const firstNearIndex = samples.findIndex(
    (sample) =>
      distance(sample.x, sample.y, trial.target.x, trial.target.y) <= nearThreshold,
  );
  if (firstNearIndex < 0) return 0;

  // Keep the inbound segment immediately before entering the zone; otherwise a
  // classic overshoot-and-pull-back would have its reversal point trimmed off.
  const points: TelemetrySample[] = [];
  for (const sample of samples.slice(Math.max(0, firstNearIndex - 1))) {
    const last = points.at(-1);
    if (!last || distance(last.x, last.y, sample.x, sample.y) >= 1) {
      points.push(sample);
    }
  }

  const moves: Array<{ x: number; y: number }> = [];
  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1]!;
    const current = points[index]!;
    const dx = current.x - previous.x;
    const dy = current.y - previous.y;
    const length = Math.hypot(dx, dy);
    if (length >= MIN_REVERSAL_MOVE_PX) {
      moves.push({ x: dx, y: dy });
    }
  }

  let reversals = 0;
  for (let index = 1; index < moves.length; index += 1) {
    const a = moves[index - 1]!;
    const b = moves[index]!;
    const lengthA = Math.hypot(a.x, a.y);
    const lengthB = Math.hypot(b.x, b.y);
    const dot = a.x * b.x + a.y * b.y;
    // A direction reversal, not simple hand jitter: both motion segments must
    // be meaningful and point substantially back along the previous vector.
    if (dot < -0.35 * lengthA * lengthB) {
      reversals += 1;
      if (reversals >= 20) break;
    }
  }

  return reversals;
}

function calculateProjectedCounts(
  samples: readonly TelemetrySample[],
  trial: FlickTrialTelemetry,
  ux: number,
  uy: number,
): number | null {
  if (!trial.pointerLocked) return null;

  let cumulative = 0;
  let peak = 0;
  let sawRawMovement = false;

  for (const sample of samples) {
    if (Math.abs(sample.rawDx) + Math.abs(sample.rawDy) < 0.5) continue;
    sawRawMovement = true;
    cumulative += sample.rawDx * ux + sample.rawDy * uy;
    peak = Math.max(peak, cumulative);
  }

  return sawRawMovement && peak > 1 ? peak : null;
}
