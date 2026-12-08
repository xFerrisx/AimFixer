import { describe, expect, it } from 'vitest';
import type { FlickTrialTelemetry, TelemetrySample } from '../telemetry/types';
import { analyzeFlickTrial } from './flickMetrics';

function sample(t: number, x: number, y: number, rawDx = 0, rawDy = 0): TelemetrySample {
  return {
    t,
    x,
    y,
    targetX: 300,
    targetY: 100,
    targetRadius: 20,
    rawDx,
    rawDy,
    locked: true,
    source: 'pointer',
  };
}

function trial(overrides: Partial<FlickTrialTelemetry> = {}): FlickTrialTelemetry {
  return {
    id: 'trial',
    kind: 'wide-flick',
    spawnTime: 0,
    endTime: 300,
    targetRadiusPx: 20,
    canvasWidthPx: 1440,
    canvasHeightPx: 900,
    start: { x: 100, y: 100 },
    target: { x: 300, y: 100 },
    outcome: 'hit',
    hit: true,
    click: { t: 180, x: 300, y: 100, targetDistancePx: 0 },
    pointerLocked: true,
    samples: [],
    events: [],
    ...overrides,
  };
}

describe('analyzeFlickTrial', () => {
  it('scores a clean direct flick', () => {
    const result = analyzeFlickTrial(
      trial({
        samples: [
          sample(0, 100, 100, 0, 0),
          sample(50, 150, 100, 50, 0),
          sample(100, 220, 100, 70, 0),
          sample(150, 300, 100, 80, 0),
        ],
        click: { t: 180, x: 300, y: 100, targetDistancePx: 0 },
        endTime: 180,
      }),
    );

    expect(result.reactionMs).toBe(50);
    expect(result.initialErrorPx).toBe(0);
    expect(result.signedOvershootPx).toBe(0);
    expect(result.microCorrections).toBe(0);
    expect(result.timeToHitMs).toBe(150);
    expect(result.hit).toBe(true);
  });

  it('captures overshoot at peak progress and counts the settle reversal', () => {
    const result = analyzeFlickTrial(
      trial({
        samples: [
          sample(0, 100, 100, 0, 0),
          sample(50, 180, 100, 80, 0),
          sample(100, 340, 100, 160, 0),
          sample(130, 330, 100, -10, 0),
          sample(180, 300, 100, -30, 0),
        ],
        click: { t: 180, x: 300, y: 100, targetDistancePx: 0 },
        endTime: 180,
      }),
    );

    expect(result.signedOvershootPx).toBe(40);
    expect(result.initialErrorPx).toBeCloseTo(40, 5);
    expect(result.initialErrorRatio).toBeCloseTo(2, 5);
    expect(result.microCorrections).toBe(1);
    expect(result.timeToHitMs).toBe(180);
  });

  it('reports an undershoot when the flick stops short', () => {
    const result = analyzeFlickTrial(
      trial({
        targetRadiusPx: 30,
        samples: [
          sample(0, 100, 100),
          sample(50, 180, 100),
          sample(100, 270, 100),
        ],
        click: { t: 200, x: 270, y: 100, targetDistancePx: 30 },
        endTime: 200,
      }),
    );

    expect(result.signedOvershootPx).toBe(-30);
    expect(result.undershootPx).toBe(30);
    expect(result.hit).toBe(true);
    expect(result.signedOvershootRatio).toBe(-1);
  });

  it('projects raw pointer counts only for pointer-locked flicks', () => {
    const result = analyzeFlickTrial(
      trial({
        samples: [
          sample(0, 100, 100),
          sample(50, 200, 100, 100, 0),
          sample(100, 300, 100, 100, 0),
        ],
        click: { t: 120, x: 300, y: 100, targetDistancePx: 0 },
        endTime: 120,
      }),
    );
    expect(result.projectedCounts).toBe(200);

    const unlocked = analyzeFlickTrial(
      trial({
        pointerLocked: false,
        samples: [sample(0, 100, 100), sample(50, 300, 100, 200, 0)],
      }),
    );
    expect(unlocked.projectedCounts).toBeNull();
  });
});
