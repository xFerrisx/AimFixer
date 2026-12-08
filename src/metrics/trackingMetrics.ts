import type { TrackingTrialTelemetry } from '../telemetry/types';
import type { TrackingTrialMetrics } from './types';
import { clamp, mean, median, percentile, round } from './utils';

const GRID_STEP_MS = 1000 / 60;
const LAG_SPAN_STEPS = 4;
const MAX_LAG_STEPS = 15;

interface TrackingPoint {
  t: number;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
}

interface VelocityPoint {
  targetX: number;
  targetY: number;
  cursorX: number;
  cursorY: number;
}

/**
 * Tracking metrics are computed on a regular 60 Hz grid so that pointer event
 * frequency and browser rendering cadence cannot skew the error average.
 * Lag is a cross-correlation estimate, not a frame-perfect measurement.
 */
export function analyzeTrackingTrial(
  trial: TrackingTrialTelemetry,
): TrackingTrialMetrics | null {
  const raw = trial.samples
    .filter(
      (sample) =>
        sample.targetX !== null &&
        sample.targetY !== null &&
        Number.isFinite(sample.t) &&
        sample.t >= trial.spawnTime - 1 &&
        sample.t <= trial.endTime + 1,
    )
    .map((sample) => ({
      t: sample.t,
      x: sample.x,
      y: sample.y,
      targetX: sample.targetX as number,
      targetY: sample.targetY as number,
    }))
    .sort((a, b) => a.t - b.t);

  if (raw.length < 8) return null;

  const first = raw[0]!;
  const last = raw.at(-1)!;
  if (last.t - first.t < 500) return null;

  const grid = resampleGrid(raw, first.t, last.t);
  if (grid.length < 10) return null;

  const errors = grid.map((point) => Math.hypot(point.x - point.targetX, point.y - point.targetY));
  const meanError = mean(errors) ?? 0;
  const medianError = median(errors) ?? 0;
  const p90Error = percentile(errors, 0.9) ?? 0;
  const onTarget = errors.filter((error) => error <= trial.targetRadiusPx).length;
  const lag = estimateTrackingLag(grid);

  return {
    mode: 'tracking',
    pointerLocked: trial.pointerLocked,
    targetRadiusPx: round(trial.targetRadiusPx, 1),
    durationMs: round(trial.endTime - trial.spawnTime, 0),
    sampleCount: grid.length,
    meanErrorPx: round(meanError, 1),
    medianErrorPx: round(medianError, 1),
    p90ErrorPx: round(p90Error, 1),
    meanErrorRatio: round(meanError / Math.max(1, trial.targetRadiusPx), 2),
    onTargetPct: round((onTarget / errors.length) * 100, 1),
    lagMs: lag?.lagMs ?? null,
    lagConfidence: lag?.confidence ?? 0,
  };
}

function resampleGrid(
  raw: readonly TrackingPoint[],
  startTime: number,
  endTime: number,
): TrackingPoint[] {
  const duration = endTime - startTime;
  const count = Math.max(2, Math.floor(duration / GRID_STEP_MS) + 1);
  const grid: TrackingPoint[] = [];
  let cursor = 0;

  for (let index = 0; index < count; index += 1) {
    const t = startTime + (index / (count - 1)) * duration;
    while (cursor < raw.length - 2 && (raw[cursor + 1]?.t ?? Infinity) <= t) {
      cursor += 1;
    }
    const a = raw[cursor]!;
    const b = raw[Math.min(cursor + 1, raw.length - 1)]!;
    const span = b.t - a.t;
    const fraction = span > 0 ? clamp((t - a.t) / span, 0, 1) : 0;
    grid.push({
      t,
      x: a.x + (b.x - a.x) * fraction,
      y: a.y + (b.y - a.y) * fraction,
      targetX: a.targetX + (b.targetX - a.targetX) * fraction,
      targetY: a.targetY + (b.targetY - a.targetY) * fraction,
    });
  }

  return grid;
}

function estimateTrackingLag(
  grid: readonly TrackingPoint[],
): { lagMs: number; confidence: number } | null {
  if (grid.length < LAG_SPAN_STEPS * 3) return null;

  const stepSeconds = GRID_STEP_MS / 1000;
  const velocities: VelocityPoint[] = [];

  for (let index = LAG_SPAN_STEPS; index < grid.length - LAG_SPAN_STEPS; index += 1) {
    const before = grid[index - LAG_SPAN_STEPS]!;
    const after = grid[index + LAG_SPAN_STEPS]!;
    const denominator = 2 * LAG_SPAN_STEPS * stepSeconds;
    velocities.push({
      targetX: (after.targetX - before.targetX) / denominator,
      targetY: (after.targetY - before.targetY) / denominator,
      cursorX: (after.x - before.x) / denominator,
      cursorY: (after.y - before.y) / denominator,
    });
  }

  if (velocities.length < 30) return null;

  const targetEnergy = velocities.reduce(
    (sum, velocity) =>
      sum + velocity.targetX ** 2 + velocity.targetY ** 2,
    0,
  );
  if (Math.sqrt(targetEnergy / velocities.length) < 15) return null;

  let best = { shift: 0, correlation: -Infinity };
  const maxShift = Math.min(MAX_LAG_STEPS, Math.floor(velocities.length / 3));

  for (let shift = -maxShift; shift <= maxShift; shift += 1) {
    let dot = 0;
    let targetNorm = 0;
    let cursorNorm = 0;

    for (let index = 0; index < velocities.length; index += 1) {
      const targetIndex = index - shift;
      if (targetIndex < 0 || targetIndex >= velocities.length) continue;
      const target = velocities[targetIndex]!;
      const cursor = velocities[index]!;
      dot += target.targetX * cursor.cursorX + target.targetY * cursor.cursorY;
      targetNorm += target.targetX ** 2 + target.targetY ** 2;
      cursorNorm += cursor.cursorX ** 2 + cursor.cursorY ** 2;
    }

    if (targetNorm < 0.0001 || cursorNorm < 0.0001) continue;
    const correlation = dot / Math.sqrt(targetNorm * cursorNorm);
    if (correlation > best.correlation) {
      best = { shift, correlation };
    }
  }

  if (!Number.isFinite(best.correlation) || best.correlation < 0.15) return null;

  return {
    // Positive shift means the cursor's movement lines up with earlier target
    // movement, i.e. the cursor is lagging behind the target.
    lagMs: Math.round((best.shift * GRID_STEP_MS) / 10) * 10,
    confidence: round(clamp(best.correlation, 0, 1), 2),
  };
}
