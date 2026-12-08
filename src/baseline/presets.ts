import type { BaselineSettings, GamePreset } from './types';

/**
 * Sensitivity multipliers are common community reference values and can change
 * with game patches / FOV settings. They are used for communication and broad
 * ranges only, never as a claim of a mathematically perfect sensitivity.
 */
export const GAME_PRESETS: readonly GamePreset[] = [
  {
    id: 'valorant',
    name: 'Valorant',
    shortName: 'VAL',
    yawDegPerCount: 0.07,
    fovDeg: 103,
    comfortBandCm360: { min: 30, max: 50 },
    defaultSensitivity: 0.4,
    sensitivityStep: 0.001,
    sensitivityUnit: 'in-game sens',
  },
  {
    id: 'cs2',
    name: 'Counter-Strike 2',
    shortName: 'CS2',
    yawDegPerCount: 0.022,
    fovDeg: 106,
    comfortBandCm360: { min: 38, max: 60 },
    defaultSensitivity: 1,
    sensitivityStep: 0.01,
    sensitivityUnit: 'in-game sens',
  },
  {
    id: 'apex',
    name: 'Apex Legends',
    shortName: 'APEX',
    yawDegPerCount: 0.022,
    fovDeg: 110,
    comfortBandCm360: { min: 25, max: 45 },
    defaultSensitivity: 1.5,
    sensitivityStep: 0.1,
    sensitivityUnit: 'in-game sens',
  },
  {
    id: 'overwatch',
    name: 'Overwatch 2',
    shortName: 'OW2',
    yawDegPerCount: 0.0066,
    fovDeg: 103,
    comfortBandCm360: { min: 20, max: 38 },
    defaultSensitivity: 5,
    sensitivityStep: 0.1,
    sensitivityUnit: 'in-game sens',
  },
  {
    id: 'custom',
    name: 'Other / custom',
    shortName: 'CUSTOM',
    yawDegPerCount: 0.022,
    fovDeg: 103,
    comfortBandCm360: { min: 25, max: 55 },
    defaultSensitivity: 1,
    sensitivityStep: 0.01,
    sensitivityUnit: 'in-game sens',
  },
] as const;

export const DEFAULT_BASELINE: BaselineSettings = {
  gameId: 'valorant',
  sensitivity: 0.4,
  dpi: 800,
  mousepadWidthCm: 45,
  updatedAt: new Date(0).toISOString(),
};

export function getPreset(gameId: string): GamePreset {
  return GAME_PRESETS.find((preset) => preset.id === gameId) ?? GAME_PRESETS[0]!;
}
