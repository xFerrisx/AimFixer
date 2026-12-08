export interface Point {
  x: number;
  y: number;
}

export interface TargetSnapshot {
  id: number;
  x: number;
  y: number;
  radius: number;
  visible: boolean;
}

/** One timestamped observation in the game's pause-aware clock (milliseconds). */
export interface TelemetrySample {
  t: number;
  x: number;
  y: number;
  targetX: number | null;
  targetY: number | null;
  targetRadius: number | null;
  /** Raw pointer delta for pointer-move samples; 0 for render samples. */
  rawDx: number;
  rawDy: number;
  locked: boolean;
  source: 'pointer' | 'frame' | 'spawn' | 'click';
}

export type TelemetryEventType =
  | 'target-spawn'
  | 'click'
  | 'hit'
  | 'miss'
  | 'timeout'
  | 'stage-start'
  | 'stage-end'
  | 'pause'
  | 'resume'
  | 'lock-change';

export interface TelemetryEvent {
  t: number;
  type: TelemetryEventType;
  x?: number;
  y?: number;
  targetX?: number;
  targetY?: number;
  targetId?: number;
  meta?: Record<string, string | number | boolean>;
}

export interface ClickEvent {
  t: number;
  x: number;
  y: number;
  targetDistancePx: number | null;
}

export type FlickOutcome = 'hit' | 'miss' | 'timeout';

export interface TrialTelemetryBase {
  id: string;
  kind: 'short-flick' | 'wide-flick' | 'tracking';
  spawnTime: number;
  endTime: number;
  targetRadiusPx: number;
  canvasWidthPx: number;
  canvasHeightPx: number;
  start: Point;
  samples: TelemetrySample[];
  events: TelemetryEvent[];
  pointerLocked: boolean;
}

export interface FlickTrialTelemetry extends TrialTelemetryBase {
  kind: 'short-flick' | 'wide-flick';
  target: Point;
  outcome: FlickOutcome;
  click: ClickEvent | null;
  /** Whether the click landed inside the target. */
  hit: boolean;
}

export interface TrackingTrialTelemetry extends TrialTelemetryBase {
  kind: 'tracking';
  targetStart: Point;
  completed: boolean;
}

export type TrialTelemetry = FlickTrialTelemetry | TrackingTrialTelemetry;
