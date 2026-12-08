import { describe, expect, it } from 'vitest';
import type { SessionMetrics } from './types';
import { compareTweakSessions } from './tweakCompare';

function session(overrides: Partial<SessionMetrics> = {}): SessionMetrics {
  return {
    score: 60,
    grade: 'C',
    trialCount: 12,
    flickTrialCount: 10,
    trackingTrialCount: 2,
    hitCount: 8,
    accuracyPct: 80,
    medianReactionMs: 260,
    medianTimeToHitMs: 520,
    medianInitialErrorPx: 18,
    medianInitialErrorRatio: 0.9,
    meanSignedOvershootPx: 12,
    overshootRatePct: 60,
    undershootRatePct: 10,
    meanMicroCorrections: 2,
    flickConsistencyCv: 0.35,
    tracking: {
      trialCount: 2,
      durationMs: 30_000,
      meanErrorPx: 25,
      medianErrorPx: 24,
      p90ErrorPx: 40,
      meanErrorRatio: 1,
      onTargetPct: 60,
      lagMs: 110,
      lagConfidence: 0.7,
    },
    short: null,
    wide: null,
    measuredCm360: null,
    stability: {
      label: 'stable',
      cv: 0.35,
      isHighVariance: false,
      validFlickTrials: 10,
      note: '',
    },
    components: {
      accuracy: 80,
      precision: 60,
      speed: 70,
      corrections: 60,
      tracking: 60,
      consistency: 70,
    },
    ...overrides,
  };
}

describe('compareTweakSessions', () => {
  it('calls a broad, consistent improvement promising', () => {
    const before = session({ score: 55, accuracyPct: 70, medianInitialErrorPx: 22, medianTimeToHitMs: 560, meanMicroCorrections: 2.4 });
    const after = session({
      score: 64,
      accuracyPct: 82,
      medianInitialErrorPx: 14,
      medianTimeToHitMs: 470,
      meanMicroCorrections: 1.2,
      meanSignedOvershootPx: 5,
      tracking: {
        trialCount: 2,
        durationMs: 30_000,
        meanErrorPx: 18,
        medianErrorPx: 17,
        p90ErrorPx: 30,
        meanErrorRatio: 0.8,
        onTargetPct: 72,
        lagMs: 80,
        lagConfidence: 0.75,
      },
    });
    const result = compareTweakSessions(before, after, -5);

    expect(result.verdict).toBe('improved');
    expect(result.scoreDelta).toBe(9);
    expect(result.comparisons.filter((item) => item.status === 'better').length).toBeGreaterThanOrEqual(2);
    expect(result.summary).toContain('promising');
  });

  it('is inconclusive for tiny differences', () => {
    const result = compareTweakSessions(session(), session({ score: 61, accuracyPct: 80.5 }), 4);
    expect(result.verdict).toBe('inconclusive');
    expect(result.headline.toLowerCase()).toContain('inconclusive');
  });

  it('calls a clear regression what it is', () => {
    const before = session({ score: 70, accuracyPct: 85 });
    const after = session({
      score: 58,
      accuracyPct: 66,
      medianInitialErrorPx: 33,
      medianTimeToHitMs: 620,
      meanMicroCorrections: 3.2,
    });
    const result = compareTweakSessions(before, after, -5);
    expect(result.verdict).toBe('worse');
    expect(result.headline.toLowerCase()).toContain('revert');
  });
});
