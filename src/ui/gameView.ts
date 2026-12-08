import { getPreset } from '../baseline/presets';
import type { BaselineSettings } from '../baseline/types';
import type { DrillPlan } from '../drills/plans';
import {
  DrillEngine,
  describePauseReason,
  type DrillHudState,
  type DrillResult,
} from '../drills/engine';
import { formatDuration, formatMs, formatNumber, formatPct, formatSens } from './format';
import { icon } from './icons';

export interface GameViewCallbacks {
  onComplete: (result: DrillResult) => void;
  onExit: () => void;
  onNotice: (message: string, tone?: 'info' | 'warn') => void;
}

export class GameView {
  private readonly engine: DrillEngine;
  private readonly elements: GameElements;
  private overlaySignature = '';

  constructor(
    root: HTMLElement,
    private readonly plan: DrillPlan,
    baseline: BaselineSettings,
    private readonly callbacks: GameViewCallbacks,
  ) {
    root.innerHTML = renderGameShell(plan, baseline);
    this.elements = queryGameElements(root);
    this.renderStageTrack();

    const canvas = this.elements.canvas;
    this.engine = new DrillEngine(canvas, plan, baseline, {
      onHud: (hud) => this.updateHud(hud),
      onComplete: (result) => this.callbacks.onComplete(result),
      onNotice: (message, tone) => this.callbacks.onNotice(message, tone),
    });

    this.elements.screen.addEventListener('click', this.handleClick);
    this.engine.start();
  }

  destroy(): void {
    this.elements.screen.removeEventListener('click', this.handleClick);
    this.engine.destroy();
    document.body.classList.remove('is-playing');
  }

  private handleClick = (event: MouseEvent): void => {
    const actionTarget = (event.target as Element | null)?.closest<HTMLElement>(
      '[data-game-action]',
    );
    if (!actionTarget) return;
    const action = actionTarget.dataset.gameAction;
    event.preventDefault();
    event.stopPropagation();

    if (action === 'pause') {
      this.engine.pause('user');
    } else if (action === 'resume-precision') {
      this.engine.requestPrecisionAndResume();
    } else if (action === 'resume-cursor') {
      this.engine.resume();
    } else if (action === 'end') {
      this.engine.destroy();
      this.callbacks.onExit();
    }
  };

  private updateHud(hud: DrillHudState): void {
    document.body.classList.add('is-playing');
    this.elements.screen.dataset.phase = hud.phase;
    this.elements.screen.dataset.precision = hud.precisionMode;
    this.elements.stageNumber.textContent = String(hud.stageIndex + 1).padStart(2, '0');
    this.elements.stageCount.textContent = String(hud.stageCount).padStart(2, '0');
    this.elements.stageTitle.textContent = hud.stageTitle;
    this.elements.stageInstruction.textContent = hud.stageInstruction;
    this.elements.trialCount.textContent = String(hud.trialNumber).padStart(2, '0');
    this.elements.trialTotal.textContent = String(hud.trialCount).padStart(2, '0');
    this.elements.hits.textContent = String(hud.hits).padStart(2, '0');
    this.elements.shots.textContent = String(hud.shots).padStart(2, '0');
    this.elements.timer.textContent = `${formatDuration(hud.elapsedMs)} / ${formatDuration(hud.estimatedTotalMs)}`;
    this.elements.overallProgress.style.width = `${Math.min(100, (hud.completedTrials / Math.max(1, hud.totalTrials)) * 100)}%`;
    this.elements.trialProgress.style.width = `${Math.min(100, (hud.trialNumber / Math.max(1, hud.trialCount)) * 100)}%`;

    this.updatePrecisionPill(hud);
    this.updateStageTrack(hud.stageIndex, hud.phase);
    this.updateLiveMetric(hud);

    this.elements.fallbackNote.hidden = hud.precisionMode === 'locked';
    this.elements.fallbackNote.textContent =
      hud.pointerLockState === 'unsupported' || hud.pointerLockState === 'error'
        ? 'Precision mode unavailable — using the browser cursor. Measurement still works; A/B sensitivity simulation is less reliable.'
        : 'Cursor mode active. Click inside the arena to shoot. Re-lock for cleaner measurements.';

    this.elements.simulationBadge.hidden = Math.abs(hud.simulationFactor - 1) < 0.0001;
    if (Math.abs(hud.simulationFactor - 1) >= 0.0001) {
      const change = Math.round((hud.simulationFactor - 1) * 100);
      this.elements.simulationBadge.textContent = `SIM ${change > 0 ? '+' : ''}${change}%`;
    }

    this.elements.hint.textContent = hintFor(hud);
    this.updateOverlay(hud);
  }

  private updatePrecisionPill(hud: DrillHudState): void {
    const pill = this.elements.precisionPill;
    pill.classList.remove('is-locked', 'is-cursor', 'is-pending');
    if (hud.precisionMode === 'locked') {
      pill.classList.add('is-locked');
      this.elements.precisionText.textContent = 'PRECISION ON';
    } else if (hud.precisionMode === 'pending') {
      pill.classList.add('is-pending');
      this.elements.precisionText.textContent = 'LOCKING…';
    } else {
      pill.classList.add('is-cursor');
      this.elements.precisionText.textContent = 'CURSOR MODE';
    }
    this.elements.pauseButton.hidden = hud.precisionMode === 'locked';
    this.elements.escHint.hidden = hud.precisionMode !== 'locked';
  }

  private updateStageTrack(activeIndex: number, phase: DrillHudState['phase']): void {
    const nodes = this.elements.stageTrack.querySelectorAll<HTMLElement>('.stage-segment');
    nodes.forEach((node, index) => {
      node.classList.toggle('is-active', index === activeIndex);
      node.classList.toggle(
        'is-done',
        index < activeIndex || (index === activeIndex && phase === 'countdown'),
      );
    });
  }

  private updateLiveMetric(hud: DrillHudState): void {
    const trial = hud.lastTrial;
    if (!trial) {
      this.elements.liveMetricLabel.textContent = 'AWAITING FIRST TRIAL';
      this.elements.liveMetricValue.textContent = '—';
      return;
    }
    if (trial.metrics.mode === 'flick') {
      this.elements.liveMetricLabel.textContent = 'LAST FLICK · REACTION';
      this.elements.liveMetricValue.textContent = formatMs(trial.metrics.reactionMs);
      this.elements.liveMetricSub.textContent = `error ${formatNumber(trial.metrics.initialErrorPx, 0)} px · ${trial.outcome}`;
    } else {
      this.elements.liveMetricLabel.textContent = 'LAST TRACK · ON TARGET';
      this.elements.liveMetricValue.textContent = formatPct(trial.metrics.onTargetPct);
      this.elements.liveMetricSub.textContent = `mean ${formatNumber(trial.metrics.meanErrorPx, 0)} px`;
    }
  }

  private updateOverlay(hud: DrillHudState): void {
    const second = Math.max(1, Math.ceil(hud.countdownRemainingMs / 1000));
    const signature = `${hud.phase}|${hud.pausedReason}|${hud.stageIndex}|${hud.precisionMode}|${hud.pointerLockState}|${hud.phase === 'countdown' ? second : ''}`;
    if (signature === this.overlaySignature) return;
    this.overlaySignature = signature;

    if (hud.phase === 'countdown') {
      this.elements.overlay.className = 'game-overlay is-countdown';
      this.elements.overlay.innerHTML = `
        <div class="countdown-card">
          <span class="countdown-eyebrow">Calibration starts in</span>
          <strong class="countdown-number">${second}</strong>
          <p>Move your mouse to aim. Click the target once. Let the measurement do the rest.</p>
          <span class="countdown-mode">${hud.precisionMode === 'locked' ? 'PRECISION MODE ACTIVE' : hud.precisionMode === 'pending' ? 'REQUESTING PRECISION MODE' : 'CURSOR MODE'}</span>
        </div>
      `;
      return;
    }

    if (hud.phase === 'stage-intro') {
      this.elements.overlay.className = 'game-overlay is-intro';
      this.elements.overlay.innerHTML = `
        <div class="stage-card">
          <div class="stage-card-top"><span>STAGE ${String(hud.stageIndex + 1).padStart(2, '0')} / ${String(hud.stageCount).padStart(2, '0')}</span><span>${hud.trialCount} ${hud.stageKind === 'tracking' ? 'bouts' : 'targets'}</span></div>
          <h2>${hud.stageTitle}</h2>
          <p>${hud.stageInstruction}</p>
          <div class="stage-auto-track"><span></span></div>
          <small>Starting automatically</small>
        </div>
      `;
      return;
    }

    if (hud.phase === 'paused') {
      const canRelock =
        hud.pointerLockState !== 'unsupported' && hud.pointerLockState !== 'error';
      this.elements.overlay.className = 'game-overlay is-paused';
      this.elements.overlay.innerHTML = `
        <div class="pause-card">
          <div class="pause-icon">${icon('pause')}</div>
          <p class="eyebrow"><span class="pulse-dot"></span>Run paused</p>
          <h2>${pauseTitle(hud.pausedReason)}</h2>
          <p>${describePauseReason(hud.pausedReason)}</p>
          <div class="pause-actions">
            ${
              canRelock
                ? `<button class="btn btn-primary" data-game-action="resume-precision">${icon('lock')} Re-lock & resume</button>`
                : ''
            }
            <button class="btn ${canRelock ? 'btn-ghost' : 'btn-primary'}" data-game-action="resume-cursor">Continue with cursor</button>
            <button class="btn btn-danger-quiet" data-game-action="end">End run</button>
          </div>
          <p class="pause-foot">The clock is frozen while paused, so your metrics stay honest.</p>
        </div>
      `;
      return;
    }

    if (hud.phase === 'waiting') {
      this.elements.overlay.className = 'game-overlay is-ready';
      this.elements.overlay.innerHTML = `<div class="ready-pill"><span></span>READY</div>`;
      return;
    }

    this.elements.overlay.className = 'game-overlay';
    this.elements.overlay.innerHTML = '';
  }

  private renderStageTrack(): void {
    this.elements.stageTrack.innerHTML = this.plan.stages
      .map((stage) => `<span class="stage-segment" title="${stage.title}"><span></span></span>`)
      .join('');
  }
}

interface GameElements {
  screen: HTMLElement;
  canvas: HTMLCanvasElement;
  stageNumber: HTMLElement;
  stageCount: HTMLElement;
  stageTitle: HTMLElement;
  stageInstruction: HTMLElement;
  trialCount: HTMLElement;
  trialTotal: HTMLElement;
  hits: HTMLElement;
  shots: HTMLElement;
  timer: HTMLElement;
  overallProgress: HTMLElement;
  trialProgress: HTMLElement;
  precisionPill: HTMLElement;
  precisionText: HTMLElement;
  pauseButton: HTMLButtonElement;
  escHint: HTMLElement;
  stageTrack: HTMLElement;
  liveMetricLabel: HTMLElement;
  liveMetricValue: HTMLElement;
  liveMetricSub: HTMLElement;
  fallbackNote: HTMLElement;
  simulationBadge: HTMLElement;
  hint: HTMLElement;
  overlay: HTMLElement;
}

function queryGameElements(root: HTMLElement): GameElements {
  const query = <T extends HTMLElement>(selector: string): T => {
    const element = root.querySelector<T>(selector);
    if (!element) throw new Error(`Missing game UI element: ${selector}`);
    return element;
  };
  return {
    screen: query('[data-game-screen]'),
    canvas: query<HTMLCanvasElement>('#drill-canvas'),
    stageNumber: query('[data-hud="stage-number"]'),
    stageCount: query('[data-hud="stage-count"]'),
    stageTitle: query('[data-hud="stage-title"]'),
    stageInstruction: query('[data-hud="stage-instruction"]'),
    trialCount: query('[data-hud="trial-number"]'),
    trialTotal: query('[data-hud="trial-total"]'),
    hits: query('[data-hud="hits"]'),
    shots: query('[data-hud="shots"]'),
    timer: query('[data-hud="timer"]'),
    overallProgress: query('[data-hud="overall-progress"]'),
    trialProgress: query('[data-hud="trial-progress"]'),
    precisionPill: query('[data-hud="precision-pill"]'),
    precisionText: query('[data-hud="precision-text"]'),
    pauseButton: query<HTMLButtonElement>('[data-game-action="pause"]'),
    escHint: query('[data-hud="esc-hint"]'),
    stageTrack: query('[data-hud="stage-track"]'),
    liveMetricLabel: query('[data-hud="live-metric-label"]'),
    liveMetricValue: query('[data-hud="live-metric-value"]'),
    liveMetricSub: query('[data-hud="live-metric-sub"]'),
    fallbackNote: query('[data-hud="fallback-note"]'),
    simulationBadge: query('[data-hud="simulation-badge"]'),
    hint: query('[data-hud="hint"]'),
    overlay: query('[data-hud="overlay"]'),
  };
}

function renderGameShell(plan: DrillPlan, baseline: BaselineSettings): string {
  const preset = getPreset(baseline.gameId);
  return `
    <section class="game-screen" data-game-screen data-phase="countdown">
      <canvas id="drill-canvas" class="drill-canvas" aria-label="Aim drill arena"></canvas>
      <div class="game-chrome">
        <header class="game-topbar">
          <div class="game-brand">
            <span class="brand-mark small">${icon('logo')}</span>
            <span>AIM<span>FIXER</span></span>
          </div>
          <div class="stage-track" data-hud="stage-track" aria-label="Stage progress"></div>
          <div class="game-top-actions">
            <span class="precision-pill is-pending" data-hud="precision-pill"><span class="precision-dot"></span><span data-hud="precision-text">LOCKING…</span></span>
            <button class="game-pause-btn" data-game-action="pause" aria-label="Pause run">${icon('pause')}<span>Esc</span></button>
            <span class="esc-hint" data-hud="esc-hint" hidden>ESC TO PAUSE</span>
          </div>
        </header>

        <div class="game-hud-left">
          <div class="stage-index">STAGE <strong data-hud="stage-number">01</strong><span>/</span><span data-hud="stage-count">03</span></div>
          <h2 data-hud="stage-title">Short flicks</h2>
          <p data-hud="stage-instruction">Snap to the close target. One click per target.</p>
          <div class="trial-readout">
            <span class="trial-current" data-hud="trial-number">01</span>
            <span class="trial-slash">/</span>
            <span class="trial-total" data-hud="trial-total">12</span>
            <span class="trial-label">TRIALS</span>
          </div>
          <div class="hud-progress"><span data-hud="trial-progress"></span></div>
          <div class="overall-progress"><span data-hud="overall-progress"></span></div>
        </div>

        <div class="game-hud-right">
          <div class="live-card">
            <div class="live-top">
              <span>FIELD NOTE</span>
              <span class="live-stamp">${preset.shortName} · ${formatSens(baseline.sensitivity, preset)}</span>
            </div>
            <div class="live-score">
              <div><span>HITS</span><strong data-hud="hits">00</strong></div>
              <div><span>SHOTS</span><strong data-hud="shots">00</strong></div>
            </div>
            <div class="live-divider"></div>
            <div class="live-last">
              <span data-hud="live-metric-label">AWAITING FIRST TRIAL</span>
              <strong data-hud="live-metric-value">—</strong>
              <small data-hud="live-metric-sub">—</small>
            </div>
          </div>
          <div class="game-timer" data-hud="timer">0:00 / 3:00</div>
          <span class="simulation-badge" data-hud="simulation-badge" hidden>SIM</span>
        </div>

        <div class="game-bottom">
          <span class="precision-fallback" data-hud="fallback-note" hidden></span>
          <span class="game-hint" data-hud="hint">GET READY</span>
          <span class="game-bottom-right">AimFixer / ${plan.mode} · local only</span>
        </div>

        <div class="game-overlay" data-hud="overlay" aria-live="polite"></div>
      </div>
    </section>
  `;
}

function hintFor(hud: DrillHudState): string {
  if (hud.phase === 'paused') return '';
  if (hud.phase === 'countdown' || hud.phase === 'stage-intro') {
    return hud.precisionMode === 'locked'
      ? 'PRECISION MODE ON · ESC TO PAUSE'
      : 'CURSOR MODE · POINTER LOCK RECOMMENDED';
  }
  if (hud.phase === 'waiting') return 'GET READY';
  if (hud.phase === 'active') {
    return hud.stageKind === 'tracking' ? 'KEEP THE CROSSHAIR ON THE TARGET' : 'CLICK THE TARGET · ONE SHOT';
  }
  return '';
}

function pauseTitle(reason: DrillHudState['pausedReason']): string {
  if (reason === 'pointer-lock') return 'Precision mode released.';
  if (reason === 'hidden') return 'The tab lost focus.';
  return 'Run paused.';
}
