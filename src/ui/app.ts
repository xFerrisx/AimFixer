import { recommendSensitivity } from '../advisor/advisor';
import { getPreset, DEFAULT_BASELINE, GAME_PRESETS } from '../baseline/presets';
import type { BaselineSettings } from '../baseline/types';
import { createCalibrationPlan, createPracticePlan, createTweakPlan, type DrillPlan } from '../drills/plans';
import type { DrillResult } from '../drills/engine';
import { randomSeed } from '../drills/rng';
import { isFlickMetrics } from '../metrics/sessionMetrics';
import { compareTweakSessions } from '../metrics/tweakCompare';
import {
  clearSessions,
  deleteSession,
  exportSessionsJson,
  loadBaseline,
  loadSessions,
  saveBaseline,
  saveSession,
} from '../storage/storage';
import type { SessionKind, StoredSession } from '../storage/sessionTypes';
import { GameView } from './gameView';
import { renderHome } from './homeView';
import {
  renderBaselineModal,
  renderHistoryModal,
  renderTweakModal,
  updateBaselinePreview,
  type BaselineIntent,
} from './modals';
import { renderSessionReport, renderTweakReport } from './summaryView';
import { formatDuration, formatNumber, formatPct, formatSens } from './format';
import { icon } from './icons';

type ViewMode = 'home' | 'summary' | 'tweak-report' | 'rest';
type ModalMode = 'baseline' | 'tweak' | 'history' | null;
type DrillPhase = 'before' | 'after' | null;

interface TweakState {
  nudgePct: number;
  seed: number;
  before: DrillResult | null;
}

export class App {
  private readonly viewRoot: HTMLElement;
  private readonly modalRoot: HTMLElement;
  private readonly toastRoot: HTMLElement;
  private baseline: BaselineSettings | null;
  private sessions: StoredSession[];
  private modal: ModalMode = null;
  private modalIntent: BaselineIntent = 'save';
  private gameView: GameView | null = null;
  private pendingDrillPhase: DrillPhase = null;
  private tweakState: TweakState | null = null;
  private viewMode: ViewMode = 'home';
  private currentSessionId: string | null = null;
  private toastTimer: number | null = null;

  constructor(root: HTMLElement) {
    root.innerHTML = `
      <div id="view-root"></div>
      <div id="modal-root"></div>
      <div id="toast-root" class="toast-root" aria-live="polite" aria-atomic="true"></div>
    `;
    this.viewRoot = root.querySelector<HTMLElement>('#view-root')!;
    this.modalRoot = root.querySelector<HTMLElement>('#modal-root')!;
    this.toastRoot = root.querySelector<HTMLElement>('#toast-root')!;
    this.baseline = loadBaseline();
    this.sessions = loadSessions();

    this.viewRoot.addEventListener('click', this.handleViewClick);
    this.modalRoot.addEventListener('click', this.handleModalClick);
    this.modalRoot.addEventListener('submit', this.handleModalSubmit);
    this.modalRoot.addEventListener('input', this.handleModalInput);
    this.modalRoot.addEventListener('change', this.handleModalChange);
    document.addEventListener('keydown', this.handleGlobalKeyDown);

    this.showHome();
  }

  private showHome(): void {
    this.destroyGame();
    this.closeModal();
    this.viewMode = 'home';
    this.currentSessionId = null;
    this.pendingDrillPhase = null;
    this.tweakState = null;
    this.viewRoot.innerHTML = renderHome({
      baseline: this.baseline,
      sessions: this.sessions,
    });
    document.body.classList.remove('is-playing');
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  private effectiveBaseline(): BaselineSettings {
    return this.baseline ?? { ...DEFAULT_BASELINE, updatedAt: new Date().toISOString() };
  }

  private startCalibration(): void {
    if (!this.baseline) {
      this.openBaselineModal('calibration');
      return;
    }
    this.startPlan(createCalibrationPlan());
  }

  private startPractice(): void {
    if (!this.baseline) {
      this.openBaselineModal('practice');
      return;
    }
    this.startPlan(createPracticePlan());
  }

  private startPlan(plan: DrillPlan, phase: DrillPhase = null): void {
    this.closeModal();
    this.destroyGame();
    this.pendingDrillPhase = phase;
    this.viewMode = 'home';
    document.body.classList.add('is-playing');
    this.viewRoot.innerHTML = '';
    this.gameView = new GameView(this.viewRoot, plan, this.effectiveBaseline(), {
      onComplete: (result) => this.handleDrillComplete(result),
      onExit: () => {
        this.destroyGame();
        this.showHome();
        this.showToast('Run ended. This session was not saved.', 'warn');
      },
      onNotice: (message, tone) => this.showToast(message, tone),
    });
  }

  private handleDrillComplete(result: DrillResult): void {
    const phase = this.pendingDrillPhase;
    this.destroyGame();
    document.body.classList.remove('is-playing');

    if (result.plan.mode === 'tweak' && phase === 'before') {
      this.tweakState = {
        nudgePct: result.plan.nudgePct ?? 0,
        seed: result.plan.seed,
        before: result,
      };
      this.showTweakRest(result);
      return;
    }

    if (result.plan.mode === 'tweak' && phase === 'after' && this.tweakState?.before) {
      const before = this.tweakState.before;
      const beforeSession = this.makeStoredSession(before, 'tweak-before', null);
      const afterSession = this.makeStoredSession(result, 'tweak-after', null);
      this.sessions = saveSession(beforeSession);
      this.sessions = saveSession(afterSession);
      const comparison = compareTweakSessions(
        before.metrics,
        result.metrics,
        this.tweakState.nudgePct,
      );
      this.viewMode = 'tweak-report';
      this.pendingDrillPhase = null;
      this.tweakState = null;
      this.currentSessionId = null;
      this.viewRoot.innerHTML = renderTweakReport({
        before: beforeSession,
        after: afterSession,
        comparison,
        nudgePct: result.plan.nudgePct ?? 0,
      });
      window.scrollTo({ top: 0, behavior: 'instant' });
      return;
    }

    const flicks = result.trials
      .map((trial) => trial.metrics)
      .filter(isFlickMetrics);
    const advisor = recommendSensitivity({
      baseline: this.effectiveBaseline(),
      preset: getPreset(this.effectiveBaseline().gameId),
      metrics: result.metrics,
      flicks,
    });
    const kind: SessionKind = result.plan.mode === 'practice' ? 'practice' : 'calibration';
    const session = this.makeStoredSession(result, kind, advisor);
    this.sessions = saveSession(session);
    this.pendingDrillPhase = null;
    this.tweakState = null;
    this.showSummary(session);
  }

  private showSummary(session: StoredSession): void {
    this.destroyGame();
    this.closeModal();
    this.viewMode = 'summary';
    this.currentSessionId = session.id;
    this.viewRoot.innerHTML = renderSessionReport(session);
    document.body.classList.remove('is-playing');
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  private showTweakRest(result: DrillResult): void {
    this.destroyGame();
    this.viewMode = 'rest';
    const nudge = this.tweakState?.nudgePct ?? 5;
    const precisionWarning = result.pointerLockedShare < 0.6;
    this.viewRoot.innerHTML = `
      <div class="site-shell rest-shell">
        <header class="topbar">
          <button class="brand" data-action="home" aria-label="AimFixer home">
            <span class="brand-mark">${icon('logo')}</span>
            <span class="brand-word">AIM<span>FIXER</span></span>
            <span class="brand-lab">LAB</span>
          </button>
          <div class="rest-top-status"><span class="pulse-dot"></span>A/B test in progress</div>
          <span class="rest-step">BLOCK A / B</span>
        </header>
        <main class="rest-main">
          <section class="rest-card">
            <div class="rest-visual" aria-hidden="true"><span>${icon('pause')}</span></div>
            <p class="eyebrow"><span class="pulse-dot"></span>Intermission / shake it out</p>
            <h1>Block A is in the books.</h1>
            <p class="rest-lead">Stand up, uncross your arm, and take 30–60 seconds. Block B uses the same target sequence with a ${nudge > 0 ? '+' : '−'}${Math.abs(nudge)}% simulated sensitivity change. The comparison only works if both blocks get a fair effort.</p>
            <div class="rest-stats">
              <div><span>Block A index</span><strong>${Math.round(result.metrics.score)}</strong></div>
              <div><span>Flick accuracy</span><strong>${formatPct(result.metrics.accuracyPct)}</strong></div>
              <div><span>First-flick error</span><strong>${formatNumber(result.metrics.medianInitialErrorPx, 0)} px</strong></div>
              <div><span>Precision lock</span><strong>${formatPct(result.pointerLockedShare * 100)}</strong></div>
            </div>
            ${
              precisionWarning
                ? `<div class="rest-warning">${icon('info')}<p>Pointer Lock was active for less than 60% of Block A. The simulated sensitivity change may not behave as intended. Block B will still run, but the comparison will be flagged as screen-space only.</p></div>`
                : `<div class="rest-ok">${icon('check')}<p>Precision mode was active for Block A. Keep the same setup for Block B.</p></div>`
            }
            <div class="rest-actions">
              <button class="btn btn-primary btn-lg" data-action="start-tweak-b">${icon('play')} Start Block B ${icon('arrow', 'icon icon-arrow')}</button>
              <button class="btn btn-quiet" data-action="cancel-tweak">Abandon test</button>
            </div>
            <p class="rest-foot">Estimated Block B: ${formatDuration(result.plan.estimatedSeconds * 1000)} · results are saved only when both blocks finish.</p>
          </section>
        </main>
      </div>
    `;
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  private startTweakBlockB(): void {
    if (!this.tweakState) {
      this.showHome();
      return;
    }
    const plan = createTweakPlan(
      this.tweakState.nudgePct,
      'after',
      this.tweakState.seed,
    );
    this.startPlan(plan, 'after');
  }

  private makeStoredSession(
    result: DrillResult,
    kind: SessionKind,
    advisor: StoredSession['advisor'],
  ): StoredSession {
    const baseline = this.effectiveBaseline();
    return {
      id: createId(kind),
      kind,
      createdAt: result.startedAt,
      completedAt: result.completedAt,
      durationMs: result.durationMs,
      planId: result.plan.id,
      baseline,
      simulationFactor: result.plan.simulationFactor,
      nudgePct: result.plan.nudgePct,
      pointerLockedShare: result.pointerLockedShare,
      metrics: result.metrics,
      advisor,
      trials: result.trials,
    };
  }

  private openBaselineModal(intent: BaselineIntent): void {
    this.modal = 'baseline';
    this.modalIntent = intent;
    const baseline = this.baseline ?? {
      ...DEFAULT_BASELINE,
      gameId: DEFAULT_BASELINE.gameId,
      sensitivity: getPreset(DEFAULT_BASELINE.gameId).defaultSensitivity,
      updatedAt: new Date().toISOString(),
    };
    this.modalRoot.innerHTML = renderBaselineModal(baseline, intent);
    this.prepareModal();
  }

  private openTweakModal(prefillNudge: number | null = null): void {
    if (!this.baseline) {
      this.openBaselineModal('save');
      this.showToast('Set a baseline first. A/B mode needs your current sensitivity.', 'warn');
      return;
    }
    const advisor = this.sessions.find((session) => session.advisor !== null)?.advisor ?? null;
    this.modal = 'tweak';
    this.modalRoot.innerHTML = renderTweakModal({
      baseline: this.baseline,
      advisor,
    });
    this.prepareModal();
    if (prefillNudge !== null) {
      const slider = this.modalRoot.querySelector<HTMLInputElement>('input[name="nudge"]');
      if (slider) {
        slider.value = String(prefillNudge);
        this.updateTweakSlider(slider);
      }
    }
  }

  private openHistoryModal(): void {
    this.modal = 'history';
    this.modalRoot.innerHTML = renderHistoryModal(this.sessions);
    this.prepareModal();
  }

  private closeModal(): void {
    this.modal = null;
    this.modalRoot.innerHTML = '';
    document.body.classList.remove('has-modal');
  }

  private prepareModal(): void {
    document.body.classList.add('has-modal');
    const focusTarget = this.modalRoot.querySelector<HTMLElement>(
      'input[name="sensitivity"], input[name="nudge"], .modal-close',
    );
    window.setTimeout(() => focusTarget?.focus(), 40);
  }

  private handleViewClick = (event: MouseEvent): void => {
    const actionTarget = (event.target as Element | null)?.closest<HTMLElement>('[data-action]');
    if (!actionTarget) return;
    const action = actionTarget.dataset.action;
    if (!action) return;

    if (action === 'home') {
      this.showHome();
    } else if (action === 'start-calibration') {
      this.startCalibration();
    } else if (action === 'start-practice') {
      this.startPractice();
    } else if (action === 'open-baseline') {
      this.openBaselineModal('save');
    } else if (action === 'open-tweak') {
      const prefill = actionTarget.dataset.nudge;
      this.openTweakModal(prefill === undefined ? null : Number(prefill));
    } else if (action === 'open-history') {
      this.openHistoryModal();
    } else if (action === 'view-session') {
      const id = actionTarget.dataset.sessionId;
      const session = this.sessions.find((item) => item.id === id);
      if (session) {
        this.closeModal();
        this.showSummary(session);
      }
    } else if (action === 'start-tweak-b') {
      this.startTweakBlockB();
    } else if (action === 'cancel-tweak') {
      this.tweakState = null;
      this.pendingDrillPhase = null;
      this.showHome();
      this.showToast('A/B test abandoned. Nothing new was saved.', 'warn');
    }
  };

  private handleModalClick = (event: MouseEvent): void => {
    const target = event.target as Element | null;
    if (!target) return;
    if (target === this.modalRoot.querySelector('[data-modal-backdrop]')) {
      this.closeModal();
      return;
    }
    const actionTarget = target.closest<HTMLElement>('[data-action]');
    if (!actionTarget) return;
    const action = actionTarget.dataset.action;
    if (action === 'close-modal') {
      this.closeModal();
    } else if (action === 'use-default-baseline') {
      const defaults: BaselineSettings = {
        ...DEFAULT_BASELINE,
        sensitivity: getPreset(DEFAULT_BASELINE.gameId).defaultSensitivity,
        updatedAt: new Date().toISOString(),
      };
      this.baseline = defaults;
      saveBaseline(defaults);
      const intent = this.modalIntent;
      this.closeModal();
      this.afterBaselineSaved(intent);
    } else if (action === 'export-history') {
      this.exportHistory();
    } else if (action === 'clear-history') {
      if (window.confirm('Clear all locally stored AimFixer sessions? This cannot be undone.')) {
        clearSessions();
        this.sessions = [];
        this.openHistoryModal();
        this.showToast('Local history cleared.');
      }
    } else if (action === 'delete-session') {
      const id = actionTarget.dataset.sessionId;
      if (!id) return;
      if (window.confirm('Delete this session from local history?')) {
        this.sessions = deleteSession(id);
        this.openHistoryModal();
        this.showToast('Session deleted.');
      }
    } else if (action === 'view-session') {
      const id = actionTarget.dataset.sessionId;
      const session = this.sessions.find((item) => item.id === id);
      if (session) {
        this.closeModal();
        this.showSummary(session);
      }
    } else if (action === 'start-calibration') {
      this.closeModal();
      this.startCalibration();
    }
  };

  private handleModalSubmit = (event: SubmitEvent): void => {
    const form = event.target as HTMLFormElement;
    if (!form || !(form instanceof HTMLFormElement)) return;
    event.preventDefault();
    if (form.dataset.form === 'baseline') {
      this.submitBaseline(form);
    } else if (form.dataset.form === 'tweak') {
      this.submitTweak(form);
    }
  };

  private handleModalInput = (event: Event): void => {
    const input = event.target as HTMLInputElement | null;
    if (!input) return;
    if (input.name === 'nudge' && input.type === 'range') {
      this.updateTweakSlider(input);
    }
    const form = input.closest<HTMLFormElement>('form[data-form="baseline"]');
    if (form) updateBaselinePreview(form);
  };

  private handleModalChange = (event: Event): void => {
    const input = event.target as HTMLInputElement | null;
    if (!input) return;
    if (input.type === 'radio' && input.name === 'gameId') {
      const form = input.closest<HTMLFormElement>('form[data-form="baseline"]');
      if (form) {
        const preset = getPreset(input.value);
        const sensitivity = form.querySelector<HTMLInputElement>('input[name="sensitivity"]');
        if (sensitivity) {
          sensitivity.step = String(preset.sensitivityStep);
          // Only move the value when it still matches another preset's default;
          // this avoids clobbering a number the user deliberately entered.
          const previousDefaults = GAME_PRESETS.map((item) => String(item.defaultSensitivity));
          if (previousDefaults.includes(sensitivity.value)) {
            sensitivity.value = String(preset.defaultSensitivity);
          }
        }
        updateBaselinePreview(form);
      }
    }
  };

  private submitBaseline(form: HTMLFormElement): void {
    const data = new FormData(form);
    const gameId = String(data.get('gameId') ?? '');
    const sensitivity = Number(data.get('sensitivity'));
    const dpi = Number(data.get('dpi'));
    const mousepadWidthCm = Number(data.get('mousepadWidthCm'));
    const error = form.querySelector<HTMLElement>('[data-form-error]');
    const presetExists = GAME_PRESETS.some((preset) => preset.id === gameId);

    if (!presetExists) {
      this.setFormError(error, 'Choose a game preset.');
      return;
    }
    if (!Number.isFinite(sensitivity) || sensitivity <= 0 || sensitivity > 1000) {
      this.setFormError(error, 'Enter an in-game sensitivity between 0.001 and 1000.');
      return;
    }
    if (!Number.isFinite(dpi) || dpi < 50 || dpi > 64000) {
      this.setFormError(error, 'Enter a DPI between 50 and 64,000.');
      return;
    }
    if (!Number.isFinite(mousepadWidthCm) || mousepadWidthCm < 10 || mousepadWidthCm > 150) {
      this.setFormError(error, 'Enter a mousepad width between 10 and 150 cm.');
      return;
    }

    const baseline: BaselineSettings = {
      gameId,
      sensitivity,
      dpi,
      mousepadWidthCm,
      updatedAt: new Date().toISOString(),
    };
    this.baseline = baseline;
    saveBaseline(baseline);
    const intent = this.modalIntent;
    this.closeModal();
    this.showToast('Baseline saved. cm/360 and comfort context updated.');
    this.afterBaselineSaved(intent);
  }

  private afterBaselineSaved(intent: BaselineIntent): void {
    if (intent === 'calibration') {
      this.startPlan(createCalibrationPlan());
    } else if (intent === 'practice') {
      this.startPlan(createPracticePlan());
    } else if (this.viewMode === 'home') {
      this.viewRoot.innerHTML = renderHome({
        baseline: this.baseline,
        sessions: this.sessions,
      });
    } else if (this.viewMode === 'summary' && this.currentSessionId) {
      const session = this.sessions.find((item) => item.id === this.currentSessionId);
      if (session) {
        this.viewRoot.innerHTML = renderSessionReport(session);
      }
    }
  }

  private submitTweak(form: HTMLFormElement): void {
    if (!this.baseline) {
      this.closeModal();
      this.openBaselineModal('save');
      this.showToast('Set a baseline before running an A/B test.', 'warn');
      return;
    }
    const data = new FormData(form);
    const nudge = Number(data.get('nudge'));
    const error = form.querySelector<HTMLElement>('[data-form-error]');
    if (!Number.isFinite(nudge) || Math.abs(nudge) < 1 || Math.abs(nudge) > 10) {
      this.setFormError(error, 'Choose a non-zero nudge between −10% and +10%.');
      return;
    }
    this.closeModal();
    this.tweakState = {
      nudgePct: Math.round(nudge),
      seed: randomSeed(),
      before: null,
    };
    this.startPlan(
      createTweakPlan(Math.round(nudge), 'before', this.tweakState.seed),
      'before',
    );
  }

  private updateTweakSlider(input: HTMLInputElement): void {
    const value = Number(input.value);
    const output = this.modalRoot.querySelector<HTMLElement>('[data-nudge-output]');
    if (output) output.textContent = `${value > 0 ? '+' : ''}${value}%`;
    const abSens = this.modalRoot.querySelector<HTMLElement>('[data-ab-sens]');
    if (abSens) {
      abSens.textContent = value === 0
        ? 'No change (pick a nudge)'
        : `Candidate ${value > 0 ? '+' : ''}${value}%`;
    }
    const abNote = this.modalRoot.querySelector<HTMLElement>('[data-ab-note]');
    if (abNote) {
      const preset = getPreset(this.baseline?.gameId ?? 'valorant');
      abNote.textContent = value === 0
        ? 'A/B needs a non-zero change'
        : `≈ ${formatSens(this.baseline ? this.baseline.sensitivity * (1 + value / 100) : 0, preset)} in-game sens · simulated`;
    }
  }

  private setFormError(element: HTMLElement | null, message: string): void {
    if (element) {
      element.textContent = message;
      element.classList.add('is-visible');
    }
  }

  private exportHistory(): void {
    if (this.sessions.length === 0) return;
    const blob = new Blob([exportSessionsJson()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `aimfixer-history-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    this.showToast('History exported as JSON.');
  }

  private destroyGame(): void {
    this.gameView?.destroy();
    this.gameView = null;
    document.body.classList.remove('is-playing');
  }

  private handleGlobalKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape' && this.modal !== null) {
      this.closeModal();
    }
  };

  private showToast(message: string, tone: 'info' | 'warn' = 'info'): void {
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
    }
    const toast = document.createElement('div');
    toast.className = `toast toast-${tone}`;
    toast.innerHTML = `${icon(tone === 'warn' ? 'info' : 'check')}<span class="toast-text"></span>`;
    const text = toast.querySelector<HTMLElement>('.toast-text');
    if (text) text.textContent = message;
    this.toastRoot.replaceChildren(toast);
    requestAnimationFrame(() => toast.classList.add('is-visible'));
    this.toastTimer = window.setTimeout(() => {
      toast.classList.remove('is-visible');
      window.setTimeout(() => toast.remove(), 250);
      this.toastTimer = null;
    }, 4200);
  }
}

function createId(prefix: SessionKind): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}
