import type {
  MetricComparison,
  SessionMetrics,
  TweakComparison,
} from './types';
import { round } from './utils';

interface ComparisonSpec {
  key: string;
  label: string;
  unit: MetricComparison['unit'];
  betterWhen: MetricComparison['betterWhen'];
  threshold: number;
  value: (metrics: SessionMetrics) => number | null;
}

const SPECS: readonly ComparisonSpec[] = [
  {
    key: 'score',
    label: 'AimFixer Index',
    unit: 'score',
    betterWhen: 'higher',
    threshold: 3,
    value: (metrics) => metrics.score,
  },
  {
    key: 'accuracy',
    label: 'Flick accuracy',
    unit: 'pct',
    betterWhen: 'higher',
    threshold: 3,
    value: (metrics) => metrics.accuracyPct,
  },
  {
    key: 'initialError',
    label: 'First-flick error',
    unit: 'px',
    betterWhen: 'lower',
    threshold: 4,
    value: (metrics) => metrics.medianInitialErrorPx,
  },
  {
    key: 'timeToHit',
    label: 'Time to hit',
    unit: 'ms',
    betterWhen: 'lower',
    threshold: 25,
    value: (metrics) => metrics.medianTimeToHitMs,
  },
  {
    key: 'overshoot',
    label: 'Overshoot bias',
    unit: 'px',
    betterWhen: 'lower',
    threshold: 5,
    value: (metrics) => Math.abs(metrics.meanSignedOvershootPx),
  },
  {
    key: 'corrections',
    label: 'Micro-corrections',
    unit: 'count',
    betterWhen: 'lower',
    threshold: 0.75,
    value: (metrics) => metrics.meanMicroCorrections,
  },
  {
    key: 'trackingError',
    label: 'Tracking error',
    unit: 'px',
    betterWhen: 'lower',
    threshold: 3,
    value: (metrics) => metrics.tracking?.meanErrorPx ?? null,
  },
  {
    key: 'trackingOnTarget',
    label: 'Time on target',
    unit: 'pct',
    betterWhen: 'higher',
    threshold: 4,
    value: (metrics) => metrics.tracking?.onTargetPct ?? null,
  },
  {
    key: 'lag',
    label: 'Tracking lag',
    unit: 'ms',
    betterWhen: 'lower',
    threshold: 20,
    value: (metrics) => metrics.tracking?.lagMs ?? null,
  },
];

/**
 * Compare an A/B tweak test. The verdict stays conservative: a couple of tiny
 * changes are called inconclusive, and a fast small sample is never proof.
 */
export function compareTweakSessions(
  before: SessionMetrics,
  after: SessionMetrics,
  nudgePct: number,
): TweakComparison {
  const comparisons: MetricComparison[] = [];

  for (const spec of SPECS) {
    const beforeValue = spec.value(before);
    const afterValue = spec.value(after);
    if (beforeValue === null || afterValue === null) continue;

    const delta = afterValue - beforeValue;
    const deltaPct =
      Math.abs(beforeValue) > 0.0001 ? (delta / Math.abs(beforeValue)) * 100 : null;
    const meaningful = Math.abs(delta) >= spec.threshold;
    let status: MetricComparison['status'] = 'flat';
    if (meaningful) {
      const improved =
        spec.betterWhen === 'higher' ? delta > 0 : delta < 0;
      status = improved ? 'better' : 'worse';
    }

    comparisons.push({
      key: spec.key,
      label: spec.label,
      before: round(beforeValue, 1),
      after: round(afterValue, 1),
      delta: round(delta, 1),
      deltaPct: deltaPct === null ? null : round(deltaPct, 1),
      betterWhen: spec.betterWhen,
      meaningful,
      unit: spec.unit,
      status,
    });
  }

  const meaningful = comparisons.filter((comparison) => comparison.meaningful);
  const better = meaningful.filter((comparison) => comparison.status === 'better');
  const worse = meaningful.filter((comparison) => comparison.status === 'worse');
  const scoreDelta = round(after.score - before.score, 1);
  const directionLabel = nudgePct < 0 ? `−${Math.abs(nudgePct)}%` : `+${nudgePct}%`;

  let verdict: TweakComparison['verdict'];
  if (meaningful.length < 2) {
    verdict = 'inconclusive';
  } else if (scoreDelta <= -4 || (worse.length >= 2 && better.length === 0)) {
    verdict = 'worse';
  } else if (better.length >= 2 && worse.length === 0 && scoreDelta >= 0) {
    verdict = 'improved';
  } else if (better.length > worse.length) {
    verdict = 'mixed';
  } else if (worse.length > better.length) {
    verdict = 'worse';
  } else {
    verdict = 'inconclusive';
  }

  const summary =
    verdict === 'improved'
      ? `The ${directionLabel} tweak improved ${better.length} of ${comparisons.length} tracked metrics with no meaningful regressions in this short block. Treat it as a promising candidate, not proof.`
      : verdict === 'worse'
        ? `The ${directionLabel} tweak produced more regressions than gains (${worse.length} worse, ${better.length} better). Revert it for now and prioritize consistency.`
        : verdict === 'mixed'
          ? `The ${directionLabel} tweak helped ${better.length} metrics and hurt ${worse.length}. That is a trade-off, not a clear win; base the decision on the goals that matter for your game.`
          : `This A/B block was too short or too noisy to separate the ${directionLabel} tweak from run-to-run variance. Do not keep a change on this evidence alone.`;

  return {
    verdict,
    headline:
      verdict === 'improved'
        ? 'Promising — worth a longer test.'
        : verdict === 'worse'
          ? 'No — revert this tweak.'
          : verdict === 'mixed'
            ? 'Mixed signal. Do not force it.'
            : 'Inconclusive. Keep your baseline.',
    summary,
    scoreDelta,
    comparisons,
    caveats: [
      'Each block is a short sample; order, warm-up, and fatigue can account for several percentage points.',
      'Simulated in-browser sensitivity changes cursor travel per pointer delta. It cannot reproduce your game engine, FOV, acceleration, or frame pacing exactly.',
      'Keep a tweak only if it repeats across 2–3 sessions in your actual game.',
    ],
  };
}
