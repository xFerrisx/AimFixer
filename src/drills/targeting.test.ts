import { describe, expect, it } from 'vitest';
import { mulberry32 } from './rng';
import { chooseFlickTarget, createTrackingPath, trackingPointAt } from './targeting';

describe('flick target placement', () => {
  it('keeps targets inside the safe arena and roughly at the requested distance', () => {
    const rng = mulberry32(42);
    const cursor = { x: 700, y: 500 };
    for (let index = 0; index < 100; index += 1) {
      const target = chooseFlickTarget(
        1440,
        900,
        cursor,
        28,
        {
          minDistanceRatio: 0.15,
          maxDistanceRatio: 0.32,
          inset: { top: 92, right: 46, bottom: 76, left: 46 },
        },
        rng,
      );
      expect(target.x).toBeGreaterThanOrEqual(74);
      expect(target.x).toBeLessThanOrEqual(1366);
      expect(target.y).toBeGreaterThanOrEqual(120);
      expect(target.y).toBeLessThanOrEqual(796);
      const distance = Math.hypot(target.x - cursor.x, target.y - cursor.y);
      expect(distance).toBeGreaterThan(80);
      expect(distance).toBeLessThan(430);
    }
  });

  it('falls back to a safe point when the cursor is pinned in a corner', () => {
    const target = chooseFlickTarget(
      900,
      600,
      { x: 20, y: 20 },
      24,
      {
        minDistanceRatio: 0.45,
        maxDistanceRatio: 0.56,
        inset: { top: 90, right: 40, bottom: 70, left: 40 },
      },
      mulberry32(3),
    );
    expect(target.x).toBeGreaterThanOrEqual(64);
    expect(target.y).toBeGreaterThanOrEqual(114);
    expect(target.x).toBeLessThanOrEqual(836);
    expect(target.y).toBeLessThanOrEqual(506);
  });
});

describe('tracking path', () => {
  it('stays inside the padded tracking bounds', () => {
    const path = createTrackingPath(1440, 900, 26, mulberry32(99));
    for (let seconds = 0; seconds <= 24; seconds += 0.25) {
      const point = trackingPointAt(path, seconds * 1000);
      expect(point.x).toBeGreaterThan(80);
      expect(point.x).toBeLessThan(1360);
      expect(point.y).toBeGreaterThan(80);
      expect(point.y).toBeLessThan(820);
    }
  });

  it('is deterministic for the same seed', () => {
    const a = createTrackingPath(1200, 800, 20, mulberry32(7));
    const b = createTrackingPath(1200, 800, 20, mulberry32(7));
    expect(trackingPointAt(a, 1234)).toEqual(trackingPointAt(b, 1234));
  });
});
