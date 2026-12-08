import { describe, expect, it } from 'vitest';
import { getPreset } from './presets';
import {
  applyNudge,
  calculateCm360,
  deriveBaseline,
  sensitivityForCm360,
} from './sensitivity';

describe('sensitivity math', () => {
  it('calculates Valorant cm/360 from DPI and sens', () => {
    const preset = getPreset('valorant');
    expect(calculateCm360(preset, 0.4, 800)).toBeCloseTo(40.8, 1);
  });

  it('inverts the cm/360 calculation', () => {
    const preset = getPreset('cs2');
    const target = 45;
    const sensitivity = sensitivityForCm360(preset, 800, target);
    expect(calculateCm360(preset, sensitivity, 800)).toBeCloseTo(target, 5);
  });

  it('derives eDPI and phrase context without pretending to be exact', () => {
    const derived = deriveBaseline({
      gameId: 'valorant',
      sensitivity: 0.4,
      dpi: 800,
      mousepadWidthCm: 45,
      updatedAt: new Date(0).toISOString(),
    });
    expect(derived.eDpi).toBe(320);
    expect(derived.cm360).toBeCloseTo(40.8, 1);
    expect(derived.bandPosition).toBe('within');
    expect(derived.fullTurnSwipes).toBeGreaterThan(1);
  });

  it('caps a requested nudge at ten percent', () => {
    expect(applyNudge(1, 20)).toBe(1.1);
    expect(applyNudge(1, -20)).toBe(0.9);
    expect(applyNudge(1, 5)).toBe(1.05);
  });
});
