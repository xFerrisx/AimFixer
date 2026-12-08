import { describe, expect, it } from 'vitest';
import { getPreset } from '../baseline/presets';
import type { BaselineSettings } from '../baseline/types';
import { analyzeSession } from '../metrics/sessionMetrics';
import type { FlickTrialMetrics } from '../metrics/types';
import { recommendSensitivity } from './advisor';

const baseline: BaselineSettings = {
  gameId: 'valorant',
  sensitivity: 0.4,
  dpi: 800,
  mousepadWidthCm: 45,
  updatedAt: new Date(0).toISOString(),
};

function flick(overrides: Partial<FlickTrialMetrics> = {}): FlickTrialMetrics {
  const ratio = overrides.signedOvershootRatio ?? 0.2;
  return {
    mode: 'flick',
    kind: 'wide-flick',
    outcome: 'hit',
    hit: true,
    targetDistancePx: 420,
    targetRadiusPx: 20,
    canvasWidthPx: 1440,
    reactionMs: 260,
    timeToClickMs: 560,
    timeToHitMs: 540,
    initialErrorPx: Math.abs(ratio) * 20,
    initialErrorRatio: Math.abs(ratio),
    signedOvershootPx: ratio * 20,
    overshootPx: Math.max(0, ratio) * 20,
    undershootPx: Math.max(0, -ratio) * 20,
    signedOvershootRatio: ratio,
    microCorrections: 2.4,
    pathEfficiency: 0.8,
    projectedCounts: 300,
    pointerLocked: true,
    sampleCount: 30,
    ...overrides,
  };
}

function advise(flicks: FlickTrialMetrics[]) {
  const metrics = analyzeSession(flicks, { preset: getPreset('valorant'), dpi: 800 });
  return recommendSensitivity({
    baseline,
    preset: getPreset('valorant'),
    metrics,
    flicks,
  });
}

describe('recommendSensitivity', () => {
  it('recommends a small decrease when wide flicks consistently overshoot', () => {
    const flicks = Array.from({ length: 8 }, (_, index) =>
      flick({
        signedOvershootRatio: 0.8,
        initialErrorRatio: 0.8,
        initialErrorPx: 16,
        hit: index !== 7,
        outcome: index === 7 ? 'miss' : 'hit',
      }),
    );
    const result = advise(flicks);

    expect(result.direction).toBe('decrease');
    expect(result.nudgePct).toBeLessThan(0);
    expect(Math.abs(result.nudgePct)).toBeGreaterThanOrEqual(3);
    expect(Math.abs(result.nudgePct)).toBeLessThanOrEqual(8);
    expect(result.targetSensitivity).toBeLessThan(baseline.sensitivity);
    expect(result.summary).toContain('lowering');
  });

  it('recommends a small increase when flicks consistently stop short', () => {
    const flicks = Array.from({ length: 8 }, () =>
      flick({
        signedOvershootRatio: -0.8,
        initialErrorRatio: 0.8,
        initialErrorPx: 16,
        microCorrections: 0.4,
      }),
    );
    const result = advise(flicks);

    expect(result.direction).toBe('increase');
    expect(result.nudgePct).toBeGreaterThan(0);
    expect(result.targetSensitivity).toBeGreaterThan(baseline.sensitivity);
    expect(result.summary).toContain('raising');
  });

  it('holds when the run is too noisy', () => {
    const flicks = Array.from({ length: 8 }, (_, index) =>
      flick({
        signedOvershootRatio: index % 2 === 0 ? 2.2 : -2.2,
        initialErrorRatio: index % 2 === 0 ? 2.2 : 0.3,
        initialErrorPx: index % 2 === 0 ? 44 : 6,
        microCorrections: 3,
      }),
    );
    const result = advise(flicks);

    expect(result.direction).toBe('hold');
    expect(result.nudgePct).toBe(0);
    expect(result.heldForVariance).toBe(true);
    expect(result.headline.toLowerCase()).toContain('consistency');
  });

  it('holds when there are too few usable flicks', () => {
    const flicks = Array.from({ length: 3 }, () =>
      flick({ signedOvershootRatio: 0.8, initialErrorRatio: 0.8 }),
    );
    const result = advise(flicks);

    expect(result.direction).toBe('hold');
    expect(result.confidence).toBe('low');
    expect(result.reasons.join(' ')).toContain('at least 6');
  });

  it('does not treat passive timeouts as an undershoot signal', () => {
    const flicks = Array.from({ length: 12 }, () =>
      flick({
        outcome: 'timeout',
        hit: false,
        timeToClickMs: null,
        timeToHitMs: null,
        reactionMs: null,
        microCorrections: 0,
      }),
    );
    const result = advise(flicks);

    expect(result.direction).toBe('hold');
    expect(result.evidence.sampleSize).toBe(0);
    expect(result.summary).toContain('Passive timeouts');
  });

  it('caps a recommendation and keeps a transparent fallback band', () => {
    const flicks = Array.from({ length: 12 }, () =>
      flick({ signedOvershootRatio: 2.4, initialErrorRatio: 2.4, initialErrorPx: 48 }),
    );
    const result = advise(flicks);

    expect(Math.abs(result.nudgePct)).toBeLessThanOrEqual(8);
    expect(result.comfortBand.basis).toBe('preset');
    expect(result.comfortBand.currentCm360).toBeCloseTo(40.8, 1);
    expect(result.caveats.length).toBeGreaterThan(2);
  });
});
