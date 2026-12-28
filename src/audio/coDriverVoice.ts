import type { Clip } from '../modes/codriver';
import type { VoiceName } from '../core/save';
import { CLIPS } from './coDriverClips';

/** Seconds between two phrases that belong together. */
const BREATH = 0.05;

/** The co-driver in the headphones of the helmet. All phrases of one voice lie in one file, CLIPS tells where. */
export class CoDriverVoice {
  /** Loudness 0..1. */
  readonly out: GainNode;
  /** Voices already here, and those on their way. Only the chosen one is ever loaded. */
  private readonly sounds = new Map<VoiceName, AudioBuffer>();
  private readonly coming = new Set<VoiceName>();
  private name: VoiceName = 'commander';
  private readonly playing: AudioBufferSourceNode[] = [];
  /** When the last phrase ends, in the time of the sound card. */
  private until = 0;
  /** What to say as soon as the voice is here. */
  private waiting: readonly Clip[] | null = null;

  constructor(private readonly ctx: AudioContext, target: AudioNode) {
    this.out = ctx.createGain();
    this.out.connect(target);
  }

  choose(name: VoiceName) {
    if (name !== this.name) this.stop();
    this.name = name;
    void this.load(name);
  }

  private async load(name: VoiceName) {
    if (this.sounds.has(name) || this.coming.has(name)) return;
    this.coming.add(name);
    try {
      const answer = await fetch(`${import.meta.env.BASE_URL}sounds/codriver-${name}.mp3`);
      if (answer.ok) this.sounds.set(name, await this.ctx.decodeAudioData(await answer.arrayBuffer()));
    } catch {
      // Without the network he stays silent this time; the signs are still there.
    }
    this.coming.delete(name);
    const { waiting } = this;
    this.waiting = null;
    if (waiting && name === this.name && this.sounds.has(name)) this.onReady(waiting);
  }

  /** Told when a voice that was asked to speak too early has arrived. */
  onReady: (clips: readonly Clip[]) => void = () => {};

  /** For the settings: says it now, or as soon as the voice has been loaded. */
  sample(clips: readonly Clip[]) {
    if (this.sounds.has(this.name)) this.onReady(clips);
    else {
      this.waiting = clips;
      void this.load(this.name);
    }
  }

  /** Says the phrases one after another. Returns how many seconds it takes, 0 when he cannot speak. */
  say(clips: readonly Clip[]): number {
    const { ctx, name } = this;
    const sound = this.sounds.get(name);
    if (!sound) {
      void this.load(name);
      return 0;
    }
    // What he was saying is out of date when something new comes.
    if (this.until > ctx.currentTime + 0.35) this.stop();
    let at = Math.max(ctx.currentTime + 0.02, this.until);
    const from = ctx.currentTime;
    for (const clip of clips) {
      const [start, length] = CLIPS[name][clip];
      const src = ctx.createBufferSource();
      src.buffer = sound;
      src.connect(this.out);
      src.start(at, start, length);
      src.onended = () => this.playing.splice(this.playing.indexOf(src), 1);
      this.playing.push(src);
      at += length + BREATH;
    }
    this.until = at;
    return at - from;
  }

  stop() {
    for (const src of [...this.playing]) src.stop();
    this.until = 0;
  }
}
