export interface GamePreset {
  id: string;
  name: string;
  shortName: string;
  /** Degrees of yaw per mouse count at in-game sensitivity 1. Approximate. */
  yawDegPerCount: number;
  /** Approximate horizontal field of view, used only for a rough comfort estimate. */
  fovDeg: number;
  /** A broad starting range, not a "correct" answer. */
  comfortBandCm360: { min: number; max: number };
  defaultSensitivity: number;
  sensitivityStep: number;
  sensitivityUnit: string;
}

export interface BaselineSettings {
  gameId: string;
  sensitivity: number;
  dpi: number;
  mousepadWidthCm: number;
  updatedAt: string;
}

export interface BaselineDerived {
  preset: GamePreset;
  eDpi: number;
  cm360: number;
  degreesPerCount: number;
  usablePadCm: number;
  fullTurnSwipes: number;
  presetBand: { min: number; max: number };
  bandPosition: 'below' | 'within' | 'above';
  /** Suggested in-game sensitivity if a target cm/360 were chosen. */
  sensitivityForBandMidpoint: number;
}

export type BandPosition = BaselineDerived['bandPosition'];
