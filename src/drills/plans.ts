import { randomSeed } from './rng';

export type DrillMode = 'calibration' | 'practice' | 'tweak';
export type FlickStageKind = 'short-flick' | 'wide-flick';

export interface FlickStagePlan {
  kind: 'flick';
  flickKind: FlickStageKind;
  title: string;
  shortTitle: string;
  instruction: string;
  trialCount: number;
  timeLimitMs: number;
  interTrialMs: number;
  readyDelayMs: number;
  distanceRatio: { min: number; max: number };
  radiusRatio: number;
  radiusMinPx: number;
  radiusMaxPx: number;
}

export interface TrackingStagePlan {
  kind: 'tracking';
  title: string;
  shortTitle: string;
  instruction: string;
  trialCount: number;
  /** Duration of one tracking bout. */
  timeLimitMs: number;
  interTrialMs: number;
  readyDelayMs: number;
  radiusRatio: number;
  radiusMinPx: number;
  radiusMaxPx: number;
}

export type StagePlan = FlickStagePlan | TrackingStagePlan;

export interface DrillPlan {
  id: string;
  mode: DrillMode;
  title: string;
  subtitle: string;
  seed: number;
  countdownMs: number;
  stageIntroMs: number;
  stages: StagePlan[];
  /** Simulated sensitivity multiplier; 1 means no simulation. */
  simulationFactor: number;
  nudgePct: number | null;
  estimatedSeconds: number;
}

const COMMON = {
  countdownMs: 2800,
  stageIntroMs: 2400,
} as const;

const FLICK_SHORT: FlickStagePlan = {
  kind: 'flick',
  flickKind: 'short-flick',
  title: 'Short flicks',
  shortTitle: 'SHORT',
  instruction: 'Snap to the close target. One click per target — no spray-and-pray.',
  trialCount: 12,
  timeLimitMs: 3000,
  interTrialMs: 520,
  readyDelayMs: 380,
  distanceRatio: { min: 0.15, max: 0.32 },
  radiusRatio: 0.031,
  radiusMinPx: 20,
  radiusMaxPx: 35,
};

const FLICK_WIDE: FlickStagePlan = {
  kind: 'flick',
  flickKind: 'wide-flick',
  title: 'Wide flicks',
  shortTitle: 'WIDE',
  instruction: 'Commit across the screen. Land the first flick; corrections are measured.',
  trialCount: 12,
  timeLimitMs: 3200,
  interTrialMs: 560,
  readyDelayMs: 380,
  distanceRatio: { min: 0.38, max: 0.56 },
  radiusRatio: 0.026,
  radiusMinPx: 17,
  radiusMaxPx: 30,
};

export function createCalibrationPlan(seed = randomSeed()): DrillPlan {
  return {
    id: `calibration-${seed}`,
    mode: 'calibration',
    title: 'Full calibration',
    subtitle: 'Short flicks · wide flicks · smooth tracking',
    seed,
    ...COMMON,
    simulationFactor: 1,
    nudgePct: null,
    estimatedSeconds: 180,
    stages: [
      FLICK_SHORT,
      FLICK_WIDE,
      {
        kind: 'tracking',
        title: 'Smooth tracking',
        shortTitle: 'TRACK',
        instruction: 'Stay glued to the moving target. No clicking — just smooth, steady tracking.',
        trialCount: 4,
        timeLimitMs: 24_000,
        interTrialMs: 3200,
        readyDelayMs: 500,
        radiusRatio: 0.029,
        radiusMinPx: 19,
        radiusMaxPx: 33,
      },
    ],
  };
}

export function createPracticePlan(seed = randomSeed()): DrillPlan {
  return {
    id: `practice-${seed}`,
    mode: 'practice',
    title: 'Quick tune-up',
    subtitle: 'A 90-second mix of flicks and tracking',
    seed,
    ...COMMON,
    simulationFactor: 1,
    nudgePct: null,
    estimatedSeconds: 95,
    stages: [
      { ...FLICK_SHORT, trialCount: 8, title: 'Quick flicks', instruction: 'Warm up the wrist. Clean first flicks, one click each.' },
      { ...FLICK_WIDE, trialCount: 8 },
      {
        kind: 'tracking',
        title: 'Smooth tracking',
        shortTitle: 'TRACK',
        instruction: 'Hold the moving target. Smooth is fast.',
        trialCount: 2,
        timeLimitMs: 15_000,
        interTrialMs: 2600,
        readyDelayMs: 450,
        radiusRatio: 0.029,
        radiusMinPx: 19,
        radiusMaxPx: 33,
      },
    ],
  };
}

/**
 * One A/B block. The same seed and nudge are used by both blocks; the second
 * block gets a simulated multiplier so the comparison is like-for-like.
 */
export function createTweakPlan(
  nudgePct: number,
  phase: 'before' | 'after',
  seed = randomSeed(),
): DrillPlan {
  const factor = phase === 'before' ? 1 : 1 + nudgePct / 100;
  return {
    id: `tweak-${phase}-${seed}`,
    mode: 'tweak',
    title: phase === 'before' ? 'Tweak test · baseline' : 'Tweak test · candidate',
    subtitle:
      phase === 'before'
        ? 'Block A · current sensitivity'
        : `Block B · ${nudgePct < 0 ? '−' : '+'}${Math.abs(nudgePct)}% simulated sensitivity`,
    seed,
    ...COMMON,
    countdownMs: 2200,
    stageIntroMs: 1800,
    simulationFactor: factor,
    nudgePct,
    estimatedSeconds: 50,
    stages: [
      { ...FLICK_SHORT, trialCount: 4, title: 'Short flicks · A/B', readyDelayMs: 300 },
      { ...FLICK_WIDE, trialCount: 4, readyDelayMs: 300 },
      {
        kind: 'tracking',
        title: 'Tracking · A/B',
        shortTitle: 'TRACK',
        instruction: 'Stay on the moving target for the full bout.',
        trialCount: 1,
        timeLimitMs: 14_000,
        interTrialMs: 0,
        readyDelayMs: 400,
        radiusRatio: 0.029,
        radiusMinPx: 19,
        radiusMaxPx: 33,
      },
    ],
  };
}

export function totalTrialCount(plan: DrillPlan): number {
  return plan.stages.reduce((sum, stage) => sum + stage.trialCount, 0);
}
