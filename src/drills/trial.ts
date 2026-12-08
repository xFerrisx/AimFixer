import type { Point } from '../telemetry/types';

export type TrialPhase = 'waiting' | 'sweeping' | 'correcting' | 'done';
export type FlickOutcome = 'hit' | 'miss' | 'timeout';

export interface FlickTrialUpdate {
  spawned: boolean;
  timedOut: boolean;
  phase: TrialPhase;
}

export interface FlickClickResult {
  outcome: FlickOutcome;
  hit: boolean;
}

/**
 * The four-state trial model requested by the product:
 *   waiting → sweeping → correcting → done
 * A trial can go straight from sweeping to done (clean hit/early miss) and a
 * timeout is a done state without a click.
 */
export class FlickTrial {
  phase: TrialPhase = 'waiting';
  readonly target: Point;
  readonly radius: number;
  readonly scheduledSpawnAt: number;
  readonly timeLimitMs: number;
  start: Point | null = null;
  spawnTime: number | null = null;
  outcome: FlickOutcome | null = null;
  private enteredCorrection = false;

  constructor(options: {
    target: Point;
    radius: number;
    scheduledSpawnAt: number;
    timeLimitMs: number;
  }) {
    this.target = options.target;
    this.radius = options.radius;
    this.scheduledSpawnAt = options.scheduledSpawnAt;
    this.timeLimitMs = options.timeLimitMs;
  }

  get isVisible(): boolean {
    return this.phase === 'sweeping' || this.phase === 'correcting';
  }

  get timeoutAt(): number | null {
    return this.spawnTime === null ? null : this.spawnTime + this.timeLimitMs;
  }

  update(now: number, cursor: Point): FlickTrialUpdate {
    let spawned = false;

    if (this.phase === 'waiting' && now >= this.scheduledSpawnAt) {
      this.phase = 'sweeping';
      this.spawnTime = now;
      this.start = { x: cursor.x, y: cursor.y };
      spawned = true;
    }

    if (
      (this.phase === 'sweeping' || this.phase === 'correcting') &&
      this.spawnTime !== null &&
      now >= this.spawnTime + this.timeLimitMs
    ) {
      this.phase = 'done';
      this.outcome = 'timeout';
      return { spawned, timedOut: true, phase: this.phase };
    }

    if (this.phase === 'sweeping' && this.withinCorrectionZone(cursor)) {
      this.phase = 'correcting';
      this.enteredCorrection = true;
    }

    return { spawned, timedOut: false, phase: this.phase };
  }

  click(cursor: Point): FlickClickResult | null {
    if (this.phase !== 'sweeping' && this.phase !== 'correcting') return null;
    const hit = Math.hypot(cursor.x - this.target.x, cursor.y - this.target.y) <= this.radius;
    this.phase = 'done';
    this.outcome = hit ? 'hit' : 'miss';
    return { outcome: this.outcome, hit };
  }

  /** 0..1 remaining target lifetime, used for the shrinking timeout ring. */
  remainingRatioAt(now: number): number {
    if (this.spawnTime === null) return 1;
    return Math.max(0, Math.min(1, 1 - (now - this.spawnTime) / this.timeLimitMs));
  }

  get didEnterCorrection(): boolean {
    return this.enteredCorrection;
  }

  private withinCorrectionZone(cursor: Point): boolean {
    if (this.start === null) return false;
    const nearThreshold = Math.max(this.radius * 3.2, this.radius + 36);
    return Math.hypot(cursor.x - this.target.x, cursor.y - this.target.y) <= nearThreshold;
  }
}

export interface TrackingUpdate {
  started: boolean;
  finished: boolean;
  phase: TrialPhase;
}

/** Tracking uses waiting → sweeping → done; corrections are not meaningful here. */
export class TrackingBout {
  phase: TrialPhase = 'waiting';
  readonly scheduledSpawnAt: number;
  readonly durationMs: number;
  spawnTime: number | null = null;
  completed = false;

  constructor(scheduledSpawnAt: number, durationMs: number) {
    this.scheduledSpawnAt = scheduledSpawnAt;
    this.durationMs = durationMs;
  }

  update(now: number): TrackingUpdate {
    let started = false;
    if (this.phase === 'waiting' && now >= this.scheduledSpawnAt) {
      this.phase = 'sweeping';
      this.spawnTime = now;
      started = true;
    }

    if (this.phase === 'sweeping' && this.spawnTime !== null && now >= this.spawnTime + this.durationMs) {
      this.phase = 'done';
      this.completed = true;
      return { started, finished: true, phase: this.phase };
    }

    return { started, finished: false, phase: this.phase };
  }

  elapsedAt(now: number): number {
    return this.spawnTime === null ? 0 : Math.max(0, now - this.spawnTime);
  }
}
