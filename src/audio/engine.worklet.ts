import { ENGINE_SEATS, ENGINE_TONES, EngineVoice, type EngineSeat } from './engineVoice';

/** What the audio thread knows by itself; TypeScript has no types for it. */
declare const sampleRate: number;
declare const registerProcessor: (name: string, processor: unknown) => void;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}

export type EngineOrder = { seat: EngineSeat } | { bang: number } | { stop: true };

/** Runs the engine model in the audio thread, so a slow frame never makes it stutter. */
class EngineProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return ['rpm', 'load', 'boost', 'shaft', 'limit'].map((name) => ({ name, defaultValue: name === 'rpm' ? 950 : 0, automationRate: 'k-rate' }));
  }
  private readonly voice: EngineVoice;
  private readonly state = { rpm: 950, load: 0, boost: 0, shaft: 0, limit: false };
  private alive = true;

  constructor(options: { processorOptions: { car: string; seat: EngineSeat } }) {
    super();
    const { car, seat } = options.processorOptions;
    this.voice = new EngineVoice(ENGINE_TONES[car] ?? ENGINE_TONES.spark, ENGINE_SEATS[seat], sampleRate);
    this.port.onmessage = (e: MessageEvent<EngineOrder>) => {
      if ('seat' in e.data) this.voice.sit(ENGINE_SEATS[e.data.seat]);
      else if ('bang' in e.data) this.voice.bang(e.data.bang);
      else this.alive = false;
    };
  }

  process(_: Float32Array[][], [out]: Float32Array[][], p: Record<'rpm' | 'load' | 'boost' | 'shaft' | 'limit', Float32Array>): boolean {
    const { state } = this;
    state.rpm = p.rpm[0];
    state.load = p.load[0];
    state.boost = p.boost[0];
    state.shaft = p.shaft[0];
    state.limit = p.limit[0] > 0.5;
    this.voice.render(out[0], out[1], state);
    return this.alive;
  }
}
registerProcessor('engine', EngineProcessor);
