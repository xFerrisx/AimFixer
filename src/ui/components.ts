import { deriveBaseline } from '../baseline/sensitivity';
import type { BaselineSettings } from '../baseline/types';
import { getPreset } from '../baseline/presets';
import { formatNumber, formatSens } from './format';
import { icon } from './icons';

export interface HeaderOptions {
  baseline: BaselineSettings | null;
  active?: 'calibrate' | 'tweak' | 'history' | null;
}

export function renderHeader(options: HeaderOptions): string {
  const baseline = options.baseline;
  const preset = getPreset(baseline?.gameId ?? 'valorant');
  const derived = baseline ? deriveBaseline(baseline) : null;
  const baselineLabel = baseline
    ? `${preset.shortName} · ${formatSens(baseline.sensitivity, preset)} · ${derived?.eDpi ?? '—'} eDPI`
    : 'Set baseline';

  return `
    <header class="topbar">
      <button class="brand" data-action="home" aria-label="AimFixer home">
        <span class="brand-mark">${icon('logo')}</span>
        <span class="brand-word">AIM<span>FIXER</span></span>
        <span class="brand-lab">LAB</span>
      </button>
      <nav class="topnav" aria-label="Primary">
        <button class="topnav-link ${options.active === 'calibrate' ? 'is-active' : ''}" data-action="start-calibration">Calibrate</button>
        <button class="topnav-link ${options.active === 'tweak' ? 'is-active' : ''}" data-action="open-tweak">Test tweak</button>
        <button class="topnav-link ${options.active === 'history' ? 'is-active' : ''}" data-action="open-history">History</button>
      </nav>
      <div class="topbar-actions">
        <button class="baseline-chip ${baseline ? '' : 'is-empty'}" data-action="open-baseline" title="Edit baseline">
          <span class="baseline-dot"></span>
          <span>${baselineLabel}</span>
          ${icon('sliders', 'icon icon-sm')}
        </button>
      </div>
    </header>
  `;
}

export function renderFooter(): string {
  return `
    <footer class="footer">
      <div class="footer-brand">
        <span class="brand-mark small">${icon('logo')}</span>
        <span>AimFixer</span>
      </div>
      <p class="footer-note">Local-first · no account · your data never leaves this browser.</p>
      <p class="footer-disclaimer">AimFixer offers behavioral guidance, not a perfect sensitivity formula. Test changes, keep what repeats.</p>
    </footer>
  `;
}

export function renderMiniGauge(percent: number, tone: 'accent' | 'mint' | 'coral' = 'accent'): string {
  return `<span class="mini-gauge tone-${tone}" aria-hidden="true"><span style="width:${Math.max(0, Math.min(100, percent))}%"></span></span>`;
}

export function renderBandGauge(params: {
  min: number;
  max: number;
  current: number;
  measured: number | null;
}): string {
  const { min, max, current, measured } = params;
  const values = [min, max, current, ...(measured === null ? [] : [measured])];
  const domainMin = Math.min(...values) * 0.92;
  const domainMax = Math.max(...values) * 1.08;
  const domainSpan = Math.max(0.1, domainMax - domainMin);
  const percent = (value: number): number =>
    Math.max(0, Math.min(100, ((value - domainMin) / domainSpan) * 100));
  const bandLeft = percent(min);
  const bandWidth = Math.max(2, percent(max) - bandLeft);
  const marker = percent(current);
  const measuredMarker = measured === null ? null : percent(measured);

  return `
    <div class="band-gauge" role="img" aria-label="Comfort band ${formatNumber(min, 1)} to ${formatNumber(max, 1)} centimetres per 360, current ${formatNumber(current, 1)}">
      <div class="band-track">
        <div class="band-zone" style="width:${bandWidth}%; left:${bandLeft}%"></div>
        <div class="band-current" style="left:${marker}%"><span></span></div>
        ${measuredMarker === null ? '' : `<div class="band-measured" style="left:${measuredMarker}%" title="Approximate measured cm/360"></div>`}
      </div>
      <div class="band-labels"><span>${formatNumber(min, 0)}</span><span>comfort band cm/360</span><span>${formatNumber(max, 0)}</span></div>
      <div class="band-current-label">you · ${formatNumber(current, 1)}</div>
    </div>
  `;
}

export function sectionEyebrow(index: string, label: string): string {
  return `<div class="eyebrow"><span>${index}</span>${label}</div>`;
}

export function scoreRing(score: number, grade: string): string {
  const angle = Math.max(0, Math.min(360, (score / 100) * 360));
  return `
    <div class="score-ring" style="--score-angle:${angle}deg" role="img" aria-label="AimFixer index ${score}, grade ${grade}">
      <div class="score-ring-inner">
        <span class="score-value">${Math.round(score)}</span>
        <span class="score-grade">${grade}</span>
      </div>
    </div>
  `;
}

export function metricValue(value: string, label: string, note?: string, tone?: string): string {
  return `
    <div class="metric">
      <span class="metric-label">${label}</span>
      <strong class="metric-value ${tone ?? ''}">${value}</strong>
      ${note ? `<span class="metric-note">${note}</span>` : ''}
    </div>
  `;
}
