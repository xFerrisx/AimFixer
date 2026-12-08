import type { GamePreset } from '../baseline/types';
import { applyNudge, calculateCm360 } from '../baseline/sensitivity';
import type { FlickTrialMetrics } from '../metrics/types';
import { clamp, mean, round } from '../metrics/utils';
import type {
  AdvisorDirection,
  AdvisorEvidence,
  AdvisorInput,
  AdvisorResult,
  SensitivityComfortBand,
} from './types';

const MAX_NUDGE_PCT = 8;
const MIN_SAMPLE = 6;

/**
 * Conservative, rule-based advice from behavioral evidence.
 *
 * The engine deliberately holds when the signal is weak, mixed, or noisy. It
 * only nudges when overshoot/undershoot and correction behavior point the same
 * way, and even then caps the suggestion at ±8%.
 */
export function recommendSensitivity(input: AdvisorInput): AdvisorResult {
  const { baseline, preset, metrics, flicks } = input;
  // A timeout has no committed click, so its "undershoot" is really just the
  // distance from wherever the cursor was sitting. Never let passive timeouts
  // steer a sensitivity recommendation.
  const committedFlicks = flicks.filter((flick) => flick.timeToClickMs !== null);
  const wide = committedFlicks.filter((flick) => flick.kind === 'wide-flick');
  const analysisSet = wide.length >= 4 ? wide : committedFlicks;
  const evidence = buildEvidence(analysisSet, metrics);
  const currentCm360 = calculateCm360(preset, baseline.sensitivity, baseline.dpi);
  const band = buildComfortBand(
    currentCm360,
    metrics.measuredCm360,
    preset.comfortBandCm360,
    preset.name,
  );
  const confidence = assessConfidence(evidence);
  const accuracy = metrics.accuracyPct;
  const accuracyIsWorking =
    accuracy >= 90 &&
    evidence.meanMicroCorrections <= 1 &&
    Math.abs(evidence.meanSignedOvershootRatio) <= 0.4;

  if (metrics.stability.isHighVariance || evidence.sampleSize < MIN_SAMPLE) {
    return hold({
      input,
      evidence,
      band,
      currentCm360,
      confidence: 'low',
      headline:
        evidence.sampleSize < MIN_SAMPLE
          ? 'Hold your sens. Collect more data.'
          : 'Hold your sens. Build consistency first.',
      summary:
        evidence.sampleSize < MIN_SAMPLE
          ? `${evidence.sampleSize === 0 ? 'No flicks with a committed click survived' : `Only ${evidence.sampleSize} flicks with a committed click survived`} this run. Passive timeouts cannot tell AimFixer whether to raise or lower sensitivity, so it is holding.`
          : 'Your results varied too much from target to target to separate a sensitivity problem from a consistency problem. Keep the current sens and collect another clean run.',
      reasons: buildHoldReasons(input, evidence, accuracyIsWorking),
    });
  }

  if (accuracyIsWorking) {
    return hold({
      input,
      evidence,
      band,
      currentCm360,
      confidence,
      headline: 'This sensitivity is working. Hold it.',
      summary: `You hit ${formatPct(accuracy)} of flicks with little correction and a centred first flick. Changing sensitivity would be chasing noise, not fixing a problem.`,
      reasons: [
        `Accuracy was ${formatPct(accuracy)} across ${evidence.sampleSize} flicks.`,
        `Mean first-flick error was ${formatRatio(evidence.medianInitialErrorRatio)} target radii, with ${formatNumber(evidence.meanMicroCorrections, 1)} correction reversals per flick near the target.`,
        'When the current motion is already repeatable, the highest-value practice is more reps, not a new sens.',
      ],
    });
  }

  const overshootSignal =
    evidence.overshootRatePct >= 50 &&
    evidence.meanSignedOvershootRatio > 0.15 &&
    evidence.overshootRatePct > evidence.undershootRatePct + 10;
  const undershootSignal =
    evidence.undershootRatePct >= 50 &&
    evidence.meanSignedOvershootRatio < -0.15 &&
    evidence.undershootRatePct > evidence.overshootRatePct + 10;

  if (!overshootSignal && !undershootSignal) {
    return hold({
      input,
      evidence,
      band,
      currentCm360,
      confidence,
      headline: 'Hold & practice consistency.',
      summary:
        'Overshoot and undershoot did not consistently point in one direction. The evidence does not support a meaningful sensitivity change, so the safer move is to keep your sens and build repeatability.',
      reasons: buildHoldReasons(input, evidence, accuracyIsWorking),
    });
  }

  if (confidence === 'low') {
    return hold({
      input,
      evidence,
      band,
      currentCm360,
      confidence: 'low',
      headline: 'Hold & collect a cleaner sample.',
      summary:
        'There is a directional hint, but the sample is too noisy to recommend a change with confidence. Keep the current sens for now.',
      reasons: buildHoldReasons(input, evidence, accuracyIsWorking),
    });
  }

  const direction: AdvisorDirection = overshootSignal ? 'decrease' : 'increase';
  const intensity = clamp(Math.abs(evidence.meanSignedOvershootRatio), 0, 2.5);
  let magnitude = Math.round(clamp(3 + intensity * 2.2, 3, MAX_NUDGE_PCT));
  if (direction === 'decrease' && evidence.meanMicroCorrections >= 2) {
    magnitude = Math.min(MAX_NUDGE_PCT, magnitude + 1);
  }
  if (direction === 'increase' && band.position === 'above' && currentCm360 > band.maxCm360 * 1.2) {
    magnitude = Math.min(MAX_NUDGE_PCT, magnitude + 1);
  }
  if (direction === 'decrease' && band.position === 'below' && currentCm360 < band.minCm360 * 0.8) {
    magnitude = Math.min(MAX_NUDGE_PCT, magnitude + 1);
  }
  const nudgePct = direction === 'decrease' ? -magnitude : magnitude;
  const targetSensitivity = applyNudge(baseline.sensitivity, nudgePct);
  const targetCm360 = calculateCm360(preset, targetSensitivity, baseline.dpi);

  return {
    direction,
    nudgePct,
    confidence,
    headline: `Test ${direction === 'decrease' ? 'lower' : 'higher'} sensitivity by ${magnitude}%.`,
    summary:
      direction === 'decrease'
        ? `Your flicks consistently finish past the target and need settling corrections. Try lowering ${preset.name} sensitivity by about ${magnitude}% (${formatSens(baseline.sensitivity, preset)} → ${formatSens(targetSensitivity, preset)}), then test it before committing.`
        : `Your flicks consistently stop short of the target. Try raising ${preset.name} sensitivity by about ${magnitude}% (${formatSens(baseline.sensitivity, preset)} → ${formatSens(targetSensitivity, preset)}), then test it before committing.`,
    reasons: buildDirectionalReasons({
      direction,
      evidence,
      band,
      preset,
      currentSensitivity: baseline.sensitivity,
      targetSensitivity,
      targetCm360,
      magnitude,
    }),
    caveats: baseCaveats(preset),
    targetSensitivity,
    targetCm360,
    comfortBand: band,
    evidence,
    heldForVariance: false,
  };
}

interface HoldOptions {
  input: AdvisorInput;
  evidence: AdvisorEvidence;
  band: SensitivityComfortBand;
  currentCm360: number;
  confidence: AdvisorResult['confidence'];
  headline: string;
  summary: string;
  reasons: string[];
}

function hold(options: HoldOptions): AdvisorResult {
  const { input, evidence, band, currentCm360 } = options;
  return {
    direction: 'hold',
    nudgePct: 0,
    confidence: options.confidence,
    headline: options.headline,
    summary: options.summary,
    reasons: options.reasons,
    caveats: baseCaveats(input.preset),
    targetSensitivity: input.baseline.sensitivity,
    targetCm360: currentCm360,
    comfortBand: band,
    evidence,
    heldForVariance:
      input.metrics.stability.isHighVariance || evidence.sampleSize < MIN_SAMPLE,
  };
}

function buildEvidence(
  flicks: readonly FlickTrialMetrics[],
  metrics: AdvisorInput['metrics'],
): AdvisorEvidence {
  const overshoot = flicks.filter((flick) => flick.signedOvershootRatio > 0.5).length;
  const undershoot = flicks.filter((flick) => flick.signedOvershootRatio < -0.5).length;
  const sampleSize = flicks.length;

  return {
    sampleSize,
    overshootRatePct: sampleSize > 0 ? round((overshoot / sampleSize) * 100, 0) : 0,
    undershootRatePct: sampleSize > 0 ? round((undershoot / sampleSize) * 100, 0) : 0,
    meanSignedOvershootRatio: round(
      mean(flicks.map((flick) => flick.signedOvershootRatio)) ?? 0,
      2,
    ),
    meanMicroCorrections: round(
      mean(flicks.map((flick) => flick.microCorrections)) ?? 0,
      2,
    ),
    consistencyCv: metrics.flickConsistencyCv,
    medianInitialErrorRatio: metrics.medianInitialErrorRatio,
  };
}

function assessConfidence(evidence: AdvisorEvidence): AdvisorResult['confidence'] {
  if (
    evidence.sampleSize >= 10 &&
    evidence.consistencyCv !== null &&
    evidence.consistencyCv < 0.4
  ) {
    return 'high';
  }
  if (
    evidence.sampleSize >= MIN_SAMPLE &&
    evidence.consistencyCv !== null &&
    evidence.consistencyCv < 0.55
  ) {
    return 'medium';
  }
  return 'low';
}

function buildComfortBand(
  currentCm360: number,
  measuredCm360: number | null,
  presetBand: { min: number; max: number },
  presetName: string,
): SensitivityComfortBand {
  const ratio = measuredCm360 === null ? null : measuredCm360 / Math.max(0.001, currentCm360);
  const measuredIsPlausible = ratio !== null && ratio >= 0.5 && ratio <= 2;

  const min = measuredIsPlausible ? (measuredCm360 as number) * 0.88 : presetBand.min;
  const max = measuredIsPlausible ? (measuredCm360 as number) * 1.12 : presetBand.max;
  const position =
    currentCm360 < min ? 'below' : currentCm360 > max ? 'above' : 'within';

  return {
    minCm360: round(min, 1),
    maxCm360: round(max, 1),
    currentCm360: round(currentCm360, 1),
    measuredCm360: measuredCm360 === null ? null : round(measuredCm360, 1),
    basis: measuredIsPlausible ? 'calibration' : 'preset',
    position,
    note: measuredIsPlausible
      ? `Approximate band from your pointer-locked wide flicks (±12%). Browser pointer deltas are not guaranteed raw mouse counts, so treat this as a sanity check, not a measurement.`
      : `${presetName}'s broad starting range, shown because calibration did not produce a reliable pointer-lock estimate. It is not a target you must hit.`,
  };
}

function buildHoldReasons(
  input: AdvisorInput,
  evidence: AdvisorEvidence,
  accuracyIsWorking: boolean,
): string[] {
  const reasons: string[] = [];
  const metrics = input.metrics;
  const currentCm360 = calculateCm360(
    input.preset,
    input.baseline.sensitivity,
    input.baseline.dpi,
  );
  const observed =
    metrics.measuredCm360 === null
      ? ''
      : ` · observed ≈ ${formatNumber(metrics.measuredCm360, 0)} cm/360`;

  if (metrics.stability.isHighVariance && evidence.sampleSize >= MIN_SAMPLE) {
    reasons.push(
      `First-flick error varied widely across targets (${metrics.flickConsistencyCv === null ? 'no stable CV' : `CV ${formatPct(metrics.flickConsistencyCv * 100)}`}). A sens change would be guesswork.`,
    );
  }
  if (evidence.sampleSize < MIN_SAMPLE) {
    reasons.push(
      evidence.sampleSize === 0
        ? `No flicks with a committed click were available; AimFixer wants at least ${MIN_SAMPLE} before steering a change. Passive timeouts do not count.`
        : `Only ${evidence.sampleSize} flicks with a committed click were available; AimFixer wants at least ${MIN_SAMPLE} before steering a change.`,
    );
  }
  if (evidence.overshootRatePct >= 25 && evidence.undershootRatePct >= 25) {
    reasons.push(
      `Both overshoot (${formatPct(evidence.overshootRatePct)}) and undershoot (${formatPct(evidence.undershootRatePct)}) were common, which usually means inconsistency rather than a single wrong sens.`,
    );
  }
  if (accuracyIsWorking) {
    reasons.push(
      `You were already accurate (${formatPct(metrics.accuracyPct)}) with few corrective reversals, so there is no clear deficit to fix.`,
    );
  }
  if (metrics.tracking !== null && metrics.tracking.lagMs !== null && metrics.tracking.lagMs > 120) {
    reasons.push(
      `Estimated tracking lag was ${Math.round(metrics.tracking.lagMs)} ms. Lag can come from reaction time, frame pacing, or target speed — sensitivity alone will not fix it.`,
    );
  }
  if (reasons.length === 0) {
    reasons.push(
      'The run did not show a repeatable overshoot or undershoot bias large enough to justify a change.',
    );
    reasons.push(
      `Current baseline: ${formatSens(input.baseline.sensitivity, input.preset)} sens at ${Math.round(input.baseline.dpi)} DPI ≈ ${formatNumber(currentCm360, 0)} cm/360${observed}.`,
    );
  }
  return reasons;
}

interface DirectionalReasonInput {
  direction: AdvisorDirection;
  evidence: AdvisorEvidence;
  band: SensitivityComfortBand;
  preset: GamePreset;
  currentSensitivity: number;
  targetSensitivity: number;
  targetCm360: number;
  magnitude: number;
}

function buildDirectionalReasons(options: DirectionalReasonInput): string[] {
  const { direction, evidence, band, preset, currentSensitivity, targetSensitivity, targetCm360, magnitude } =
    options;
  const reasons = [
    direction === 'decrease'
      ? `${formatPct(evidence.overshootRatePct)} of your flicks finished more than half a target radius past the target (mean ${formatRatio(evidence.meanSignedOvershootRatio)} R).`
      : `${formatPct(evidence.undershootRatePct)} of your flicks stopped more than half a target radius short (mean ${formatRatio(evidence.meanSignedOvershootRatio)} R).`,
    direction === 'decrease'
      ? `You averaged ${formatNumber(evidence.meanMicroCorrections, 1)} direction reversals near the target, a sign of settling back after over-travel.`
      : `Corrective reversals were low (${formatNumber(evidence.meanMicroCorrections, 1)} per flick), so the shortfall looks like reach more than jitter.`,
    `A small change of ${magnitude}% is intentional: ${formatSens(currentSensitivity, preset)} → ${formatSens(targetSensitivity, preset)} in-game sens (≈ ${formatNumber(targetCm360, 0)} cm/360).`,
    `Your approximate comfort band is ${formatNumber(band.minCm360, 0)}–${formatNumber(band.maxCm360, 0)} cm/360 (${band.basis === 'calibration' ? 'from this calibration' : 'from the broad preset range'}).`,
  ];
  return reasons;
}

function baseCaveats(preset: GamePreset): string[] {
  return [
    `This is behavioral guidance, not a mathematically perfect ${preset.name} sensitivity. There is no single correct number.`,
    'Browser pointer deltas, FOV assumptions, and game updates make cm/360 and comfort bands approximate.',
    'Test one small change for 2–3 sessions before keeping it. Revert if it does not repeat.',
    'One run is a small sample. Warm-up, sleep, pad space, and frame rate can move these numbers as much as sens.',
  ];
}

function formatPct(value: number): string {
  return `${Math.round(value)}%`;
}

function formatRatio(value: number | null): string {
  if (value === null) return 'n/a';
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(2)}`;
}

function formatNumber(value: number, digits: number): string {
  return value.toFixed(digits);
}

function formatSens(value: number, preset: GamePreset): string {
  const digits = preset.sensitivityStep < 0.01 ? 3 : preset.sensitivityStep < 0.1 ? 2 : 1;
  return value.toFixed(digits);
}
