// The sound of buzzers and speakers in the circuit: a quiet tone for each one that sounds now. Off until the user switches it on.
import { Signal } from '../core/signal.ts';
import type { Live } from './live.ts';

const KEY = 'anu:sound';
/** A square wave at full volume hurts. This is the loudest a part gets. */
const LOUDEST = 0.06;
/** Seconds over which a tone comes, goes and changes, so that nothing clicks. */
const SOFT = 0.02;

interface Voice {
  readonly tone: OscillatorNode;
  readonly volume: GainNode;
}

export class Sound {
  /** Switched on or off. */
  readonly changed = new Signal();
  private wanted = false;
  private audio: AudioContext | null = null;
  private readonly voices = new Map<string, Voice>();
  private readonly live: Live;

  constructor(live: Live) {
    this.live = live;
    try {
      this.wanted = localStorage.getItem(KEY) === 'on';
    } catch {
      // Storage can be switched off. Then the sound is off at every start.
    }
    live.changed.on(() => this.follow());
    live.stateChanged.on(() => this.follow());
    document.addEventListener('visibilitychange', () => this.follow());
  }

  get on(): boolean {
    return this.wanted;
  }

  set(on: boolean): void {
    this.wanted = on;
    try {
      localStorage.setItem(KEY, on ? 'on' : 'off');
    } catch {
      // As above.
    }
    this.follow();
    this.changed.emit();
  }

  private follow(): void {
    const { live } = this;
    const heard = this.wanted && live.on && !live.paused && !document.hidden ? (live.frame?.sounds ?? []) : [];
    if (!heard.length && !this.voices.size) return;
    // Made at the first tone, which only comes after a click on Run: a browser lets nothing sound before a click.
    const audio = (this.audio ??= new AudioContext());
    if (audio.state === 'suspended') void audio.resume();
    const now = audio.currentTime;
    const still = new Set<string>();
    for (const { part, hz, loud } of heard) {
      if (!(hz > 0) || !(loud > 0)) continue;
      still.add(part);
      let voice = this.voices.get(part);
      if (!voice) {
        const tone = new OscillatorNode(audio, { type: 'square', frequency: hz });
        const volume = new GainNode(audio, { gain: 0 });
        tone.connect(volume).connect(audio.destination);
        tone.start();
        this.voices.set(part, (voice = { tone, volume }));
      }
      voice.tone.frequency.setTargetAtTime(hz, now, SOFT);
      voice.volume.gain.setTargetAtTime(Math.min(1, loud) * LOUDEST, now, SOFT);
    }
    for (const [part, voice] of this.voices) {
      if (still.has(part)) continue;
      voice.volume.gain.setTargetAtTime(0, now, SOFT);
      voice.tone.stop(now + 10 * SOFT);
      this.voices.delete(part);
    }
  }
}
