export type PointerLockState = 'unlocked' | 'pending' | 'locked' | 'unsupported' | 'error';

export interface PointerLockCallbacks {
  onChange?: (state: PointerLockState, locked: boolean) => void;
  onError?: (message: string) => void;
}

/**
 * Thin wrapper around the Pointer Lock API with an explicit fallback state.
 * It never throws at call sites; callers get a state they can surface in the UI.
 */
export class PointerLockController {
  private state: PointerLockState;
  private readonly supported: boolean;
  private destroyed = false;

  constructor(
    private readonly element: HTMLElement,
    private readonly callbacks: PointerLockCallbacks = {},
  ) {
    this.supported =
      typeof document !== 'undefined' &&
      'pointerLockElement' in document &&
      typeof this.element.requestPointerLock === 'function';
    this.state = this.supported ? 'unlocked' : 'unsupported';

    if (typeof document !== 'undefined') {
      document.addEventListener('pointerlockchange', this.handleChange);
      document.addEventListener('pointerlockerror', this.handleError);
    }
  }

  get status(): PointerLockState {
    return this.state;
  }

  get isLocked(): boolean {
    return typeof document !== 'undefined' && document.pointerLockElement === this.element;
  }

  get isSupported(): boolean {
    return this.supported;
  }

  request(): void {
    if (this.destroyed || !this.supported) {
      this.setState('unsupported');
      return;
    }
    if (this.isLocked) {
      this.setState('locked');
      return;
    }

    this.setState('pending');
    try {
      // Some engines return a promise; others return undefined. Handling both
      // keeps the app from producing an unhandled rejection on denial.
      const result = this.element.requestPointerLock() as unknown as Promise<void> | undefined;
      if (result && typeof result.catch === 'function') {
        result.catch(() => {
          this.setState('error');
          this.callbacks.onError?.(
            'Precision mode was blocked. You can keep using the browser cursor.',
          );
        });
      }
    } catch {
      this.setState('error');
      this.callbacks.onError?.(
        'Precision mode is unavailable here. The drill will use the browser cursor.',
      );
    }
  }

  exit(): void {
    if (typeof document !== 'undefined' && document.pointerLockElement === this.element) {
      document.exitPointerLock();
    }
  }

  destroy(): void {
    this.destroyed = true;
    this.exit();
    if (typeof document !== 'undefined') {
      document.removeEventListener('pointerlockchange', this.handleChange);
      document.removeEventListener('pointerlockerror', this.handleError);
    }
  }

  private handleChange = (): void => {
    const locked = this.isLocked;
    this.setState(locked ? 'locked' : 'unlocked');
  };

  private handleError = (): void => {
    this.setState('error');
    this.callbacks.onError?.(
      'Precision mode could not start. The drill will continue with the browser cursor.',
    );
  };

  private setState(next: PointerLockState): void {
    if (this.state === next) return;
    this.state = next;
    this.callbacks.onChange?.(next, this.isLocked);
  }
}
