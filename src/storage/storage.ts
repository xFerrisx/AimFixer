import { GAME_PRESETS } from '../baseline/presets';
import type { BaselineSettings } from '../baseline/types';
import type { StoredSession } from './sessionTypes';

const BASELINE_KEY = 'aimfixer.baseline.v1';
const SESSIONS_KEY = 'aimfixer.sessions.v1';
const SESSION_LIMIT = 40;

function storage(): Storage | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage;
  } catch {
    return null;
  }
}

export function loadBaseline(): BaselineSettings | null {
  const store = storage();
  if (!store) return null;
  try {
    const raw = store.getItem(BASELINE_KEY);
    if (!raw) return null;
    return validateBaseline(JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

export function saveBaseline(baseline: BaselineSettings): void {
  const store = storage();
  if (!store) return;
  try {
    store.setItem(
      BASELINE_KEY,
      JSON.stringify({ ...baseline, updatedAt: new Date().toISOString() }),
    );
  } catch {
    // Quota or privacy mode failures should not break a local drill.
  }
}

export function validateBaseline(value: unknown): BaselineSettings | null {
  if (!value || typeof value !== 'object') return null;
  const candidate = value as Record<string, unknown>;
  const gameId = typeof candidate.gameId === 'string' ? candidate.gameId : '';
  const gameExists = GAME_PRESETS.some((preset) => preset.id === gameId);
  const sensitivity = Number(candidate.sensitivity);
  const dpi = Number(candidate.dpi);
  const mousepadWidthCm = Number(candidate.mousepadWidthCm);

  if (
    !gameExists ||
    !Number.isFinite(sensitivity) ||
    sensitivity <= 0 ||
    sensitivity > 1000 ||
    !Number.isFinite(dpi) ||
    dpi < 50 ||
    dpi > 64000 ||
    !Number.isFinite(mousepadWidthCm) ||
    mousepadWidthCm < 10 ||
    mousepadWidthCm > 150
  ) {
    return null;
  }

  return {
    gameId,
    sensitivity,
    dpi,
    mousepadWidthCm,
    updatedAt:
      typeof candidate.updatedAt === 'string'
        ? candidate.updatedAt
        : new Date().toISOString(),
  };
}

export function loadSessions(): StoredSession[] {
  const store = storage();
  if (!store) return [];
  try {
    const raw = store.getItem(SESSIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return [];
    const candidate = parsed as { version?: unknown; sessions?: unknown };
    if (candidate.version !== 1 || !Array.isArray(candidate.sessions)) return [];
    return candidate.sessions
      .filter(isStoredSession)
      .map((session) => ({
        ...session,
        pointerLockedShare:
          typeof session.pointerLockedShare === 'number' &&
          Number.isFinite(session.pointerLockedShare)
            ? session.pointerLockedShare
            : 0,
      }))
      .sort((a, b) => Date.parse(b.completedAt) - Date.parse(a.completedAt));
  } catch {
    return [];
  }
}

export function saveSession(session: StoredSession): StoredSession[] {
  const sessions = [session, ...loadSessions().filter((item) => item.id !== session.id)]
    .sort((a, b) => Date.parse(b.completedAt) - Date.parse(a.completedAt))
    .slice(0, SESSION_LIMIT);
  persistSessions(sessions);
  return sessions;
}

export function clearSessions(): void {
  const store = storage();
  if (!store) return;
  try {
    store.removeItem(SESSIONS_KEY);
  } catch {
    // no-op
  }
}

export function deleteSession(id: string): StoredSession[] {
  const sessions = loadSessions().filter((session) => session.id !== id);
  persistSessions(sessions);
  return sessions;
}

export function exportSessionsJson(): string {
  return JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), sessions: loadSessions() }, null, 2);
}

function persistSessions(sessions: StoredSession[]): void {
  const store = storage();
  if (!store) return;
  try {
    store.setItem(SESSIONS_KEY, JSON.stringify({ version: 1, sessions }));
  } catch {
    // Keep the app usable if storage is full or blocked.
  }
}

function isStoredSession(value: unknown): value is StoredSession {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.id === 'string' &&
    typeof candidate.completedAt === 'string' &&
    typeof candidate.kind === 'string' &&
    typeof candidate.metrics === 'object' &&
    candidate.metrics !== null &&
    typeof (candidate.metrics as Record<string, unknown>).score === 'number' &&
    typeof candidate.baseline === 'object' &&
    candidate.baseline !== null
  );
}


