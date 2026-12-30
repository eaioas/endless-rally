import type { EngineOrder } from './engine.worklet';
import workletUrl from './engine.worklet.ts?worker&url';
import { ENGINE_SEATS, ENGINE_TONES, EngineVoice, type EngineSeat, type EngineState } from './engineVoice';

/** One running engine inside the browser's sound graph. */
export class EngineSound {
  readonly out: GainNode;
  private node: AudioWorkletNode | null = null;
  /** For browsers without an audio thread: the same model, counted on the page. */
  private spare: { node: ScriptProcessorNode; voice: EngineVoice; state: EngineState } | null = null;
  private static ready: Promise<void> | null = null;

  constructor(private readonly ctx: AudioContext, private car: string, private seat: EngineSeat) {
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    if (!ctx.audioWorklet) {
      this.count();
      return;
    }
    EngineSound.ready ??= ctx.audioWorklet.addModule(workletUrl);
    EngineSound.ready.then(() => this.start(), () => this.count());
  }

  private start() {
    this.node?.port.postMessage({ stop: true } satisfies EngineOrder);
    this.node?.disconnect();
    this.node = new AudioWorkletNode(this.ctx, 'engine', { numberOfInputs: 0, outputChannelCount: [2], processorOptions: { car: this.car, seat: this.seat } });
    this.node.connect(this.out);
  }

  private count() {
    this.spare?.node.disconnect();
    const node = this.ctx.createScriptProcessor(1024, 0, 2);
    const voice = new EngineVoice(ENGINE_TONES[this.car] ?? ENGINE_TONES.spark, ENGINE_SEATS[this.seat], this.ctx.sampleRate);
    const state = { rpm: 950, load: 0, boost: 0, shaft: 0, limit: false };
    node.onaudioprocess = (e) => voice.render(e.outputBuffer.getChannelData(0), e.outputBuffer.getChannelData(1), state);
    node.connect(this.out);
    this.spare = { node, voice, state };
  }

  change(car: string) {
    if (car === this.car) return;
    this.car = car;
    if (this.node) this.start();
    else if (this.spare) this.count();
  }

  sit(seat: EngineSeat) {
    if (seat === this.seat) return;
    this.seat = seat;
    this.node?.port.postMessage({ seat } satisfies EngineOrder);
    this.spare?.voice.sit(ENGINE_SEATS[seat]);
  }

  bang(strength: number) {
    this.node?.port.postMessage({ bang: strength } satisfies EngineOrder);
    this.spare?.voice.bang(strength);
  }

  set(rpm: number, load: number, boost: number, shaft: number, limit: boolean) {
    if (this.spare) Object.assign(this.spare.state, { rpm, load, boost, shaft, limit });
    if (!this.node) return;
    const t = this.ctx.currentTime;
    const p = this.node.parameters;
    p.get('rpm')!.setTargetAtTime(rpm, t, 0.012);
    p.get('load')!.setTargetAtTime(load, t, 0.02);
    p.get('boost')!.setTargetAtTime(boost, t, 0.05);
    p.get('shaft')!.setTargetAtTime(shaft, t, 0.05);
    p.get('limit')!.setValueAtTime(limit ? 1 : 0, t);
  }
}
