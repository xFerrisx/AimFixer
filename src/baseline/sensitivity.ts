import { getPreset } from './presets';
import type { BandPosition, BaselineDerived, BaselineSettings, GamePreset } from './types';

/** 360° / (DPI × sens × deg-per-count) inches, converted to centimetres. */
export function calculateCm360(
  preset: GamePreset,
  sensitivity: number,
  dpi: number,
): number {
  const safeSensitivity = Math.max(0.0001, sensitivity);
  const safeDpi = Math.max(1, dpi);
  return (360 * 2.54) / (safeDpi * safeSensitivity * preset.yawDegPerCount);
}

/** The inverse of calculateCm360. Useful for showing "34 cm/360 ≈ 0.48 sens". */
export function sensitivityForCm360(
  preset: GamePreset,
  dpi: number,
  targetCm360: number,
): number {
  const safeDpi = Math.max(1, dpi);
  const safeTarget = Math.max(1, targetCm360);
  return 360 * 2.54 / (safeDpi * preset.yawDegPerCount * safeTarget);
}

export function deriveBaseline(baseline: BaselineSettings): BaselineDerived {
  const preset = getPreset(baseline.gameId);
  const sensitivity = clamp(baseline.sensitivity, 0.0001, 1000);
  const dpi = clamp(baseline.dpi, 50, 64000);
  const cm360 = calculateCm360(preset, sensitivity, dpi);
  const band = preset.comfortBandCm360;
  let bandPosition: BandPosition = 'within';
  if (cm360 < band.min) bandPosition = 'below';
  if (cm360 > band.max) bandPosition = 'above';

  return {
    preset,
    eDpi: Math.round(dpi * sensitivity),
    cm360,
    degreesPerCount: sensitivity * preset.yawDegPerCount,
    usablePadCm: Math.max(0, baseline.mousepadWidthCm - 6),
    fullTurnSwipes: baseline.mousepadWidthCm > 0 ? cm360 / Math.max(1, baseline.mousepadWidthCm - 6) : 0,
    presetBand: band,
    bandPosition,
    sensitivityForBandMidpoint: sensitivityForCm360(preset, dpi, (band.min + band.max) / 2),
  };
}

/** A conservative on-screen nudge derived from a percentage, never more than ±10%. */
export function applyNudge(sensitivity: number, nudgePct: number): number {
  const capped = clamp(nudgePct, -10, 10);
  return sensitivity * (1 + capped / 100);
}

export function describeBandPosition(position: BandPosition): string {
  if (position === 'below') return 'quicker than the broad preset band';
  if (position === 'above') return 'slower than the broad preset band';
  return 'inside the broad preset band';
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
