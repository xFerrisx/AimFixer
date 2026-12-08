import { DEFAULT_BASELINE, getPreset, GAME_PRESETS } from '../baseline/presets';
import { deriveBaseline, describeBandPosition } from '../baseline/sensitivity';
import type { BaselineSettings } from '../baseline/types';
import type { StoredSession } from '../storage/sessionTypes';
import type { AdvisorResult } from '../advisor/types';
import { formatDateTime, formatNumber, formatPct, formatSens, sessionKindLabel } from './format';
import { icon } from './icons';

export type BaselineIntent = 'save' | 'calibration' | 'practice';

export function renderBaselineModal(
  baseline: BaselineSettings | null,
  intent: BaselineIntent,
): string {
  const preset = getPreset(baseline?.gameId ?? DEFAULT_BASELINE.gameId);
  const current = baseline ?? {
    ...DEFAULT_BASELINE,
    gameId: preset.id,
    sensitivity: preset.defaultSensitivity,
    updatedAt: new Date().toISOString(),
  };
  const derived = deriveBaseline(current);
  const primaryLabel =
    intent === 'calibration'
      ? 'Save & start calibration'
      : intent === 'practice'
        ? 'Save & start tune-up'
        : 'Save baseline';

  return `
    <div class="modal-backdrop" data-modal-backdrop>
      <section class="modal baseline-modal" role="dialog" aria-modal="true" aria-labelledby="baseline-title">
        <button class="modal-close" data-action="close-modal" aria-label="Close">${icon('close')}</button>
        <div class="modal-head">
          <p class="eyebrow"><span class="pulse-dot"></span>Baseline setup</p>
          <h2 id="baseline-title">Give the numbers context.</h2>
          <p>These only frame eDPI, approximate cm/360, and your comfort band. They do not change the drill. All fields stay in this browser.</p>
        </div>
        <form data-form="baseline" data-intent="${intent}">
          <fieldset class="field-group">
            <legend class="field-label">Game preset</legend>
            <div class="preset-grid">
              ${GAME_PRESETS.map(
                (presetOption) => `
                <label class="preset-option">
                  <input type="radio" name="gameId" value="${presetOption.id}" ${presetOption.id === current.gameId ? 'checked' : ''} />
                  <span class="preset-card">
                    <span class="preset-short">${presetOption.shortName}</span>
                    <span class="preset-name">${presetOption.name}</span>
                    <span class="preset-band">${presetOption.comfortBandCm360.min}–${presetOption.comfortBandCm360.max} cm band</span>
                  </span>
                </label>
              `,
              ).join('')}
            </div>
          </fieldset>

          <div class="form-grid">
            <label class="field">
              <span class="field-label">In-game sensitivity</span>
              <span class="input-wrap"><input name="sensitivity" type="number" min="0.001" max="1000" step="${preset.sensitivityStep}" value="${current.sensitivity}" inputmode="decimal" required /><span class="input-suffix" data-sens-unit>${preset.sensitivityUnit}</span></span>
            </label>
            <label class="field">
              <span class="field-label">Mouse DPI</span>
              <span class="input-wrap"><input name="dpi" type="number" min="50" max="64000" step="50" value="${current.dpi}" inputmode="numeric" required /><span class="input-suffix">DPI</span></span>
            </label>
            <label class="field">
              <span class="field-label">Mousepad width</span>
              <span class="input-wrap"><input name="mousepadWidthCm" type="number" min="10" max="150" step="1" value="${current.mousepadWidthCm}" inputmode="numeric" required /><span class="input-suffix">cm</span></span>
            </label>
          </div>

          <div class="baseline-preview" aria-live="polite">
            <div><span>eDPI</span><strong data-preview="edpi">${derived.eDpi.toLocaleString()}</strong></div>
            <div><span>Approx. cm/360</span><strong data-preview="cm360">${formatNumber(derived.cm360, 1)}</strong></div>
            <div><span>Broad preset band</span><strong data-preview="band">${derived.presetBand.min}–${derived.presetBand.max} cm</strong></div>
          </div>
          <p class="preview-note" data-preview="note">${describeBandPosition(derived.bandPosition)} · cm/360 is approximate and depends on game patches and FOV.</p>
          <p class="form-error" data-form-error role="alert"></p>

          <div class="modal-actions modal-actions-split">
            <button type="button" class="text-action subtle" data-action="use-default-baseline">Use defaults</button>
            <div>
              <button type="button" class="btn btn-quiet" data-action="close-modal">Cancel</button>
              <button type="submit" class="btn btn-primary">${icon('play')} ${primaryLabel}</button>
            </div>
          </div>
        </form>
      </section>
    </div>
  `;
}

export interface TweakModalData {
  baseline: BaselineSettings;
  advisor: AdvisorResult | null;
}

export function renderTweakModal(data: TweakModalData): string {
  const preset = getPreset(data.baseline.gameId);
  const derived = deriveBaseline(data.baseline);
  const suggested =
    data.advisor && data.advisor.direction !== 'hold'
      ? data.advisor.nudgePct
      : 5;
  const nudge = suggested === 0 ? 5 : suggested;
  const adviceLine = data.advisor
    ? data.advisor.direction === 'hold'
      ? 'Latest read: hold / build consistency. You can still A/B a small nudge to challenge that conclusion.'
      : `Latest read: test ${data.advisor.direction === 'decrease' ? 'lower' : 'higher'} by ${Math.abs(data.advisor.nudgePct)}% (${data.advisor.confidence} confidence).`
    : 'No calibration advice yet. A/B mode still works — it simply compares two blocks side by side.';

  return `
    <div class="modal-backdrop" data-modal-backdrop>
      <section class="modal tweak-modal" role="dialog" aria-modal="true" aria-labelledby="tweak-title">
        <button class="modal-close" data-action="close-modal" aria-label="Close">${icon('close')}</button>
        <div class="modal-head">
          <p class="eyebrow"><span class="pulse-dot"></span>A/B tweak test</p>
          <h2 id="tweak-title">Change one variable. Prove it.</h2>
          <p>Two short blocks. Same target sequence. Block A uses your current sensitivity, Block B simulates the nudge by scaling cursor travel per pointer delta.</p>
        </div>
        <form data-form="tweak">
          <div class="advice-strip">
            ${icon('spark', 'icon')}
            <p>${adviceLine}</p>
          </div>

          <div class="tweak-slider-block">
            <div class="tweak-slider-head">
              <span class="field-label">Simulated sensitivity change</span>
              <output class="nudge-value" data-nudge-output>${nudge > 0 ? '+' : ''}${nudge}%</output>
            </div>
            <input class="nudge-range" name="nudge" type="range" min="-10" max="10" step="1" value="${nudge}" aria-label="Simulated sensitivity change percentage" />
            <div class="range-labels"><span>−10% lower</span><span>0</span><span>+10% higher</span></div>
          </div>

          <div class="ab-grid">
            <div class="ab-card">
              <span class="ab-label">Block A</span>
              <strong>Current sens</strong>
              <span>${formatSens(data.baseline.sensitivity, preset)} ${preset.sensitivityUnit} · ${derived.eDpi.toLocaleString()} eDPI</span>
              <span class="ab-duration">≈ 50 seconds</span>
            </div>
            <div class="ab-arrow" aria-hidden="true">${icon('arrow')}</div>
            <div class="ab-card ab-card-candidate">
              <span class="ab-label">Block B</span>
              <strong data-ab-sens>Candidate ${nudge > 0 ? '+' : ''}${nudge}%</strong>
              <span data-ab-note>Simulated in-browser cursor scale</span>
              <span class="ab-duration">≈ 50 seconds</span>
            </div>
          </div>

          <ul class="modal-checklist">
            <li>${icon('lock', 'icon icon-sm')} Precision mode recommended. If pointer lock is unavailable, simulation will be weaker and the report will flag it.</li>
            <li>${icon('info', 'icon icon-sm')} A/B is a screen-space approximation — it cannot clone your game's FOV, acceleration, or frame pacing.</li>
            <li>${icon('shield', 'icon icon-sm')} Keep a change only if it repeats across several real sessions.</li>
          </ul>
          <p class="form-error" data-form-error role="alert"></p>

          <div class="modal-actions">
            <button type="button" class="btn btn-quiet" data-action="close-modal">Cancel</button>
            <button type="submit" class="btn btn-primary">${icon('play')} Start A/B test</button>
          </div>
        </form>
      </section>
    </div>
  `;
}

export function renderHistoryModal(sessions: StoredSession[]): string {
  return `
    <div class="modal-backdrop" data-modal-backdrop>
      <section class="modal history-modal" role="dialog" aria-modal="true" aria-labelledby="history-title">
        <button class="modal-close" data-action="close-modal" aria-label="Close">${icon('close')}</button>
        <div class="modal-head history-head">
          <div>
            <p class="eyebrow"><span class="pulse-dot"></span>Local history</p>
            <h2 id="history-title">Your runs, on your machine.</h2>
            <p>Stored in localStorage. Raw pointer traces are never persisted — only summarized results.</p>
          </div>
          <div class="history-actions">
            <button class="btn btn-quiet" data-action="export-history" ${sessions.length === 0 ? 'disabled' : ''}>${icon('download')} Export JSON</button>
            <button class="btn btn-danger-quiet" data-action="clear-history" ${sessions.length === 0 ? 'disabled' : ''}>${icon('trash')} Clear</button>
          </div>
        </div>
        ${
          sessions.length === 0
            ? `<div class="history-empty"><div class="empty-mark">${icon('history')}</div><p>No sessions yet. A calibration will appear here.</p><button class="btn btn-primary" data-action="start-calibration">Run calibration</button></div>`
            : `<div class="history-list">
                ${sessions
                  .map(
                    (session) => `
                    <div class="history-row">
                      <div class="history-type">
                        <span class="history-kind kind-${session.kind}">${sessionKindLabel(session.kind)}</span>
                        <span class="history-date">${formatDateTime(session.completedAt)}</span>
                      </div>
                      <div class="history-score"><strong>${Math.round(session.metrics.score)}</strong><span>${session.metrics.grade}</span></div>
                      <div class="history-stat"><span>Accuracy</span><strong>${formatPct(session.metrics.accuracyPct)}</strong></div>
                      <div class="history-stat"><span>Flick error</span><strong>${formatNumber(session.metrics.medianInitialErrorPx, 0)} px</strong></div>
                      <div class="history-verdict">${session.advisor ? session.advisor.headline : session.kind === 'tweak-before' || session.kind === 'tweak-after' ? 'A/B block' : 'Practice run'}</div>
                      <div class="history-row-actions">
                        <button class="icon-btn" data-action="view-session" data-session-id="${session.id}" title="Open report" aria-label="Open report">${icon('arrowUpRight')}</button>
                        <button class="icon-btn danger" data-action="delete-session" data-session-id="${session.id}" title="Delete session" aria-label="Delete session">${icon('trash')}</button>
                      </div>
                    </div>
                  `,
                  )
                  .join('')}
              </div>`
        }
      </section>
    </div>
  `;
}

export function updateBaselinePreview(form: HTMLFormElement): void {
  const data = new FormData(form);
  const gameId = String(data.get('gameId') ?? DEFAULT_BASELINE.gameId);
  const preset = getPreset(gameId);
  const sensitivity = Number(data.get('sensitivity'));
  const dpi = Number(data.get('dpi'));
  const mousepadWidthCm = Number(data.get('mousepadWidthCm'));
  if (!Number.isFinite(sensitivity) || !Number.isFinite(dpi) || !Number.isFinite(mousepadWidthCm)) {
    return;
  }
  const derived = deriveBaseline({
    gameId,
    sensitivity,
    dpi,
    mousepadWidthCm,
    updatedAt: new Date().toISOString(),
  });
  setText(form, '[data-preview="edpi"]', derived.eDpi.toLocaleString());
  setText(form, '[data-preview="cm360"]', formatNumber(derived.cm360, 1));
  setText(
    form,
    '[data-preview="band"]',
    `${formatNumber(derived.presetBand.min, 0)}–${formatNumber(derived.presetBand.max, 0)} cm`,
  );
  setText(
    form,
    '[data-preview="note"]',
    `${describeBandPosition(derived.bandPosition)} · cm/360 is approximate and depends on game patches and FOV.`,
  );
  const unit = form.querySelector<HTMLElement>('[data-sens-unit]');
  if (unit) unit.textContent = preset.sensitivityUnit;
  const field = form.querySelector<HTMLInputElement>('input[name="sensitivity"]');
  if (field) field.step = String(preset.sensitivityStep);
}

function setText(root: ParentNode, selector: string, text: string): void {
  const element = root.querySelector<HTMLElement>(selector);
  if (element) element.textContent = text;
}
