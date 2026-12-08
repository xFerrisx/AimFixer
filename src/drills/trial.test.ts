import { describe, expect, it } from 'vitest';
import { FlickTrial, TrackingBout } from './trial';

describe('FlickTrial state machine', () => {
  it('walks waiting → sweeping → correcting → done', () => {
    const trial = new FlickTrial({
      target: { x: 300, y: 100 },
      radius: 20,
      scheduledSpawnAt: 100,
      timeLimitMs: 500,
    });
    const start = { x: 100, y: 100 };

    const waiting = trial.update(0, start);
    expect(waiting.phase).toBe('waiting');
    expect(waiting.spawned).toBe(false);
    expect(trial.isVisible).toBe(false);
    expect(trial.click(start)).toBeNull();

    const spawned = trial.update(100, start);
    expect(spawned.spawned).toBe(true);
    expect(spawned.phase).toBe('sweeping');
    expect(trial.start).toEqual(start);
    expect(trial.spawnTime).toBe(100);

    const correcting = trial.update(160, { x: 265, y: 100 });
    expect(correcting.phase).toBe('correcting');
    expect(trial.isVisible).toBe(true);

    const click = trial.click({ x: 296, y: 102 });
    expect(click).toEqual({ outcome: 'hit', hit: true });
    expect(trial.phase).toBe('done');
    expect(trial.outcome).toBe('hit');
  });

  it('times out and refuses a late click', () => {
    const trial = new FlickTrial({
      target: { x: 300, y: 100 },
      radius: 20,
      scheduledSpawnAt: 0,
      timeLimitMs: 500,
    });
    trial.update(0, { x: 100, y: 100 });
    const timedOut = trial.update(500, { x: 100, y: 100 });
    expect(timedOut.timedOut).toBe(true);
    expect(trial.phase).toBe('done');
    expect(trial.outcome).toBe('timeout');
    expect(trial.click({ x: 300, y: 100 })).toBeNull();
  });

  it('counts a click outside the target as a miss', () => {
    const trial = new FlickTrial({
      target: { x: 300, y: 100 },
      radius: 20,
      scheduledSpawnAt: 0,
      timeLimitMs: 500,
    });
    trial.update(0, { x: 100, y: 100 });
    expect(trial.click({ x: 340, y: 100 })).toEqual({ outcome: 'miss', hit: false });
  });
});

describe('TrackingBout', () => {
  it('starts and finishes on the game clock', () => {
    const bout = new TrackingBout(250, 1000);
    expect(bout.update(100).started).toBe(false);
    const started = bout.update(250);
    expect(started.started).toBe(true);
    expect(started.phase).toBe('sweeping');
    const finished = bout.update(1250);
    expect(finished.finished).toBe(true);
    expect(finished.phase).toBe('done');
    expect(bout.completed).toBe(true);
    expect(bout.elapsedAt(1500)).toBe(1250);
  });
});
