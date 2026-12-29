import { natureVoice, type NatureVoice } from './natureVoices';

export interface VoiceOrder {
  key: string;
  voice: NatureVoice;
  rate: number;
  seed: number;
}
export interface VoiceReady {
  key: string;
  data: Float32Array<ArrayBuffer>;
}

/** Draws the voices of nature beside the game: one of them takes up to 37 ms, more than two frames. */
self.onmessage = (e: MessageEvent<VoiceOrder>) => {
  const { key, voice, rate, seed } = e.data;
  const data = natureVoice(voice, rate, seed) as Float32Array<ArrayBuffer>;
  self.postMessage({ key, data } satisfies VoiceReady, { transfer: [data.buffer] });
};
