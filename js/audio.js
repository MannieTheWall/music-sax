// Plays the sheet with Web Audio at the alto's real sounding pitch.

export function createPlayer() {
  let ctx = null;
  let timers = [];
  let oscs = [];
  let playing = false;

  function stop() {
    timers.forEach(clearTimeout);
    timers = [];
    oscs.forEach((o) => {
      try {
        o.stop();
      } catch {
        // already stopped
      }
    });
    oscs = [];
    playing = false;
  }

  /** notes: [{sounding (MIDI), hold}]. Calls onNote(i) as each note starts and onEnd() at the end. */
  async function play(notes, { beat = 0.42, onNote, onEnd } = {}) {
    stop();
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) throw new Error('Audio is not available in this browser.');
    ctx = ctx || new AC();
    await ctx.resume();
    playing = true;
    let t = ctx.currentTime + 0.1;
    notes.forEach((n, i) => {
      const d = beat * (n.hold ? 2 : 1);
      const f = 440 * 2 ** ((n.sounding - 69) / 12);
      const o = ctx.createOscillator();
      const o2 = ctx.createOscillator();
      const g = ctx.createGain();
      const lp = ctx.createBiquadFilter();
      o.type = 'sawtooth';
      o2.type = 'square';
      o.frequency.value = f;
      o2.frequency.value = f * 1.003;
      lp.type = 'lowpass';
      lp.frequency.value = 1600;
      lp.Q.value = 4;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.16, t + 0.03);
      g.gain.setValueAtTime(0.13, t + d * 0.75);
      g.gain.linearRampToValueAtTime(0, t + d * 0.95);
      o.connect(lp);
      o2.connect(lp);
      lp.connect(g);
      g.connect(ctx.destination);
      o.start(t);
      o2.start(t);
      o.stop(t + d);
      o2.stop(t + d);
      oscs.push(o, o2);
      timers.push(setTimeout(() => onNote?.(i), (t - ctx.currentTime) * 1000));
      t += d;
    });
    timers.push(
      setTimeout(() => {
        playing = false;
        oscs = [];
        timers = [];
        onEnd?.();
      }, (t - ctx.currentTime) * 1000 + 100),
    );
  }

  return {
    play,
    stop,
    get playing() {
      return playing;
    },
  };
}
