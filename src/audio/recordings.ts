/**
 * Real voices of nature: recordings of the U.S. National Park Service, public domain, cut and cleaned for the game.
 * https://www.nps.gov/subjects/sound/gallery.htm
 */
const FILES = {
  dawn: 'dawn',
  thrush: 'thrush-1',
  thrush2: 'thrush-2',
  flicker: 'flicker',
  goose: 'goose-1',
  goose2: 'goose-2',
  cranes: 'cranes',
  osprey: 'osprey',
  owl: 'owl',
  crickets: 'crickets',
  brook: 'brook',
  thunder: 'thunder',
} as const;
export type RecordingName = keyof typeof FILES;
/** These play without end, so their tail is folded over their beginning. */
const LOOPS: RecordingName[] = ['dawn', 'crickets', 'brook'];

/** Loads the recordings one by one after the sound has started. Until one is here, or if it never comes, the drawn voices sing. */
export class Recordings {
  private readonly ready = new Map<RecordingName, AudioBuffer>();

  constructor(private readonly ctx: BaseAudioContext) {
    void this.load();
  }

  get(name: RecordingName): AudioBuffer | undefined {
    return this.ready.get(name);
  }

  private async load() {
    for (const name of Object.keys(FILES) as RecordingName[]) {
      try {
        const answer = await fetch(`${import.meta.env.BASE_URL}sounds/${FILES[name]}.mp3`);
        if (!answer.ok) continue;
        const sound = await this.ctx.decodeAudioData(await answer.arrayBuffer());
        this.ready.set(name, this.prepare(sound, LOOPS.includes(name)));
      } catch {
        // No network or an unknown format: the game does without this voice.
      }
    }
  }

  /** The same loudness for all of them, and a seamless circle where one is needed. */
  private prepare(sound: AudioBuffer, circle: boolean): AudioBuffer {
    // Encoders leave a moment of silence at both ends.
    const trim = circle ? Math.floor(sound.sampleRate * 0.12) : 0;
    const fold = circle ? Math.floor(sound.sampleRate * 0.9) : 0;
    const length = sound.length - trim * 2 - fold;
    const out = this.ctx.createBuffer(sound.numberOfChannels, length, sound.sampleRate);
    let sum = 0;
    let peak = 1e-6;
    for (let c = 0; c < sound.numberOfChannels; c++) {
      const from = sound.getChannelData(c);
      const to = out.getChannelData(c);
      for (let i = 0; i < length; i++) {
        to[i] = from[trim + i];
        if (i < fold) {
          const t = (i / fold) * (Math.PI / 2);
          to[i] = to[i] * Math.sin(t) + from[trim + length + i] * Math.cos(t);
        }
        sum += to[i] * to[i];
        peak = Math.max(peak, Math.abs(to[i]));
      }
    }
    const level = circle ? Math.min(0.12 / Math.sqrt(sum / (length * sound.numberOfChannels) + 1e-12), 1 / peak) : 1 / peak;
    for (let c = 0; c < out.numberOfChannels; c++) {
      const to = out.getChannelData(c);
      for (let i = 0; i < length; i++) to[i] *= level;
    }
    return out;
  }
}
