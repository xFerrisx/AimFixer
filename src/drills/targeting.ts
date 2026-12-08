import type { Point } from '../telemetry/types';
import { randomBetween, type Rng } from './rng';

export interface FlickSpawnConfig {
  minDistanceRatio: number;
  maxDistanceRatio: number;
  /** Extra HUD-safe inset from each canvas edge. */
  inset: { top: number; right: number; bottom: number; left: number };
}

export interface TrackingPath {
  centerX: number;
  centerY: number;
  amplitudeX: number;
  amplitudeY: number;
  frequency1: number;
  frequency2: number;
  frequency3: number;
  frequency4: number;
  phase1: number;
  phase2: number;
  phase3: number;
  phase4: number;
}

/**
 * Pure target placement. It tries to honour the requested flick distance while
 * keeping the whole target inside the safe play area. If the canvas is too small
 * or the cursor sits in a corner, it falls back to the furthest safe point.
 */
export function chooseFlickTarget(
  width: number,
  height: number,
  cursor: Point,
  radius: number,
  config: FlickSpawnConfig,
  rng: Rng,
): Point {
  const safe = {
    left: config.inset.left + radius,
    right: width - config.inset.right - radius,
    top: config.inset.top + radius,
    bottom: height - config.inset.bottom - radius,
  };
  const minDimension = Math.max(1, Math.min(width, height));
  const minDistance = config.minDistanceRatio * minDimension;
  const maxDistance = config.maxDistanceRatio * minDimension;

  for (let attempt = 0; attempt < 80; attempt += 1) {
    const angle = randomBetween(rng, 0, Math.PI * 2);
    const distance = randomBetween(rng, minDistance, maxDistance);
    const candidate = {
      x: cursor.x + Math.cos(angle) * distance,
      y: cursor.y + Math.sin(angle) * distance,
    };
    if (isInside(candidate, safe)) return candidate;
  }

  let best: Point = {
    x: safe.left + rng() * Math.max(1, safe.right - safe.left),
    y: safe.top + rng() * Math.max(1, safe.bottom - safe.top),
  };
  let bestDistance = distanceSquared(cursor, best);

  for (let attempt = 0; attempt < 48; attempt += 1) {
    const candidate = {
      x: safe.left + rng() * Math.max(1, safe.right - safe.left),
      y: safe.top + rng() * Math.max(1, safe.bottom - safe.top),
    };
    const currentDistance = distanceSquared(cursor, candidate);
    if (currentDistance > bestDistance && currentDistance >= 28 ** 2) {
      best = candidate;
      bestDistance = currentDistance;
    }
  }

  return best;
}

export function createTrackingPath(
  width: number,
  height: number,
  radius: number,
  rng: Rng,
): TrackingPath {
  // Keep the moving target out from under the side HUD panels on desktop, and
  // below the top-left HUD/status stack on narrow screens.
  const compact = width < 700;
  const sideInset = compact
    ? Math.max(56, width * 0.15)
    : width < 1000
      ? 270
      : Math.max(330, width * 0.23);
  const topInset = compact ? Math.max(300, height * 0.35) : Math.max(180, height * 0.2);
  const bottomInset = compact ? 92 : Math.max(110, height * 0.12);
  const minX = sideInset + radius;
  const maxX = width - sideInset - radius;
  const minY = topInset + radius;
  const maxY = height - bottomInset - radius;
  const centerX = width / 2 + randomBetween(rng, -width * 0.03, width * 0.03);
  const centerY =
    (minY + maxY) / 2 + randomBetween(rng, -height * 0.02, height * 0.02);
  const amplitudeX = Math.max(
    20,
    Math.min(Math.max(0, centerX - minX), Math.max(0, maxX - centerX), width * 0.28),
  );
  const amplitudeY = Math.max(
    20,
    Math.min(Math.max(0, centerY - minY), Math.max(0, maxY - centerY), height * 0.22),
  );

  return {
    centerX,
    centerY,
    amplitudeX,
    amplitudeY,
    frequency1: randomBetween(rng, 0.55, 0.92),
    frequency2: randomBetween(rng, 1.1, 1.65),
    frequency3: randomBetween(rng, 0.62, 0.98),
    frequency4: randomBetween(rng, 1.15, 1.55),
    phase1: randomBetween(rng, 0, Math.PI * 2),
    phase2: randomBetween(rng, 0, Math.PI * 2),
    phase3: randomBetween(rng, 0, Math.PI * 2),
    phase4: randomBetween(rng, 0, Math.PI * 2),
  };
}

/** Sample the smooth tracking path at elapsed milliseconds. */
export function trackingPointAt(path: TrackingPath, elapsedMs: number): Point {
  const t = elapsedMs / 1000;
  return {
    x:
      path.centerX +
      path.amplitudeX *
        (0.66 * Math.sin(path.frequency1 * t + path.phase1) +
          0.34 * Math.sin(path.frequency2 * t + path.phase2)),
    y:
      path.centerY +
      path.amplitudeY *
        (0.68 * Math.sin(path.frequency3 * t + path.phase3) +
          0.32 * Math.sin(path.frequency4 * t + path.phase4)),
  };
}

/** Small deterministic motion trail behind the tracking target. */
export function trackingTrail(path: TrackingPath, elapsedMs: number): Point[] {
  return [70, 130, 200].map((offset) => trackingPointAt(path, Math.max(0, elapsedMs - offset)));
}

function isInside(point: Point, bounds: { left: number; right: number; top: number; bottom: number }): boolean {
  return (
    point.x >= bounds.left &&
    point.x <= bounds.right &&
    point.y >= bounds.top &&
    point.y <= bounds.bottom
  );
}

function distanceSquared(a: Point, b: Point): number {
  return (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
}
