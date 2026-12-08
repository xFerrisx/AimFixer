import type { GamePreset } from '../baseline/types';

export function formatSens(value: number, preset: GamePreset): string {
  const digits = preset.sensitivityStep < 0.01 ? 3 : preset.sensitivityStep < 0.1 ? 2 : 1;
  return value.toFixed(digits);
}

export function formatNumber(value: number | null, digits = 1, fallback = '—'): string {
  if (value === null || !Number.isFinite(value)) return fallback;
  return value.toFixed(digits);
}

export function formatMs(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—';
  return `${Math.round(value)} ms`;
}

export function formatPx(value: number | null, digits = 0): string {
  if (value === null || !Number.isFinite(value)) return '—';
  return `${value.toFixed(digits)} px`;
}

export function formatRadii(value: number | null, digits = 2): string {
  if (value === null || !Number.isFinite(value)) return '—';
  return `${value.toFixed(digits)} R`;
}

export function formatPct(value: number | null, digits = 0): string {
  if (value === null || !Number.isFinite(value)) return '—';
  return `${value.toFixed(digits)}%`;
}

export function formatSignedPct(value: number): string {
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(0)}%`;
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Unknown date';
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

export function formatRelativeDate(iso: string): string {
  const date = new Date(iso).getTime();
  if (!Number.isFinite(date)) return 'Unknown';
  const diff = Date.now() - date;
  const minutes = Math.round(diff / 60_000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(new Date(date));
}

export function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.round(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export function scoreGradeAria(score: number): string {
  return `${score} out of 100`;
}

export function pluralize(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

export function sessionKindLabel(kind: 'calibration' | 'practice' | 'tweak-before' | 'tweak-after'): string {
  if (kind === 'calibration') return 'Calibration';
  if (kind === 'practice') return 'Practice';
  if (kind === 'tweak-before') return 'Tweak · A';
  return 'Tweak · B';
}

export function bandStatusLabel(status: 'below' | 'within' | 'above'): string {
  if (status === 'below') return 'Quicker than band';
  if (status === 'above') return 'Slower than band';
  return 'Inside broad band';
}
