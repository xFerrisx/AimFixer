import type { Point } from '../telemetry/types';

export type TargetVisualKind = 'short-flick' | 'wide-flick' | 'tracking';
export type AimEffectType = 'hit' | 'miss' | 'timeout';

export interface RenderTarget {
  x: number;
  y: number;
  radius: number;
  kind: TargetVisualKind;
  spawnedAt: number;
  remainingRatio: number;
}

export interface AimEffect {
  type: AimEffectType;
  x: number;
  y: number;
  radius: number;
  startedAt: number;
}

export interface TrailPoint extends Point {
  t: number;
}

export interface RenderState {
  clock: number;
  cursor: Point;
  target: RenderTarget | null;
  effects: readonly AimEffect[];
  trail: readonly TrailPoint[];
  trackingTrail: readonly Point[];
  pointerLocked: boolean;
  paused: boolean;
}

const COLORS = {
  background: '#070a0c',
  accent: '#d9ff57',
  mint: '#72f1c8',
  amber: '#ffc861',
  coral: '#ff6b5e',
  white: '#f4f7f1',
} as const;

const KIND_COLORS: Record<TargetVisualKind, string> = {
  'short-flick': COLORS.accent,
  'wide-flick': COLORS.mint,
  tracking: COLORS.amber,
};

export class CanvasRenderer {
  private readonly ctx: CanvasRenderingContext2D;
  private width = 1;
  private height = 1;
  private dpr = 1;
  private resizeObserver: ResizeObserver | null = null;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly onResize: (width: number, height: number) => void,
  ) {
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas 2D is not available in this browser.');
    this.ctx = ctx;
    this.resize();
    this.resizeObserver = new ResizeObserver(() => {
      this.resize();
      this.onResize(this.width, this.height);
    });
    this.resizeObserver.observe(canvas);
  }

  get size(): { width: number; height: number } {
    return { width: this.width, height: this.height };
  }

  resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    this.width = Math.max(1, Math.round(rect.width));
    this.height = Math.max(1, Math.round(rect.height));
    this.dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    const nextWidth = Math.round(this.width * this.dpr);
    const nextHeight = Math.round(this.height * this.dpr);
    if (this.canvas.width !== nextWidth || this.canvas.height !== nextHeight) {
      this.canvas.width = nextWidth;
      this.canvas.height = nextHeight;
    }
  }

  draw(state: RenderState): void {
    const { ctx } = this;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);
    this.drawBackground(state.clock);

    if (state.target) {
      if (state.target.kind === 'tracking') {
        this.drawTrackingTrail(state.target, state.trackingTrail);
      }
      this.drawTarget(state.target, state.clock);
    }

    this.drawAimTrail(state.trail, state.clock);
    this.drawEffects(state.effects, state.clock);
    this.drawCrosshair(state.cursor, state.pointerLocked);
    this.drawVignette(state.paused);
  }

  destroy(): void {
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
  }

  private drawBackground(clock: number): void {
    const { ctx, width, height } = this;
    ctx.fillStyle = COLORS.background;
    ctx.fillRect(0, 0, width, height);

    const glow = ctx.createRadialGradient(
      width * 0.5,
      height * 0.47,
      0,
      width * 0.5,
      height * 0.47,
      Math.max(width, height) * 0.7,
    );
    glow.addColorStop(0, 'rgba(31, 60, 54, 0.26)');
    glow.addColorStop(0.45, 'rgba(15, 27, 27, 0.16)');
    glow.addColorStop(1, 'rgba(7, 10, 12, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);

    const spacing = width < 700 ? 38 : 52;
    ctx.save();
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(199, 229, 214, 0.035)';
    ctx.beginPath();
    for (let x = spacing; x < width; x += spacing) {
      ctx.moveTo(Math.round(x) + 0.5, 0);
      ctx.lineTo(Math.round(x) + 0.5, height);
    }
    for (let y = spacing; y < height; y += spacing) {
      ctx.moveTo(0, Math.round(y) + 0.5);
      ctx.lineTo(width, Math.round(y) + 0.5);
    }
    ctx.stroke();

    const centerX = width / 2;
    const centerY = height / 2;
    const pulse = 0.5 + Math.sin(clock / 2600) * 0.12;
    ctx.strokeStyle = `rgba(139, 255, 209, ${0.055 * pulse})`;
    ctx.lineWidth = 1;
    for (const factor of [0.18, 0.32, 0.46]) {
      ctx.beginPath();
      ctx.arc(centerX, centerY, Math.min(width, height) * factor, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.setLineDash([2, 16]);
    ctx.strokeStyle = 'rgba(217, 255, 87, 0.06)';
    ctx.beginPath();
    ctx.arc(centerX, centerY, Math.min(width, height) * 0.39, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  private drawTarget(target: RenderTarget, clock: number): void {
    const { ctx } = this;
    const color = KIND_COLORS[target.kind];
    const age = Math.max(0, clock - target.spawnedAt);
    const spawnScale = easeOutCubic(Math.min(1, age / 150));
    const scale = 0.74 + spawnScale * 0.26;
    const radius = target.radius * scale;

    ctx.save();
    ctx.translate(target.x, target.y);

    const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, radius * 2.8);
    halo.addColorStop(0, withAlpha(color, 0.2));
    halo.addColorStop(0.45, withAlpha(color, 0.08));
    halo.addColorStop(1, withAlpha(color, 0));
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 2.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(clock / 2600);
    ctx.setLineDash([3, 9]);
    ctx.lineWidth = 1;
    ctx.strokeStyle = withAlpha(color, 0.34);
    ctx.beginPath();
    ctx.arc(0, 0, radius + 11, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.rotate(-clock / 2600);

    const fill = ctx.createRadialGradient(
      -radius * 0.2,
      -radius * 0.25,
      radius * 0.05,
      0,
      0,
      radius,
    );
    fill.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
    fill.addColorStop(0.22, withAlpha(color, 0.96));
    fill.addColorStop(0.76, withAlpha(color, 0.38));
    fill.addColorStop(1, withAlpha(color, 0.08));
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.lineWidth = 1.5;
    ctx.strokeStyle = withAlpha(color, 0.9);
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = 'rgba(10, 15, 13, 0.75)';
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(2, radius * 0.13), 0, Math.PI * 2);
    ctx.fill();

    if (target.kind !== 'tracking' && target.remainingRatio < 1) {
      ctx.lineWidth = 2.5;
      ctx.strokeStyle =
        target.remainingRatio < 0.28 ? withAlpha(COLORS.coral, 0.85) : withAlpha(color, 0.6);
      ctx.beginPath();
      ctx.arc(
        0,
        0,
        radius + 18,
        -Math.PI / 2,
        -Math.PI / 2 + Math.PI * 2 * target.remainingRatio,
      );
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawTrackingTrail(target: RenderTarget, points: readonly Point[]): void {
    const { ctx } = this;
    for (let index = points.length - 1; index >= 0; index -= 1) {
      const point = points[index]!;
      const alpha = 0.035 + (index / Math.max(1, points.length)) * 0.09;
      ctx.fillStyle = withAlpha(COLORS.amber, alpha);
      ctx.beginPath();
      ctx.arc(point.x, point.y, target.radius * (0.22 + index * 0.05), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawAimTrail(points: readonly TrailPoint[], clock: number): void {
    const { ctx } = this;
    for (const point of points) {
      const age = clock - point.t;
      if (age < 0 || age > 180) continue;
      const alpha = (1 - age / 180) * 0.18;
      ctx.fillStyle = `rgba(236, 246, 237, ${alpha})`;
      ctx.beginPath();
      ctx.arc(point.x, point.y, 1.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawCrosshair(cursor: Point, pointerLocked: boolean): void {
    const { ctx } = this;
    const gap = 5;
    const length = 7;
    ctx.save();
    ctx.translate(cursor.x, cursor.y);

    ctx.strokeStyle = 'rgba(2, 4, 4, 0.9)';
    ctx.lineWidth = 3.2;
    this.crosshairLines(gap, length);
    ctx.stroke();

    ctx.strokeStyle = pointerLocked ? 'rgba(244, 247, 241, 0.98)' : 'rgba(217, 255, 87, 0.95)';
    ctx.lineWidth = 1.35;
    this.crosshairLines(gap, length);
    ctx.stroke();

    ctx.fillStyle = COLORS.accent;
    ctx.beginPath();
    ctx.arc(0, 0, 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private crosshairLines(gap: number, length: number): void {
    const { ctx } = this;
    ctx.beginPath();
    ctx.moveTo(-gap - length, 0);
    ctx.lineTo(-gap, 0);
    ctx.moveTo(gap, 0);
    ctx.lineTo(gap + length, 0);
    ctx.moveTo(0, -gap - length);
    ctx.lineTo(0, -gap);
    ctx.moveTo(0, gap);
    ctx.lineTo(0, gap + length);
  }

  private drawEffects(effects: readonly AimEffect[], clock: number): void {
    const { ctx } = this;
    for (const effect of effects) {
      const age = clock - effect.startedAt;
      if (age < 0 || age > 480) continue;
      const progress = age / 480;
      const color =
        effect.type === 'hit' ? COLORS.accent : effect.type === 'miss' ? COLORS.coral : COLORS.amber;

      ctx.save();
      ctx.translate(effect.x, effect.y);
      if (effect.type === 'hit') {
        ctx.strokeStyle = withAlpha(color, (1 - progress) * 0.9);
        ctx.lineWidth = 2 * (1 - progress) + 0.5;
        ctx.beginPath();
        ctx.arc(0, 0, effect.radius + easeOutCubic(progress) * 46, 0, Math.PI * 2);
        ctx.stroke();

        for (let index = 0; index < 9; index += 1) {
          const angle = (index / 9) * Math.PI * 2 + effect.startedAt;
          const travel = 10 + easeOutCubic(progress) * (28 + index * 2.4);
          ctx.fillStyle = withAlpha(color, (1 - progress) * 0.75);
          ctx.beginPath();
          ctx.arc(Math.cos(angle) * travel, Math.sin(angle) * travel, 1.8, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        ctx.strokeStyle = withAlpha(color, (1 - progress) * 0.8);
        ctx.lineWidth = 1.4;
        const size = effect.radius + progress * 14;
        ctx.beginPath();
        ctx.arc(0, 0, size, 0, Math.PI * 2);
        ctx.stroke();
        if (effect.type === 'miss') {
          const arm = 5 + progress * 10;
          ctx.beginPath();
          ctx.moveTo(-arm, -arm);
          ctx.lineTo(arm, arm);
          ctx.moveTo(arm, -arm);
          ctx.lineTo(-arm, arm);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
  }

  private drawVignette(paused: boolean): void {
    const { ctx, width, height } = this;
    const vignette = ctx.createRadialGradient(
      width / 2,
      height / 2,
      Math.min(width, height) * 0.28,
      width / 2,
      height / 2,
      Math.max(width, height) * 0.75,
    );
    vignette.addColorStop(0, 'rgba(0,0,0,0)');
    vignette.addColorStop(1, paused ? 'rgba(0,0,0,0.58)' : 'rgba(0,0,0,0.42)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, width, height);
  }
}

function easeOutCubic(value: number): number {
  return 1 - (1 - value) ** 3;
}

function withAlpha(hex: string, alpha: number): string {
  const value = hex.replace('#', '');
  const red = Number.parseInt(value.slice(0, 2), 16);
  const green = Number.parseInt(value.slice(2, 4), 16);
  const blue = Number.parseInt(value.slice(4, 6), 16);
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}
