import { describe, expect, it } from 'vitest';
import { getPreset } from '../baseline/presets';
import type { FlickTrialMetrics } from './types';
import { analyzeSession, summarizeFlicks } from './sessionMetrics';

export function makeFlick(overrides: Partial<FlickTrialMetrics> = {}): FlickTrialMetrics {
  const signedRatio = overrides.signedOvershootRatio ?? 0.4;
  const radius = overrides.targetRadiusPx ?? 20;
  return {
    mode: 'flick',
    kind: 'wide-flick',
    outcome: 'hit',
    hit: true,
    targetDistancePx: 400,
    targetRadiusPx: radius,
    canvasWidthPx: 1440,
    reactionMs: 240,
    timeToClickMs: 520,
    timeToHitMs: 500,
    initialErrorPx: Math.abs(signedRatio) * radius,
    initialErrorRatio: Math.abs(signedRatio),
    signedOvershootPx: signedRatio * radius,
    overshootPx: Math.max(0, signedRatio) * radius,
    undershootPx: Math.max(0, -signedRatio) * radius,
    signedOvershootRatio: signedRatio,
    microCorrections: 1,
    pathEfficiency: 0.86,
    projectedCounts: 320,
    pointerLocked: true,
    sampleCount: 24,
    ...overrides,
  };
}

describe('analyzeSession', () => {
  it('aggregates flick results into a readable session', () => {
    const flicks = Array.from({ length: 8 }, (_, index) =>
      makeFlick({
        kind: index < 4 ? 'short-flick' : 'wide-flick',
        reactionMs: 200 + index * 10,
        signedOvershootRatio: index % 2 === 0 ? 0.3 : 0.5,
      }),
    );
    const result = analyzeSession(flicks, {
      preset: getPreset('valorant'),
      dpi: 800,
    });

    expect(result.flickTrialCount).toBe(8);
    expect(result.accuracyPct).toBe(100);
    expect(result.medianReactionMs).toBe(235);
    expect(result.short?.count).toBe(4);
    expect(result.wide?.count).toBe(4);
    expect(result.score).toBeGreaterThan(0);
    expect(result.score).toBeLessThanOrEqual(100);
    expect(result.measuredCm360).not.toBeNull();
  });

  it('flags mixed overshoot/undershoot as high variance', () => {
    const flicks = Array.from({ length: 8 }, (_, index) =>
      makeFlick({
        signedOvershootRatio: index % 2 === 0 ? 2.2 : -2.2,
        initialErrorRatio: index % 2 === 0 ? 2.2 : 0.3,
        initialErrorPx: index % 2 === 0 ? 44 : 6,
        microCorrections: 3,
      }),
    );
    const result = analyzeSession(flicks, {
      preset: getPreset('valorant'),
      dpi: 800,
    });
    expect(result.overshootRatePct).toBe(50);
    expect(result.undershootRatePct).toBe(50);
    expect(result.stability.isHighVariance).toBe(true);
    expect(result.stability.label).toBe('high-variance');
  });

  it('summarizes short and wide flicks separately', () => {
    const summary = summarizeFlicks([
      makeFlick({ kind: 'wide-flick', hit: false, outcome: 'miss' }),
      makeFlick({ kind: 'wide-flick', hit: true }),
    ]);
    expect(summary).not.toBeNull();
    expect(summary!.count).toBe(2);
    expect(summary!.hitCount).toBe(1);
    expect(summary!.accuracyPct).toBe(50);
  });
});
