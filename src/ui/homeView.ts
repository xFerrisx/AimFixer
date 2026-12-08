import { DEFAULT_BASELINE, getPreset } from '../baseline/presets';
import { deriveBaseline, describeBandPosition } from '../baseline/sensitivity';
import type { BaselineSettings } from '../baseline/types';
import type { StoredSession } from '../storage/sessionTypes';
import {
  formatDateTime,
  formatNumber,
  formatPct,
  formatPx,
  formatRelativeDate,
  formatSens,
} from './format';
import { icon } from './icons';
import { renderFooter, renderHeader, sectionEyebrow } from './components';

export interface HomeData {
  baseline: BaselineSettings | null;
  sessions: StoredSession[];
}

export function renderHome(data: HomeData): string {
  const baseline = data.baseline ?? DEFAULT_BASELINE;
  const preset = getPreset(baseline.gameId);
  const derived = deriveBaseline(baseline);
  const latestSession = data.sessions[0] ?? null;
  const latestAdvisorSession =
    data.sessions.find((session) => session.advisor !== null) ?? null;
  const advisor = latestAdvisorSession?.advisor ?? null;
  const hasBaseline = data.baseline !== null;
  const calibrationCount = data.sessions.filter(
    (session) => session.kind === 'calibration' || session.kind === 'practice',
  ).length;
  const scoreHistory = data.sessions
    .filter((session) => session.metrics.flickTrialCount > 0)
    .slice(0, 7)
    .reverse()
    .map((session) => session.metrics.score);
  const sparkline = buildSparkline(scoreHistory);

  return `
    <div class="site-shell">
      ${renderHeader({ baseline: data.baseline, active: 'calibrate' })}
      <main class="home-main">
        <section class="hero">
          <div class="hero-copy">
            <p class="eyebrow hero-eyebrow"><span class="pulse-dot"></span>Aim trainer / sensitivity advisor</p>
            <h1>Aim is not magic.<br><span class="hero-accent">It's mechanics.</span></h1>
            <p class="hero-sub">AimFixer measures how you flick, overshoot, and settle. Then it gives you one conservative sensitivity move — or the discipline to change nothing.</p>
            <div class="hero-actions">
              <button class="btn btn-primary btn-lg" data-action="start-calibration">
                ${icon('play')}
                <span>Start 3-min calibration</span>
                ${icon('arrow', 'icon icon-arrow')}
              </button>
              <button class="btn btn-ghost btn-lg" data-action="start-practice">Quick 90s tune-up</button>
            </div>
            <div class="hero-meta">
              <span>${icon('shield', 'icon icon-sm')} Local-first</span>
              <span>${icon('mouse', 'icon icon-sm')} Pointer-lock precision</span>
              <span>${icon('chart', 'icon icon-sm')} Testable, not magical</span>
            </div>
          </div>

          <div class="hero-board-wrap">
            <div class="hero-board">
              <div class="board-top">
                <span class="board-label">BASELINE / ${preset.shortName}</span>
                <span class="board-live"><span></span>${hasBaseline ? 'LOCKED' : 'DEFAULT'}</span>
              </div>
              <div class="hero-visual" aria-hidden="true">
                <div class="visual-grid"></div>
                <div class="visual-axis axis-x"></div>
                <div class="visual-axis axis-y"></div>
                <div class="scan-ring ring-a"></div>
                <div class="scan-ring ring-b"></div>
                <div class="scan-ring ring-c"></div>
                <div class="visual-target"><span></span></div>
                <div class="visual-crosshair"></div>
                <div class="visual-label label-a"><span>OVERSHOOT</span><strong>+0.42 R</strong></div>
                <div class="visual-label label-b"><span>FIRST FLICK</span><strong>18 px</strong></div>
                <div class="visual-label label-c"><span>SETTLE</span><strong>2 reversals</strong></div>
                <div class="visual-corner corner-tl"></div>
                <div class="visual-corner corner-br"></div>
              </div>
              <div class="board-readout">
                <div>
                  <span>eDPI</span>
                  <strong>${derived.eDpi.toLocaleString()}</strong>
                </div>
                <div>
                  <span>cm / 360</span>
                  <strong>${formatNumber(derived.cm360, 1)}</strong>
                </div>
                <div>
                  <span>PAD</span>
                  <strong>${formatNumber(baseline.mousepadWidthCm, 0)} cm</strong>
                </div>
              </div>
              <div class="board-foot">
                <span class="status-dot ${derived.bandPosition}"></span>
                <span>${describeBandPosition(derived.bandPosition)}</span>
                <span class="board-foot-value">${formatNumber(derived.presetBand.min, 0)}–${formatNumber(derived.presetBand.max, 0)} cm</span>
              </div>
            </div>
            <p class="board-caption">AimFixer does not “solve” sensitivity. It builds a repeatable read on your motion, then asks you to test the change.</p>
          </div>
        </section>

        <section class="signal-row" aria-label="What AimFixer measures">
          <div class="signal-item"><span class="signal-index">01</span><div><strong>Flick precision</strong><span>First-flick error · overshoot · settle</span></div></div>
          <div class="signal-item"><span class="signal-index">02</span><div><strong>Tracking discipline</strong><span>Error · time on target · lag estimate</span></div></div>
          <div class="signal-item"><span class="signal-index">03</span><div><strong>Comfort band</strong><span>cm/360 · pad space · eDPI context</span></div></div>
          <div class="signal-item"><span class="signal-index">04</span><div><strong>Conservative advice</strong><span>Hold when the data is noisy</span></div></div>
        </section>

        <section class="read-section">
          <div class="section-heading">
            <div>
              ${sectionEyebrow('01', 'The readout')}
              <h2>What your data says.</h2>
            </div>
            <p>One clean baseline. One honest recommendation. No dashboard theater.</p>
          </div>

          <div class="read-grid">
            <article class="panel baseline-panel">
              <div class="panel-top">
                <span class="panel-kicker">${icon('sliders', 'icon icon-sm')} Baseline</span>
                <button class="text-action" data-action="open-baseline">Edit</button>
              </div>
              <div class="baseline-headline">
                <strong>${derived.eDpi.toLocaleString()}</strong>
                <span>eDPI</span>
              </div>
              <p class="panel-copy">${preset.name} · ${formatSens(baseline.sensitivity, preset)} ${preset.sensitivityUnit} · ${Math.round(baseline.dpi)} DPI</p>
              <div class="baseline-facts">
                <div><span>cm/360</span><strong>${formatNumber(derived.cm360, 1)}</strong></div>
                <div><span>Full-turn swipes</span><strong>${formatNumber(derived.fullTurnSwipes, 1)}×</strong></div>
                <div><span>Broad band</span><strong>${formatNumber(derived.presetBand.min, 0)}–${formatNumber(derived.presetBand.max, 0)}</strong></div>
              </div>
              <div class="panel-note">${hasBaseline ? 'Baseline is used for cm/360 and the advisor context.' : 'Showing sensible defaults. Set your real numbers before your first calibration.'}</div>
            </article>

            <article class="panel latest-panel">
              <div class="panel-top">
                <span class="panel-kicker">${icon('target', 'icon icon-sm')} Latest run</span>
                ${latestSession ? `<span class="panel-date">${formatRelativeDate(latestSession.completedAt)}</span>` : '<span class="panel-date">No runs yet</span>'}
              </div>
              ${
                latestSession
                  ? `
                    <div class="latest-body">
                      <div class="latest-score">
                        <span class="latest-score-value">${Math.round(latestSession.metrics.score)}</span>
                        <span class="latest-score-grade">${latestSession.metrics.grade}</span>
                      </div>
                      <div class="latest-metrics">
                        <div><span>Accuracy</span><strong>${formatPct(latestSession.metrics.accuracyPct)}</strong></div>
                        <div><span>Flick error</span><strong>${formatPx(latestSession.metrics.medianInitialErrorPx, 0)}</strong></div>
                        <div><span>Reaction</span><strong>${formatNumber(latestSession.metrics.medianReactionMs, 0)} ms</strong></div>
                      </div>
                    </div>
                    <div class="spark-row">
                      ${sparkline}
                      <span>${calibrationCount} ${calibrationCount === 1 ? 'run' : 'runs'} stored</span>
                    </div>
                    <button class="btn btn-quiet btn-full" data-action="view-session" data-session-id="${latestSession.id}">Open run report ${icon('arrowUpRight')}</button>
                  `
                  : `
                    <div class="empty-state">
                      <div class="empty-mark">${icon('target')}</div>
                      <p>Your first calibration writes the baseline report here.</p>
                      <button class="btn btn-ghost" data-action="start-calibration">Run the first read</button>
                    </div>
                  `
              }
            </article>

            <article class="panel advisor-panel ${advisor && advisor.direction !== 'hold' ? 'has-rec' : ''}">
              <div class="panel-top">
                <span class="panel-kicker">${icon('spark', 'icon icon-sm')} Advisor</span>
                ${advisor ? `<span class="confidence confidence-${advisor.confidence}">${advisor.confidence} confidence</span>` : '<span class="panel-date">Waiting for data</span>'}
              </div>
              ${
                advisor
                  ? `
                    <div class="advisor-direction direction-${advisor.direction}">
                      ${advisor.direction === 'hold' ? icon('pause') : icon('trend')}
                      <span>${advisor.direction === 'hold' ? 'HOLD' : advisor.direction === 'increase' ? 'INCREASE' : 'DECREASE'}</span>
                      ${advisor.direction === 'hold' ? '' : `<strong>${Math.abs(advisor.nudgePct)}%</strong>`}
                    </div>
                    <h3>${advisor.headline}</h3>
                    <p class="panel-copy">${advisor.summary}</p>
                    <div class="advisor-band">Comfort read: <strong>${formatNumber(advisor.comfortBand.minCm360, 0)}–${formatNumber(advisor.comfortBand.maxCm360, 0)} cm/360</strong> · ${advisor.comfortBand.basis === 'calibration' ? 'from this run' : 'preset fallback'}</div>
                    ${latestAdvisorSession ? `<button class="btn btn-quiet btn-full" data-action="view-session" data-session-id="${latestAdvisorSession.id}">Read the full reasoning ${icon('arrow')}</button>` : ''}
                  `
                  : `
                    <div class="advisor-empty">
                      <p>Your recommendation appears after a calibration. Until then, AimFixer has no opinion.</p>
                      <div class="advisor-rules">
                        <span>${icon('check', 'icon icon-sm')} Holds on noisy data</span>
                        <span>${icon('check', 'icon icon-sm')} Caps nudges at ±8%</span>
                        <span>${icon('check', 'icon icon-sm')} Explains the trade-off</span>
                      </div>
                    </div>
                  `
              }
            </article>
          </div>
        </section>

        <section class="how-section">
          <div class="section-heading">
            <div>
              ${sectionEyebrow('02', 'The method')}
              <h2>Measure. Advise. Prove.</h2>
            </div>
            <p>Three steps, designed to keep one bad run from becoming a permanent sensitivity mistake.</p>
          </div>
          <div class="steps-grid">
            <article class="step-card">
              <span class="step-number">01</span>
              <div class="step-icon">${icon('target')}</div>
              <h3>Calibrate</h3>
              <p>Short flicks, wide flicks, then smooth tracking. AimFixer records cursor travel, target position, and every click.</p>
              <span class="step-tag">≈ 3 minutes</span>
            </article>
            <article class="step-card">
              <span class="step-number">02</span>
              <div class="step-icon">${icon('chart')}</div>
              <h3>Read the signal</h3>
              <p>Initial flick error, overshoot ratio, correction reversals, tracking lag, and run-to-run variance — translated into plain English.</p>
              <span class="step-tag">8 measurements</span>
            </article>
            <article class="step-card">
              <span class="step-number">03</span>
              <div class="step-icon">${icon('spark')}</div>
              <h3>Test the tweak</h3>
              <p>A/B a small nudge in the trainer before touching your game. Improve, regress, or stay put with evidence.</p>
              <span class="step-tag">A/B mode</span>
            </article>
          </div>
        </section>

        <section class="closing-band">
          <div>
            <p class="eyebrow"><span class="pulse-dot"></span>Start with a clean read</p>
            <h2>Stop guessing.<br>Get a baseline.</h2>
          </div>
          <div class="closing-actions">
            <button class="btn btn-primary btn-lg" data-action="start-calibration">${icon('play')} Run calibration ${icon('arrow', 'icon icon-arrow')}</button>
            <span>or <button class="inline-link" data-action="open-baseline">set your baseline first</button></span>
          </div>
        </section>
      </main>
      ${renderFooter()}
    </div>
  `;
}

function buildSparkline(scores: number[]): string {
  if (scores.length === 0) {
    return '<svg class="sparkline" viewBox="0 0 120 30" aria-hidden="true"><path d="M2 24h116" stroke="currentColor" stroke-opacity=".18" stroke-dasharray="2 4"/></svg>';
  }
  const width = 120;
  const height = 28;
  const points = scores.map((score, index) => {
    const x = scores.length === 1 ? width / 2 : (index / (scores.length - 1)) * width;
    const y = height - (Math.max(0, Math.min(100, score)) / 100) * (height - 4) - 2;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
  const last = points.split(' ').at(-1)?.split(',') ?? ['0', '0'];
  return `<svg class="sparkline" viewBox="0 0 120 30" aria-label="Recent scores ${scores.join(', ')}"><path d="M0 27h120" stroke="currentColor" stroke-opacity=".12"/><polyline points="${points}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${last[0]}" cy="${last[1]}" r="2.2" fill="currentColor"/></svg>`;
}

export function sessionDateLine(session: StoredSession): string {
  return `${formatDateTime(session.completedAt)} · ${Math.round(session.durationMs / 1000)}s`;
}
