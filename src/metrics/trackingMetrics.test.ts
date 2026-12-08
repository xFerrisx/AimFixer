import { describe, expect, it } from 'vitest';
import type { TelemetrySample, TrackingTrialTelemetry } from '../telemetry/types';
import { analyzeTrackingTrial } from './trackingMetrics';

function trackingTrial(cursorLagSeconds: number): TrackingTrialTelemetry {
  const samples: TelemetrySample[] = [];
  const durationMs = 5000;
  const step = 1000 / 60;
  const targetAt = (seconds: number) => ({
    x: 600 + 80 * Math.sin(2 * Math.PI * 0.25 * seconds),
    y: 400 + 40 * Math.sin(2 * Math.PI * 0.18 * seconds + 0.8),
  });

  for (let t = 0; t <= durationMs; t += step) {
    const seconds = t / 1000;
    const target = targetAt(seconds);
    const cursor = targetAt(Math.max(0, seconds - cursorLagSeconds));
    samples.push({
      t,
      x: cursor.x,
      y: cursor.y,
      targetX: target.x,
      targetY: target.y,
      targetRadius: 24,
      rawDx: 0,
      rawDy: 0,
      locked: true,
      source: 'frame',
    });
  }

  const start = targetAt(0);
  return {
    id: 'track',
    kind: 'tracking',
    spawnTime: 0,
    endTime: durationMs,
    targetRadiusPx: 24,
    canvasWidthPx: 1200,
    canvasHeightPx: 800,
    start,
    targetStart: start,
    completed: true,
    pointerLocked: true,
    samples,
    events: [],
  };
}

describe('analyzeTrackingTrial', () => {
  it('estimates a positive lag when the cursor trails the target', () => {
    const metrics = analyzeTrackingTrial(trackingTrial(0.1));
    expect(metrics).not.toBeNull();
    expect(metrics!.meanErrorPx).toBeGreaterThan(2);
    expect(metrics!.meanErrorPx).toBeLessThan(30);
    expect(metrics!.onTargetPct).toBeGreaterThan(70);
    expect(metrics!.lagMs).not.toBeNull();
    expect(Math.abs((metrics!.lagMs ?? 0) - 100)).toBeLessThanOrEqual(35);
    expect(metrics!.lagConfidence).toBeGreaterThan(0.5);
  });

  it('reports zero-ish lag when cursor and target are aligned', () => {
    const metrics = analyzeTrackingTrial(trackingTrial(0));
    expect(metrics).not.toBeNull();
    expect(metrics!.meanErrorPx).toBeLessThan(0.1);
    expect(metrics!.onTargetPct).toBe(100);
    expect(Math.abs(metrics!.lagMs ?? 0)).toBeLessThanOrEqual(20);
  });
});
