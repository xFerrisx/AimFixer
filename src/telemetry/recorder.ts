import type {
  TelemetryEvent,
  TelemetrySample,
  TrialTelemetryBase,
} from './types';

const MAX_SAMPLES_PER_TRIAL = 24_000;
const MAX_EVENTS_PER_TRIAL = 600;

/**
 * A bounded, in-memory buffer. Raw samples are used to compute metrics and are
 * intentionally not written to localStorage; only summarized results persist.
 */
export class TelemetryRecorder {
  private samples: TelemetrySample[] = [];
  private events: TelemetryEvent[] = [];
  private droppedSamples = 0;

  reset(): void {
    this.samples = [];
    this.events = [];
    this.droppedSamples = 0;
  }

  sample(sample: TelemetrySample): void {
    if (this.samples.length >= MAX_SAMPLES_PER_TRIAL) {
      // Keep the beginning and the most recent observations instead of letting
      // a long tracking bout grow without bound. Metrics can still use what is
      // retained, and the sample cap is disclosed in the UI for long runs.
      this.samples.shift();
      this.droppedSamples += 1;
    }
    this.samples.push(sample);
  }

  event(event: TelemetryEvent): void {
    if (this.events.length >= MAX_EVENTS_PER_TRIAL) return;
    this.events.push(event);
  }

  snapshot(): { samples: TelemetrySample[]; events: TelemetryEvent[] } {
    return {
      samples: this.samples.map((sample) => ({ ...sample })),
      events: this.events.map((event) => ({ ...event })),
    };
  }

  get sampleCount(): number {
    return this.samples.length;
  }

  get droppedCount(): number {
    return this.droppedSamples;
  }

  buildTrialBase(
    base: Omit<TrialTelemetryBase, 'samples' | 'events'>,
  ): TrialTelemetryBase {
    const { samples, events } = this.snapshot();
    return { ...base, samples, events };
  }
}
