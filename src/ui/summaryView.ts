import { getPreset } from '../baseline/presets';
import { deriveBaseline } from '../baseline/sensitivity';
import type { AdvisorResult } from '../advisor/types';
import type {
  FlickKindSummary,
  MetricComparison,
  SessionMetrics,
  TweakComparison,
} from '../metrics/types';
import type { StoredSession } from '../storage/sessionTypes';
import {
  formatDateTime,
  formatDuration,
  formatMs,
  formatNumber,
  formatPct,
  formatPx,
  formatRadii,
  formatSens,
  formatSignedPct,
  sessionKindLabel,
} from './format';
import { icon } from './icons';
import {
  metricValue,
  renderBandGauge,
  renderFooter,
  renderHeader,
  scoreRing,
  sectionEyebrow,
} from './components';

export function renderSessionReport(session: StoredSession): string {
  const preset = getPreset(session.baseline.gameId);
  const derived = deriveBaseline(session.baseline);
  const metrics = session.metrics;
  const advisor = session.advisor;
  const isTweakBlock = session.kind === 'tweak-before' || session.kind === 'tweak-after';
  const pageTitle = advisor?.headline ?? (isTweakBlock ? 'A/B block complete.' : 'Session complete.');
  const lead =
    advisor?.summary ??
    (isTweakBlock
      ? 'This block is stored for the A/B comparison. Single-block numbers are not enough to judge a sensitivity change.'
      : 'The drill is saved. Check the breakdown below for the full read.');

  return `
    <div class="site-shell">
      ${renderHeader({ baseline: session.baseline, active: null })}
      <main class="report-main">
        <div class="report-topline">
          <button class="back-link" data-action="home">${icon('arrow')} Dashboard</button>
          <span class="report-type">${sessionKindLabel(session.kind)} · ${formatDateTime(session.completedAt)}</span>
        </div>

        <section class="report-hero">
          <div class="report-hero-copy">
            <p class="eyebrow"><span class="pulse-dot"></span>Run report / ${preset.shortName}</p>
            <h1>${escapeHtml(pageTitle)}</h1>
            <p class="report-lead">${escapeHtml(lead)}</p>
            <div class="report-actions">
              ${
                advisor && advisor.direction !== 'hold'
                  ? `<button class="btn btn-primary" data-action="open-tweak" data-nudge="${advisor.nudgePct}">${icon('spark')} Test this tweak</button>`
                  : `<button class="btn btn-primary" data-action="open-tweak">${icon('spark')} Run an A/B tweak</button>`
              }
              <button class="btn btn-ghost" data-action="start-calibration">${icon('target')} Calibrate again</button>
              <button class="btn btn-quiet" data-action="start-practice">Practice</button>
            </div>
          </div>
          <div class="score-panel">
            ${scoreRing(metrics.score, metrics.grade)}
            <div class="score-caption">
              <span>AimFixer Index</span>
              <p>${scoreNarrative(metrics)}</p>
            </div>
          </div>
        </section>

        <div class="report-grid">
          <div class="report-main-col">
            ${advisor ? renderAdvisorCard(advisor, session) : renderNoAdvisorCard()}

            <section class="report-section">
              <div class="report-section-head">
                ${sectionEyebrow('01', 'Measurements')}
                <span class="section-note">${metrics.flickTrialCount} flicks · ${metrics.trackingTrialCount} tracking ${metrics.trackingTrialCount === 1 ? 'bout' : 'bouts'}</span>
              </div>
              <div class="metric-grid">
                ${metricValue(formatPct(metrics.accuracyPct), 'Flick accuracy', 'one click per target', accuracyTone(metrics.accuracyPct))}
                ${metricValue(formatMs(metrics.medianReactionMs), 'Median reaction', 'target visible → first move')}
                ${metricValue(formatMs(metrics.medianTimeToHitMs), 'Time to hit', 'hits only')}
                ${metricValue(
                  formatPx(metrics.medianInitialErrorPx, 0),
                  'First-flick error',
                  `${formatRadii(metrics.medianInitialErrorRatio, 2)} target error`,
                )}
                ${metricValue(
                  `${formatSignedNumber(metrics.meanSignedOvershootPx, 0)} px`,
                  'Overshoot bias',
                  `${formatPct(metrics.overshootRatePct)} over · ${formatPct(metrics.undershootRatePct)} short`,
                  metrics.meanSignedOvershootPx > 0 ? 'tone-coral' : '',
                )}
                ${metricValue(
                  formatNumber(metrics.meanMicroCorrections, 1),
                  'Micro-corrections',
                  'direction reversals near target',
                )}
                ${metricValue(
                  metrics.tracking ? `${formatNumber(metrics.tracking.meanErrorPx, 0)} px` : '—',
                  'Tracking error',
                  metrics.tracking ? `${formatNumber(metrics.tracking.meanErrorRatio, 2)} R mean · ${formatPct(metrics.tracking.onTargetPct)} on target` : 'no tracking bout',
                )}
                ${metricValue(
                  metrics.tracking?.lagMs !== null && metrics.tracking?.lagMs !== undefined
                    ? formatMs(metrics.tracking.lagMs)
                    : '—',
                  'Tracking lag',
                  metrics.tracking?.lagConfidence ? `estimate · ${formatPct(metrics.tracking.lagConfidence * 100)} corr.` : 'not enough signal',
                )}
              </div>
            </section>

            <section class="report-section">
              <div class="report-section-head">
                ${sectionEyebrow('02', 'Flick split')}
                <span class="section-note">short vs wide changes the read</span>
              </div>
              <div class="breakdown-grid">
                ${renderFlickBreakdown('Short flicks', metrics.short)}
                ${renderFlickBreakdown('Wide flicks', metrics.wide)}
              </div>
            </section>

            <section class="report-section">
              <div class="report-section-head">
                ${sectionEyebrow('03', 'Consistency')}
                <span class="section-note">the guardrail against over-fitting</span>
              </div>
              <div class="stability-card stability-${metrics.stability.label}">
                <div class="stability-top">
                  <span class="stability-badge">${stabilityLabel(metrics.stability.label)}</span>
                  <span class="stability-cv">CV ${formatNumber(metrics.flickConsistencyCv, 2)} · ${metrics.stability.validFlickTrials} valid flicks</span>
                </div>
                <p>${escapeHtml(metrics.stability.note)}</p>
              </div>
            </section>
          </div>

          <aside class="report-side">
            ${advisor ? renderComfortCard(advisor, session) : renderBaselineComfortCard(session)}
            <section class="side-card">
              <div class="panel-top"><span class="panel-kicker">Score anatomy</span></div>
              <div class="component-list">
                ${renderComponent('Accuracy', metrics.components.accuracy)}
                ${renderComponent('Precision', metrics.components.precision)}
                ${renderComponent('Speed', metrics.components.speed)}
                ${renderComponent('Corrections', metrics.components.corrections)}
                ${renderComponent('Tracking', metrics.components.tracking)}
                ${renderComponent('Consistency', metrics.components.consistency)}
              </div>
            </section>
            <section class="side-card session-facts">
              <div class="panel-top"><span class="panel-kicker">Session facts</span></div>
              <dl>
                <div><dt>Duration</dt><dd>${formatDuration(session.durationMs)}</dd></div>
                <div><dt>Precision lock</dt><dd>${formatPct(session.pointerLockedShare * 100)}</dd></div>
                <div><dt>Baseline</dt><dd>${formatSens(session.baseline.sensitivity, preset)} · ${Math.round(session.baseline.dpi)} DPI</dd></div>
                <div><dt>Approx. cm/360</dt><dd>${formatNumber(derived.cm360, 1)}</dd></div>
                ${session.nudgePct === null ? '' : `<div><dt>Simulated change</dt><dd>${formatSignedPct(session.nudgePct)}</dd></div>`}
              </dl>
            </section>
            <div class="report-disclaimer">
              ${icon('info', 'icon icon-sm')}
              <p>AimFixer reads behavior in a 2D browser drill. It cannot know your game's exact FOV, acceleration, frame pacing, or how you feel on a given day. Use this report to make one testable change — not to chase a perfect number.</p>
            </div>
          </aside>
        </div>
      </main>
      ${renderFooter()}
    </div>
  `;
}

function renderAdvisorCard(advisor: AdvisorResult, session: StoredSession): string {
  const preset = getPreset(session.baseline.gameId);
  return `
    <section class="advisor-report advisor-report-${advisor.direction}">
      <div class="advisor-report-top">
        <p class="eyebrow"><span class="pulse-dot"></span>The recommendation</p>
        <span class="confidence confidence-${advisor.confidence}">${advisor.confidence} confidence</span>
      </div>
      <div class="advisor-report-main">
        <div class="advisor-action">
          <span class="advisor-action-label">${advisor.direction === 'hold' ? 'HOLD & PRACTICE' : advisor.direction === 'decrease' ? 'TRY LOWER' : 'TRY HIGHER'}</span>
          <strong>${advisor.direction === 'hold' ? '0%' : `${Math.abs(advisor.nudgePct)}%`}</strong>
          ${
            advisor.direction === 'hold'
              ? '<span class="advisor-action-sub">no change</span>'
              : `<span class="advisor-action-sub">${formatSens(session.baseline.sensitivity, preset)} → ${formatSens(advisor.targetSensitivity, preset)} ${preset.sensitivityUnit}</span>`
          }
        </div>
        <div class="advisor-report-copy">
          <h2>${escapeHtml(advisor.headline)}</h2>
          <p>${escapeHtml(advisor.summary)}</p>
        </div>
      </div>
      <div class="reason-list">
        ${advisor.reasons.map((reason) => `<div class="reason"><span>${icon('check')}</span><p>${escapeHtml(reason)}</p></div>`).join('')}
      </div>
      <details class="caveat-details">
        <summary>Why you should stay skeptical</summary>
        <ul>${advisor.caveats.map((caveat) => `<li>${escapeHtml(caveat)}</li>`).join('')}</ul>
      </details>
    </section>
  `;
}

function renderNoAdvisorCard(): string {
  return `
    <section class="advisor-report advisor-report-hold">
      <div class="advisor-report-top">
        <p class="eyebrow"><span class="pulse-dot"></span>A/B block</p>
        <span class="confidence confidence-low">no recommendation</span>
      </div>
      <div class="advisor-report-copy">
        <h2>One block is not a verdict.</h2>
        <p>This run exists to compare against its opposite block. Open the complete A/B report from the end of the test, or run a calibration for a standalone sensitivity read.</p>
        <button class="btn btn-ghost" data-action="start-calibration">Run a full calibration</button>
      </div>
    </section>
  `;
}

function renderComfortCard(advisor: AdvisorResult, session: StoredSession): string {
  const band = advisor.comfortBand;
  return `
    <section class="side-card comfort-card">
      <div class="panel-top">
        <span class="panel-kicker">Comfort band</span>
        <span class="band-basis">${band.basis === 'calibration' ? 'from this run' : 'preset fallback'}</span>
      </div>
      ${renderBandGauge({
        min: band.minCm360,
        max: band.maxCm360,
        current: band.currentCm360,
        measured: band.measuredCm360,
      })}
      <p class="side-note">${escapeHtml(band.note)}</p>
      <div class="comfort-stats">
        <div><span>Current</span><strong>${formatNumber(band.currentCm360, 1)}</strong></div>
        <div><span>Measured</span><strong>${band.measuredCm360 === null ? '—' : formatNumber(band.measuredCm360, 1)}</strong></div>
        <div><span>Position</span><strong>${band.position}</strong></div>
      </div>
      <p class="side-caption">${session.baseline.mousepadWidthCm} cm pad · ${Math.round(session.baseline.dpi)} DPI · ${formatSens(session.baseline.sensitivity, getPreset(session.baseline.gameId))} sens</p>
    </section>
  `;
}

function renderBaselineComfortCard(session: StoredSession): string {
  const derived = deriveBaseline(session.baseline);
  const measured = session.metrics.measuredCm360;
  return `
    <section class="side-card comfort-card">
      <div class="panel-top"><span class="panel-kicker">Comfort band</span><span class="band-basis">preset fallback</span></div>
      ${renderBandGauge({
        min: derived.presetBand.min,
        max: derived.presetBand.max,
        current: derived.cm360,
        measured,
      })}
      <p class="side-note">Broad preset range. No standalone advisor was attached to this block.</p>
    </section>
  `;
}

function renderFlickBreakdown(label: string, summary: FlickKindSummary | null): string {
  if (!summary) {
    return `<article class="breakdown-card is-empty"><span class="breakdown-label">${label}</span><p>No trials captured.</p></article>`;
  }
  return `
    <article class="breakdown-card">
      <div class="breakdown-head">
        <div><span class="breakdown-label">${label}</span><span class="breakdown-count">${summary.count} trials</span></div>
        <span class="breakdown-accuracy ${summary.accuracyPct < 40 ? 'is-low' : summary.accuracyPct >= 70 ? 'is-high' : ''}">${formatPct(summary.accuracyPct)}</span>
      </div>
      <div class="breakdown-stats">
        <div><span>Median error</span><strong>${formatPx(summary.medianInitialErrorPx, 0)}</strong></div>
        <div><span>Error / radius</span><strong>${formatRadii(summary.medianInitialErrorRatio, 2)}</strong></div>
        <div><span>Overshoot rate</span><strong>${formatPct(summary.overshootRatePct)}</strong></div>
        <div><span>Corrections</span><strong>${formatNumber(summary.meanMicroCorrections, 1)}</strong></div>
      </div>
      <div class="breakdown-bars">
        <span style="width:${Math.max(0, Math.min(100, summary.medianInitialErrorRatio === null ? 0 : Math.min(1, summary.medianInitialErrorRatio / 2) * 100))}%"></span>
      </div>
    </article>
  `;
}

function renderComponent(label: string, value: number): string {
  return `
    <div class="component-row">
      <span>${label}</span>
      <div class="component-bar"><span style="width:${Math.max(0, Math.min(100, value))}%"></span></div>
      <strong>${Math.round(value)}</strong>
    </div>
  `;
}

function accuracyTone(value: number): string {
  if (value < 40) return 'tone-coral';
  if (value >= 70) return 'tone-mint';
  return '';
}

function scoreNarrative(metrics: SessionMetrics): string {
  if (metrics.stability.label === 'high-variance' || metrics.stability.label === 'insufficient-data') {
    return 'Treat this score as a noisy snapshot. The consistency guardrail is active.';
  }
  if (metrics.grade === 'S' || metrics.grade === 'A') {
    return 'A repeatable read with room to sharpen speed or tracking.';
  }
  if (metrics.grade === 'B' || metrics.grade === 'C') {
    return 'A workable baseline. Look for repeatable bias before changing sens.';
  }
  return 'An early read. Collect another session before making a sensitivity decision.';
}

function stabilityLabel(label: SessionMetrics['stability']['label']): string {
  if (label === 'stable') return 'Stable sample';
  if (label === 'variable') return 'Some variance';
  if (label === 'high-variance') return 'High variance';
  return 'Insufficient data';
}

function formatSignedNumber(value: number, digits: number): string {
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(digits)}`;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

export interface TweakReportData {
  before: StoredSession;
  after: StoredSession;
  comparison: TweakComparison;
  nudgePct: number;
}

export function renderTweakReport(data: TweakReportData): string {
  const { before, after, comparison, nudgePct } = data;
  const preset = getPreset(before.baseline.gameId);
  const verdictClass =
    comparison.verdict === 'improved'
      ? 'good'
      : comparison.verdict === 'worse'
        ? 'bad'
        : 'neutral';
  const verdictLabel =
    comparison.verdict === 'improved'
      ? 'PROMISING'
      : comparison.verdict === 'worse'
        ? 'REGRESSION'
        : comparison.verdict === 'mixed'
          ? 'TRADE-OFF'
          : 'INCONCLUSIVE';

  return `
    <div class="site-shell">
      ${renderHeader({ baseline: before.baseline, active: 'tweak' })}
      <main class="report-main tweak-report">
        <div class="report-topline">
          <button class="back-link" data-action="home">${icon('arrow')} Dashboard</button>
          <span class="report-type">A/B tweak · ${formatDateTime(after.completedAt)}</span>
        </div>

        <section class="report-hero tweak-verdict-hero">
          <div class="report-hero-copy">
            <p class="eyebrow"><span class="pulse-dot"></span>A/B result / ${nudgePct > 0 ? '+' : '−'}${Math.abs(nudgePct)}% simulated</p>
            <h1><span class="verdict-pill verdict-${verdictClass}">${verdictLabel}</span></h1>
            <h2 class="tweak-verdict-headline">${escapeHtml(comparison.headline)}</h2>
            <p class="report-lead">${escapeHtml(comparison.summary)}</p>
            <div class="report-actions">
              <button class="btn btn-primary" data-action="open-tweak">${icon('spark')} Test another nudge</button>
              <button class="btn btn-ghost" data-action="start-calibration">Full calibration</button>
              <button class="btn btn-quiet" data-action="home">Dashboard</button>
            </div>
          </div>
          <div class="tweak-score-pair">
            <div class="tweak-score-block"><span>BLOCK A</span><strong>${Math.round(before.metrics.score)}</strong><small>${before.metrics.grade}</small></div>
            <span class="tweak-score-arrow">${icon('arrow')}</span>
            <div class="tweak-score-block is-after"><span>BLOCK B</span><strong>${Math.round(after.metrics.score)}</strong><small>${after.metrics.grade}</small></div>
            <div class="tweak-score-delta ${comparison.scoreDelta >= 0 ? 'positive' : 'negative'}">
              ${comparison.scoreDelta >= 0 ? '+' : ''}${comparison.scoreDelta} index
            </div>
          </div>
        </section>

        ${
          before.pointerLockedShare < 0.6 || after.pointerLockedShare < 0.6
            ? `<div class="precision-report-warning">${icon('info')}<div><strong>Precision mode was inconsistent in this test.</strong><span>At least one block was measured mostly in cursor mode, so the simulated sensitivity change may not have applied as intended. Treat this comparison as a layout check, not a sensitivity verdict.</span></div></div>`
            : ''
        }

        <section class="comparison-section">
          <div class="report-section-head">
            ${sectionEyebrow('01', 'Metric by metric')}
            <span class="section-note">green = better · gray = no meaningful change</span>
          </div>
          <div class="comparison-table">
            <div class="comparison-head">
              <span>Metric</span><span>Before</span><span>After</span><span>Change</span>
            </div>
            ${comparison.comparisons.map((item) => renderComparisonRow(item)).join('')}
          </div>
        </section>

        <div class="tweak-bottom-grid">
          <section class="side-card">
            <div class="panel-top"><span class="panel-kicker">What this can't tell you</span></div>
            <ul class="caveat-list">
              ${comparison.caveats.map((caveat) => `<li>${escapeHtml(caveat)}</li>`).join('')}
            </ul>
          </section>
          <section class="side-card">
            <div class="panel-top"><span class="panel-kicker">Both blocks saved</span></div>
            <div class="saved-blocks">
              <button class="saved-block" data-action="view-session" data-session-id="${before.id}"><span>Tweak · A</span><strong>${Math.round(before.metrics.score)}</strong>${icon('arrowUpRight')}</button>
              <button class="saved-block" data-action="view-session" data-session-id="${after.id}"><span>Tweak · B</span><strong>${Math.round(after.metrics.score)}</strong>${icon('arrowUpRight')}</button>
            </div>
            <p class="side-note">Baseline remains ${formatSens(before.baseline.sensitivity, preset)} ${preset.sensitivityUnit}. AimFixer never edits your game settings.</p>
          </section>
        </div>
      </main>
      ${renderFooter()}
    </div>
  `;
}

function renderComparisonRow(item: MetricComparison): string {
  const statusClass =
    item.status === 'better' ? 'good' : item.status === 'worse' ? 'bad' : 'flat';
  const deltaLabel =
    item.unit === 'pct'
      ? `${item.delta > 0 ? '+' : ''}${item.delta.toFixed(1)} pt`
      : item.unit === 'ms'
        ? `${item.delta > 0 ? '+' : ''}${Math.round(item.delta)} ms`
        : item.unit === 'score'
          ? `${item.delta > 0 ? '+' : ''}${item.delta.toFixed(1)}`
          : `${item.delta > 0 ? '+' : ''}${item.delta.toFixed(item.unit === 'count' || item.unit === 'radii' ? 2 : 0)}`;
  return `
    <div class="comparison-row status-${statusClass}">
      <div class="comparison-metric"><span class="comparison-dot"></span>${escapeHtml(item.label)}<small>${item.betterWhen === 'higher' ? 'higher is better' : 'lower is better'}</small></div>
      <span class="comparison-value">${formatUnit(item.before, item.unit)}</span>
      <span class="comparison-value">${formatUnit(item.after, item.unit)}</span>
      <span class="comparison-delta">${item.meaningful ? deltaLabel : 'noise'}</span>
    </div>
  `;
}

function formatUnit(value: number, unit: MetricComparison['unit']): string {
  if (unit === 'pct') return `${value.toFixed(1)}%`;
  if (unit === 'ms') return `${Math.round(value)} ms`;
  if (unit === 'score') return value.toFixed(0);
  if (unit === 'count') return value.toFixed(1);
  if (unit === 'radii') return `${value.toFixed(2)} R`;
  return `${Math.round(value)} px`;
}
