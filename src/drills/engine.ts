import { getPreset } from '../baseline/presets';
import type { BaselineSettings } from '../baseline/types';
import { analyzeFlickTrial } from '../metrics/flickMetrics';
import { analyzeSession } from '../metrics/sessionMetrics';
import { analyzeTrackingTrial } from '../metrics/trackingMetrics';
import type { SessionMetrics, TrialMetrics } from '../metrics/types';
import { clamp } from '../metrics/utils';
import type { TrialRecord } from '../storage/sessionTypes';
import {
  PointerLockController,
  type PointerLockState,
} from '../telemetry/pointerLock';
import { TelemetryRecorder } from '../telemetry/recorder';
import type {
  ClickEvent,
  FlickTrialTelemetry,
  Point,
  TelemetrySample,
  TrackingTrialTelemetry,
} from '../telemetry/types';
import {
  CanvasRenderer,
  type AimEffect,
  type RenderTarget,
  type TargetVisualKind,
  type TrailPoint,
} from './renderer';
import type { DrillPlan, FlickStagePlan, StagePlan, TrackingStagePlan } from './plans';
import { mulberry32, type Rng } from './rng';
import {
  chooseFlickTarget,
  createTrackingPath,
  trackingPointAt,
  trackingTrail,
  type TrackingPath,
} from './targeting';
import { FlickTrial, TrackingBout } from './trial';

export type HudPhase =
  | 'countdown'
  | 'stage-intro'
  | 'waiting'
  | 'active'
  | 'between'
  | 'paused'
  | 'complete';

export type PauseReason = 'pointer-lock' | 'hidden' | 'user';
export type PrecisionMode = 'locked' | 'cursor' | 'pending';

export interface DrillHudState {
  phase: HudPhase;
  stageIndex: number;
  stageCount: number;
  stageTitle: string;
  stageShortTitle: string;
  stageInstruction: string;
  stageKind: 'flick' | 'tracking' | null;
  trialNumber: number;
  trialCount: number;
  completedTrials: number;
  totalTrials: number;
  elapsedMs: number;
  estimatedTotalMs: number;
  countdownRemainingMs: number;
  stageIntroRemainingMs: number;
  hits: number;
  shots: number;
  lastTrial: TrialRecord | null;
  precisionMode: PrecisionMode;
  pointerLockState: PointerLockState;
  pausedReason: PauseReason | null;
  targetVisible: boolean;
  trackingProgress: number | null;
  simulationFactor: number;
}

export interface DrillResult {
  plan: DrillPlan;
  startedAt: string;
  completedAt: string;
  durationMs: number;
  trials: TrialRecord[];
  metrics: SessionMetrics;
  pointerLockedShare: number;
  mode: DrillPlan['mode'];
}

export interface DrillCallbacks {
  onHud: (state: DrillHudState) => void;
  onComplete: (result: DrillResult) => void;
  onNotice?: (message: string, tone?: 'info' | 'warn') => void;
}

const HUD_INTERVAL_MS = 90;

/**
 * Owns the requestAnimationFrame loop, trial lifecycle, pointer lock behavior,
 * canvas rendering, and the bridge from raw samples to metric results.
 */
export class DrillEngine {
  private readonly renderer: CanvasRenderer;
  private readonly lockController: PointerLockController;
  private readonly rng: Rng;
  private readonly preset;
  private readonly recorder = new TelemetryRecorder();

  private cursor: Point = { x: 1, y: 1 };
  private clock = 0;
  private lastFrameMs = 0;
  private rafId = 0;
  private destroyed = false;
  private paused = false;
  private pauseReason: PauseReason | null = null;
  private resumeAfterLock = false;
  private hasBeenLocked = false;

  private mode: 'idle' | 'countdown' | 'running' | 'complete' = 'idle';
  private completed = false;
  private stageIndex = 0;
  private stageMode: 'intro' | 'active' | 'between' = 'intro';
  private stageIntroEndsAt = 0;
  private stageTrialIndex = 0;
  private nextTrialAt = 0;

  private activeFlick: FlickTrial | null = null;
  private activeTracking: TrackingBout | null = null;
  private trackingPath: TrackingPath | null = null;
  private trackingRadius = 22;
  private targetSpawnedAt = 0;
  private trialLockedAtSpawn = false;
  private currentFlickStage: FlickStagePlan | null = null;
  private currentTrackingStage: TrackingStagePlan | null = null;

  private readonly trialMetrics: TrialMetrics[] = [];
  private readonly trialRecords: TrialRecord[] = [];
  private effects: AimEffect[] = [];
  private trail: TrailPoint[] = [];
  private hits = 0;
  private shots = 0;
  private lastTrial: TrialRecord | null = null;
  private trialSerial = 0;
  private startedAtIso = '';
  private lastHudAt = -1000;
  private hudDirty = true;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly plan: DrillPlan,
    private readonly baseline: BaselineSettings,
    private readonly callbacks: DrillCallbacks,
  ) {
    this.preset = getPreset(baseline.gameId);
    this.rng = mulberry32(plan.seed);
    this.renderer = new CanvasRenderer(canvas, (width, height) => {
      this.cursor = {
        x: clamp(this.cursor.x, 12, Math.max(13, width - 12)),
        y: clamp(this.cursor.y, 12, Math.max(13, height - 12)),
      };
      this.hudDirty = true;
    });
    const size = this.renderer.size;
    this.cursor = { x: size.width / 2, y: size.height / 2 };

    this.lockController = new PointerLockController(canvas, {
      onChange: (state, locked) => this.handleLockChange(state, locked),
      onError: (message) => this.handleLockError(message),
    });

    document.addEventListener('pointermove', this.handlePointerMove, { passive: true });
    document.addEventListener('pointerdown', this.handlePointerDown);
    document.addEventListener('keydown', this.handleKeyDown);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    canvas.addEventListener('contextmenu', this.preventContextMenu);
  }

  get isPaused(): boolean {
    return this.paused;
  }

  start(): void {
    if (this.mode !== 'idle' || this.destroyed) return;
    this.mode = 'countdown';
    this.startedAtIso = new Date().toISOString();
    this.lastFrameMs = performance.now();
    this.lockController.request();
    this.emitHud(true);
    this.rafId = requestAnimationFrame(this.loop);
  }

  pause(reason: PauseReason = 'user'): void {
    if (this.paused || this.mode === 'complete' || this.destroyed) return;
    this.paused = true;
    this.pauseReason = reason;
    this.hudDirty = true;
    this.emitHud(true);
  }

  resume(): void {
    if (!this.paused || this.destroyed) return;
    this.paused = false;
    this.pauseReason = null;
    this.resumeAfterLock = false;
    this.lastFrameMs = performance.now();
    this.hudDirty = true;
    this.emitHud(true);
  }

  requestPrecisionAndResume(): void {
    if (this.destroyed) return;
    if (!this.lockController.isSupported) {
      this.resume();
      this.callbacks.onNotice?.(
        'Pointer Lock is unavailable in this browser. The drill is continuing in cursor mode.',
        'warn',
      );
      return;
    }
    this.resumeAfterLock = true;
    this.lockController.request();
  }

  requestPrecision(): void {
    this.lockController.request();
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    cancelAnimationFrame(this.rafId);
    this.lockController.exit();
    this.lockController.destroy();
    this.renderer.destroy();
    document.removeEventListener('pointermove', this.handlePointerMove);
    document.removeEventListener('pointerdown', this.handlePointerDown);
    document.removeEventListener('keydown', this.handleKeyDown);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.canvas.removeEventListener('contextmenu', this.preventContextMenu);
  }

  private loop = (timestamp: number): void => {
    if (this.destroyed || this.completed) return;
    const deltaMs = Math.min(50, Math.max(0, timestamp - this.lastFrameMs));
    this.lastFrameMs = timestamp;

    if (!this.paused) {
      this.clock += deltaMs;
      this.update();
      this.pruneEffects();
    }

    if (this.destroyed || this.completed) return;

    this.render();
    if (this.hudDirty || this.clock - this.lastHudAt >= HUD_INTERVAL_MS) {
      this.emitHud(false);
    }

    if (!this.destroyed && !this.completed) {
      this.rafId = requestAnimationFrame(this.loop);
    }
  };

  private update(): void {
    if (this.mode === 'countdown') {
      if (this.clock >= this.plan.countdownMs) {
        this.mode = 'running';
        this.beginStage(0);
      }
      return;
    }
    if (this.mode !== 'running') return;

    const stage = this.plan.stages[this.stageIndex];
    if (!stage) return;

    if (this.stageMode === 'intro') {
      if (this.clock >= this.stageIntroEndsAt) {
        this.stageMode = 'active';
        this.beginTrial(stage);
      }
      return;
    }

    if (this.stageMode === 'between') {
      if (this.clock >= this.nextTrialAt) {
        if (this.stageTrialIndex >= stage.trialCount) {
          if (this.stageIndex + 1 >= this.plan.stages.length) {
            this.completeSession();
          } else {
            this.beginStage(this.stageIndex + 1);
          }
        } else {
          this.stageMode = 'active';
          this.beginTrial(stage);
        }
      }
      return;
    }

    this.updateActiveTrial(stage);
  }

  private beginStage(index: number): void {
    this.stageIndex = index;
    this.stageTrialIndex = 0;
    this.stageMode = 'intro';
    this.stageIntroEndsAt = this.clock + this.plan.stageIntroMs;
    this.activeFlick = null;
    this.activeTracking = null;
    this.currentFlickStage = null;
    this.currentTrackingStage = null;
    this.trackingPath = null;
    this.trail = [];
    this.hudDirty = true;
  }

  private beginTrial(stage: StagePlan): void {
    this.recorder.reset();
    this.targetSpawnedAt = 0;
    this.trialLockedAtSpawn = false;

    if (stage.kind === 'flick') {
      this.currentFlickStage = stage;
      this.currentTrackingStage = null;
      this.activeTracking = null;
      this.trackingPath = null;
      const radius = targetRadiusFor(stage, this.renderer.size);
      const width = this.renderer.size.width;
      const compact = width < 700;
      const sideInset = compact ? 40 : width < 1000 ? 270 : Math.max(330, width * 0.23);
      const target = chooseFlickTarget(
        width,
        this.renderer.size.height,
        this.cursor,
        radius,
        {
          minDistanceRatio: stage.distanceRatio.min,
          maxDistanceRatio: stage.distanceRatio.max,
          inset: {
            top: compact ? 300 : 92,
            right: sideInset,
            bottom: compact ? 72 : 76,
            left: sideInset,
          },
        },
        this.rng,
      );
      this.activeFlick = new FlickTrial({
        target,
        radius,
        scheduledSpawnAt: this.clock + stage.readyDelayMs,
        timeLimitMs: stage.timeLimitMs,
      });
    } else {
      this.currentTrackingStage = stage;
      this.currentFlickStage = null;
      this.activeFlick = null;
      this.trackingRadius = targetRadiusFor(stage, this.renderer.size);
      this.trackingPath = createTrackingPath(
        this.renderer.size.width,
        this.renderer.size.height,
        this.trackingRadius,
        this.rng,
      );
      this.activeTracking = new TrackingBout(
        this.clock + stage.readyDelayMs,
        stage.timeLimitMs,
      );
    }
    this.hudDirty = true;
  }

  private updateActiveTrial(stage: StagePlan): void {
    if (stage.kind === 'flick' && this.activeFlick) {
      const trial = this.activeFlick;
      const update = trial.update(this.clock, this.cursor);

      if (update.spawned) {
        this.targetSpawnedAt = trial.spawnTime ?? this.clock;
        this.trialLockedAtSpawn = this.lockController.isLocked;
        this.recorder.sample(this.makeSample('spawn'));
        this.recorder.event({
          t: this.clock,
          type: 'target-spawn',
          targetX: trial.target.x,
          targetY: trial.target.y,
        });
        this.hudDirty = true;
      }

      if (update.timedOut) {
        this.recorder.event({
          t: this.clock,
          type: 'timeout',
          targetX: trial.target.x,
          targetY: trial.target.y,
        });
        this.addEffect('timeout', trial.target.x, trial.target.y, trial.radius);
        this.finishFlickTrial('timeout', null);
        return;
      }
    } else if (stage.kind === 'tracking' && this.activeTracking && this.trackingPath) {
      const bout = this.activeTracking;
      const update = bout.update(this.clock);

      if (update.started && bout.spawnTime !== null) {
        this.targetSpawnedAt = bout.spawnTime;
        this.trialLockedAtSpawn = this.lockController.isLocked;
        this.recorder.sample(this.makeSample('spawn'));
        this.hudDirty = true;
      }

      if (bout.spawnTime !== null) {
        const point = trackingPointAt(this.trackingPath, this.clock - bout.spawnTime);
        if (update.finished) {
          this.recorder.sample(this.makeSample('frame'));
          this.addEffect('hit', point.x, point.y, this.trackingRadius);
          this.finishTrackingTrial();
          return;
        }
        if (!this.lockController.isLocked) this.trialLockedAtSpawn = false;
        this.recorder.sample(this.makeSample('frame'));
        this.hudDirty = true;
      }
    }
  }

  private finishFlickTrial(outcome: 'hit' | 'miss' | 'timeout', click: ClickEvent | null): void {
    const trial = this.activeFlick;
    const stage = this.currentFlickStage;
    if (!trial || !stage || trial.spawnTime === null || trial.start === null) return;

    const endTime = this.clock;
    const base = this.recorder.buildTrialBase({
      id: `trial-${this.plan.id}-${this.trialSerial}`,
      kind: stage.flickKind,
      spawnTime: trial.spawnTime,
      endTime,
      targetRadiusPx: trial.radius,
      canvasWidthPx: this.renderer.size.width,
      canvasHeightPx: this.renderer.size.height,
      start: trial.start,
      pointerLocked: this.trialLockedAtSpawn,
    });
    const telemetry: FlickTrialTelemetry = {
      ...base,
      kind: stage.flickKind,
      target: trial.target,
      outcome,
      click,
      hit: outcome === 'hit',
    };
    const metrics = analyzeFlickTrial(telemetry);
    const record: TrialRecord = {
      id: base.id,
      kind: stage.flickKind,
      outcome,
      metrics,
    };
    this.trialMetrics.push(metrics);
    this.trialRecords.push(record);
    this.lastTrial = record;
    this.shots += 1;
    if (outcome === 'hit') {
      this.hits += 1;
      this.addEffect('hit', trial.target.x, trial.target.y, trial.radius);
    } else if (click) {
      this.addEffect('miss', click.x, click.y, trial.radius);
    }

    this.activeFlick = null;
    this.currentFlickStage = null;
    this.stageTrialIndex += 1;
    this.trialSerial += 1;
    this.recorder.reset();
    this.stageMode = 'between';
    this.nextTrialAt =
      this.clock + (this.stageTrialIndex >= stage.trialCount ? 860 : stage.interTrialMs);
    this.hudDirty = true;
  }

  private finishTrackingTrial(): void {
    const bout = this.activeTracking;
    const stage = this.currentTrackingStage;
    const path = this.trackingPath;
    if (!bout || !stage || !path || bout.spawnTime === null) return;

    const endTime = this.clock;
    const base = this.recorder.buildTrialBase({
      id: `trial-${this.plan.id}-${this.trialSerial}`,
      kind: 'tracking',
      spawnTime: bout.spawnTime,
      endTime,
      targetRadiusPx: this.trackingRadius,
      canvasWidthPx: this.renderer.size.width,
      canvasHeightPx: this.renderer.size.height,
      start: { x: 0, y: 0 },
      pointerLocked: this.trialLockedAtSpawn,
    });
    const startPoint = trackingPointAt(path, 0);
    const telemetry: TrackingTrialTelemetry = {
      ...base,
      kind: 'tracking',
      start: startPoint,
      targetStart: startPoint,
      completed: true,
    };
    const metrics = analyzeTrackingTrial(telemetry);
    if (metrics !== null) {
      const record: TrialRecord = {
        id: base.id,
        kind: 'tracking',
        outcome: 'completed',
        metrics,
      };
      this.trialMetrics.push(metrics);
      this.trialRecords.push(record);
      this.lastTrial = record;
    }

    this.activeTracking = null;
    this.currentTrackingStage = null;
    this.trackingPath = null;
    this.stageTrialIndex += 1;
    this.trialSerial += 1;
    this.recorder.reset();
    this.stageMode = 'between';
    this.nextTrialAt =
      this.clock + (this.stageTrialIndex >= stage.trialCount ? 900 : stage.interTrialMs);
    this.hudDirty = true;
  }

  private completeSession(): void {
    if (this.mode === 'complete') return;
    this.mode = 'complete';
    this.completed = true;
    this.activeFlick = null;
    this.activeTracking = null;
    this.trackingPath = null;
    const metrics = analyzeSession(this.trialMetrics, {
      preset: this.preset,
      dpi: this.baseline.dpi,
    });
    const lockedTrials = this.trialRecords.filter(
      (record) => record.metrics.pointerLocked,
    ).length;
    const pointerLockedShare =
      this.trialRecords.length > 0 ? lockedTrials / this.trialRecords.length : 0;
    const result: DrillResult = {
      plan: this.plan,
      startedAt: this.startedAtIso,
      completedAt: new Date().toISOString(),
      durationMs: this.clock,
      trials: [...this.trialRecords],
      metrics,
      pointerLockedShare,
      mode: this.plan.mode,
    };
    this.lockController.exit();
    this.emitHud(true);
    this.callbacks.onComplete(result);
  }

  private makeSample(source: TelemetrySample['source']): TelemetrySample {
    const target = this.activeTargetAt(this.clock);
    return {
      t: this.clock,
      x: this.cursor.x,
      y: this.cursor.y,
      targetX: target?.x ?? null,
      targetY: target?.y ?? null,
      targetRadius: target?.radius ?? null,
      rawDx: 0,
      rawDy: 0,
      locked: this.lockController.isLocked,
      source,
    };
  }

  private activeTargetAt(clock: number): { x: number; y: number; radius: number } | null {
    if (this.activeFlick?.isVisible) {
      return {
        x: this.activeFlick.target.x,
        y: this.activeFlick.target.y,
        radius: this.activeFlick.radius,
      };
    }
    if (
      this.activeTracking?.spawnTime !== null &&
      this.activeTracking?.spawnTime !== undefined &&
      this.trackingPath
    ) {
      const point = trackingPointAt(this.trackingPath, clock - this.activeTracking.spawnTime);
      return { x: point.x, y: point.y, radius: this.trackingRadius };
    }
    return null;
  }

  private handlePointerMove = (event: PointerEvent): void => {
    if (this.destroyed || this.mode === 'complete' || this.paused) return;

    const locked = this.lockController.isLocked;
    const rect = this.canvas.getBoundingClientRect();
    const rawDx = Number.isFinite(event.movementX) ? event.movementX : 0;
    const rawDy = Number.isFinite(event.movementY) ? event.movementY : 0;
    let nextX: number;
    let nextY: number;

    if (locked) {
      nextX = this.cursor.x + rawDx * this.plan.simulationFactor;
      nextY = this.cursor.y + rawDy * this.plan.simulationFactor;
    } else {
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      if (x < 0 || y < 0 || x > rect.width || y > rect.height) return;
      nextX = x;
      nextY = y;
    }

    const width = this.renderer.size.width;
    const height = this.renderer.size.height;
    this.cursor = {
      x: clamp(nextX, 10, Math.max(11, width - 10)),
      y: clamp(nextY, 10, Math.max(11, height - 10)),
    };

    if (Math.abs(rawDx) > 0.05 || Math.abs(rawDy) > 0.05 || !locked) {
      this.trail.push({ x: this.cursor.x, y: this.cursor.y, t: this.clock });
      if (this.trail.length > 26) this.trail.shift();
    }

    if (!locked) this.trialLockedAtSpawn = false;
    if (this.stageMode !== 'active') return;
    const activeTarget = this.activeTargetAt(this.clock);
    if (!activeTarget) return;
    this.recorder.sample({
      t: this.clock,
      x: this.cursor.x,
      y: this.cursor.y,
      targetX: activeTarget.x,
      targetY: activeTarget.y,
      targetRadius: activeTarget.radius,
      rawDx,
      rawDy,
      locked,
      source: 'pointer',
    });
  };

  private handlePointerDown = (event: PointerEvent): void => {
    if (event.button !== 0) return;
    if (this.destroyed || this.mode !== 'running' || this.paused) return;
    if (this.stageMode !== 'active' || !this.activeFlick?.isVisible) return;
    if (!this.lockController.isLocked && event.target !== this.canvas) return;

    event.preventDefault();
    if (!this.lockController.isLocked) this.trialLockedAtSpawn = false;
    const trial = this.activeFlick;
    const clickPoint = { ...this.cursor };
    const targetDistancePx = Math.hypot(
      clickPoint.x - trial.target.x,
      clickPoint.y - trial.target.y,
    );
    const click: ClickEvent = {
      t: this.clock,
      x: clickPoint.x,
      y: clickPoint.y,
      targetDistancePx,
    };
    this.recorder.sample(this.makeSample('click'));
    this.recorder.event({
      t: this.clock,
      type: 'click',
      x: clickPoint.x,
      y: clickPoint.y,
      targetX: trial.target.x,
      targetY: trial.target.y,
    });

    const result = trial.click(clickPoint);
    if (!result) return;
    this.recorder.event({
      t: this.clock,
      type: result.hit ? 'hit' : 'miss',
      x: clickPoint.x,
      y: clickPoint.y,
      targetX: trial.target.x,
      targetY: trial.target.y,
    });
    this.finishFlickTrial(result.outcome, click);
  };

  private handleKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape') return;
    if (this.mode !== 'running' && this.mode !== 'countdown') return;
    if (this.paused) return;
    if (!this.lockController.isLocked) {
      this.pause('user');
    }
  };

  private handleVisibilityChange = (): void => {
    if (document.hidden && !this.paused && this.mode !== 'complete') {
      this.pause('hidden');
    }
  };

  private handleLockChange(state: PointerLockState, locked: boolean): void {
    if (locked) {
      this.hasBeenLocked = true;
      if (this.resumeAfterLock && this.paused) {
        this.resumeAfterLock = false;
        this.resume();
      }
    } else if (
      this.hasBeenLocked &&
      !this.paused &&
      this.mode !== 'complete' &&
      !this.destroyed
    ) {
      this.pause('pointer-lock');
    }
    this.hudDirty = true;
    this.emitHud(true);

    if (state === 'unsupported') {
      this.callbacks.onNotice?.(
        'Pointer Lock is not supported here. AimFixer is using cursor mode.',
        'warn',
      );
    }
  }

  private handleLockError(message: string): void {
    this.resumeAfterLock = false;
    this.callbacks.onNotice?.(message, 'warn');
    if (this.paused) this.resume();
    this.hudDirty = true;
    this.emitHud(true);
  }

  private addEffect(
    type: AimEffect['type'],
    x: number,
    y: number,
    radius: number,
  ): void {
    this.effects.push({ type, x, y, radius, startedAt: this.clock });
  }

  private pruneEffects(): void {
    this.effects = this.effects.filter((effect) => this.clock - effect.startedAt < 1500);
    this.trail = this.trail.filter((point) => this.clock - point.t < 200);
  }

  private render(): void {
    const stage = this.plan.stages[this.stageIndex] ?? null;
    const target = this.buildRenderTarget(stage);
    const trailPoints =
      stage?.kind === 'tracking' &&
      this.activeTracking?.spawnTime !== null &&
      this.activeTracking?.spawnTime !== undefined &&
      this.trackingPath
        ? trackingTrail(this.trackingPath, this.clock - this.activeTracking.spawnTime)
        : [];
    this.renderer.draw({
      clock: this.clock,
      cursor: this.cursor,
      target,
      effects: this.effects,
      trail: this.trail,
      trackingTrail: trailPoints,
      pointerLocked: this.lockController.isLocked,
      paused: this.paused,
    });
  }

  private buildRenderTarget(stage: StagePlan | null): RenderTarget | null {
    if (!stage || this.stageMode !== 'active') return null;
    if (
      stage.kind === 'flick' &&
      this.activeFlick?.isVisible &&
      this.activeFlick.spawnTime !== null
    ) {
      return {
        x: this.activeFlick.target.x,
        y: this.activeFlick.target.y,
        radius: this.activeFlick.radius,
        kind: stage.flickKind,
        spawnedAt: this.targetSpawnedAt,
        remainingRatio: this.activeFlick.remainingRatioAt(this.clock),
      };
    }
    if (
      this.activeTracking?.spawnTime !== null &&
      this.activeTracking?.spawnTime !== undefined &&
      this.trackingPath
    ) {
      const point = trackingPointAt(this.trackingPath, this.clock - this.activeTracking.spawnTime);
      return {
        x: point.x,
        y: point.y,
        radius: this.trackingRadius,
        kind: 'tracking',
        spawnedAt: this.targetSpawnedAt,
        remainingRatio: 1,
      };
    }
    return null;
  }

  private emitHud(force: boolean): void {
    if (!force && this.clock - this.lastHudAt < HUD_INTERVAL_MS) return;
    this.lastHudAt = this.clock;
    this.hudDirty = false;

    const stage = this.plan.stages[this.stageIndex] ?? null;
    const totalTrials = this.plan.stages.reduce((sum, item) => sum + item.trialCount, 0);
    const completedBefore = this.plan.stages
      .slice(0, this.stageIndex)
      .reduce((sum, item) => sum + item.trialCount, 0);
    const trialNumber =
      this.stageMode === 'active'
        ? Math.min(stage?.trialCount ?? 0, this.stageTrialIndex + 1)
        : this.stageTrialIndex;
    const precisionMode: PrecisionMode = this.lockController.isLocked
      ? 'locked'
      : this.lockController.status === 'pending'
        ? 'pending'
        : 'cursor';
    const targetVisible =
      Boolean(this.activeFlick?.isVisible) ||
      (this.activeTracking?.spawnTime !== null &&
        this.activeTracking?.spawnTime !== undefined);

    this.callbacks.onHud({
      phase: this.resolveHudPhase(),
      stageIndex: this.stageIndex,
      stageCount: this.plan.stages.length,
      stageTitle: stage?.title ?? '',
      stageShortTitle: stage?.shortTitle ?? '',
      stageInstruction: stage?.instruction ?? '',
      stageKind: stage?.kind ?? null,
      trialNumber,
      trialCount: stage?.trialCount ?? 0,
      completedTrials: completedBefore + this.stageTrialIndex,
      totalTrials,
      elapsedMs: this.clock,
      estimatedTotalMs: this.plan.estimatedSeconds * 1000,
      countdownRemainingMs: Math.max(0, this.plan.countdownMs - this.clock),
      stageIntroRemainingMs: Math.max(0, this.stageIntroEndsAt - this.clock),
      hits: this.hits,
      shots: this.shots,
      lastTrial: this.lastTrial,
      precisionMode,
      pointerLockState: this.lockController.status,
      pausedReason: this.pauseReason,
      targetVisible,
      trackingProgress:
        this.activeTracking?.spawnTime !== null &&
        this.activeTracking?.spawnTime !== undefined &&
        this.currentTrackingStage
          ? clamp(
              (this.clock - this.activeTracking.spawnTime) /
                this.currentTrackingStage.timeLimitMs,
              0,
              1,
            )
          : null,
      simulationFactor: this.plan.simulationFactor,
    });
  }

  private resolveHudPhase(): HudPhase {
    if (this.paused) return 'paused';
    if (this.mode === 'countdown') return 'countdown';
    if (this.mode === 'complete') return 'complete';
    if (this.stageMode === 'intro') return 'stage-intro';
    if (this.stageMode === 'between') return 'between';
    if (this.activeFlick?.phase === 'waiting') return 'waiting';
    if (this.activeTracking && this.activeTracking.spawnTime === null) return 'waiting';
    return 'active';
  }

  private preventContextMenu = (event: Event): void => {
    event.preventDefault();
  };
}



function targetRadiusFor(stage: StagePlan, size: { width: number; height: number }): number {
  const minDimension = Math.min(size.width, size.height);
  return Math.round(
    clamp(minDimension * stage.radiusRatio, stage.radiusMinPx, stage.radiusMaxPx),
  );
}

export function describePauseReason(reason: PauseReason | null): string {
  if (reason === 'pointer-lock') {
    return 'Precision mode was released. Your run is paused so the measurement stays clean.';
  }
  if (reason === 'hidden') {
    return 'The tab lost focus. Your run is paused.';
  }
  return 'Your run is paused.';
}

export type { TargetVisualKind };
