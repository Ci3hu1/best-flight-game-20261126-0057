// Synthesised sound: no audio files, no network. A WebAudio engine drone tied to the
// throttle, wind tied to speed, a chime for each ring, a thud for touchdown and a beep
// for the stall warning. Everything starts on the first user gesture; M mutes.
export function createAudio() {
  let context = null;
  let engineOsc = null;
  let engineOsc2 = null;
  let engineGain = null;
  let engineFilter = null;
  let windGain = null;
  let windSource = null;
  let muted = false;
  let started = false;

  function ensure() {
    if (started) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      context = new AC();
      // Engine: two detuned saws through a lowpass, the classic prop drone.
      engineOsc = context.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 62;
      engineOsc2 = context.createOscillator();
      engineOsc2.type = 'sawtooth';
      engineOsc2.frequency.value = 93;
      engineFilter = context.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 320;
      engineGain = context.createGain();
      engineGain.gain.value = 0;
      engineOsc.connect(engineFilter);
      engineOsc2.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(context.destination);
      engineOsc.start();
      engineOsc2.start();
      // Wind: looped noise through a bandpass, louder with speed.
      const len = context.sampleRate * 2;
      const buffer = context.createBuffer(1, len, context.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
      windSource = context.createBufferSource();
      windSource.buffer = buffer;
      windSource.loop = true;
      const windFilter = context.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 480;
      windGain = context.createGain();
      windGain.gain.value = 0;
      windSource.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(context.destination);
      windSource.start();
      started = true;
      return true;
    } catch {
      return false;
    }
  }

  function tone(freq, when, dur, type, vol) {
    if (!context) return;
    const osc = context.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, when);
    gain.gain.linearRampToValueAtTime(vol, when + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    osc.connect(gain);
    gain.connect(context.destination);
    osc.start(when);
    osc.stop(when + dur + 0.05);
  }

  return {
    /** Call on the first gesture; safe to call again. */
    start() {
      if (ensure() && context.state === 'suspended') context.resume();
    },
    /** Continuous engine + wind, from the flight state each frame. */
    update(state) {
      if (!started || !context) return;
      const t = context.currentTime;
      const target = muted ? 0 : 0.05 + state.throttle * 0.06;
      engineGain.gain.setTargetAtTime(target, t, 0.1);
      const rpm = 58 + state.throttle * 42 + state.speedKt * 0.12;
      engineOsc.frequency.setTargetAtTime(rpm, t, 0.1);
      engineOsc2.frequency.setTargetAtTime(rpm * 1.5, t, 0.1);
      engineFilter.frequency.setTargetAtTime(280 + state.throttle * 500, t, 0.1);
      windGain.gain.setTargetAtTime(muted ? 0 : Math.min(0.09, state.speedKt * 0.00045), t, 0.15);
    },
    ring() {
      if (!started || !context || muted) return;
      const t = context.currentTime;
      tone(880, t, 0.5, 'sine', 0.22);
      tone(1318, t + 0.09, 0.6, 'sine', 0.18);
    },
    land() {
      if (!started || !context || muted) return;
      const t = context.currentTime;
      tone(70, t, 0.35, 'sine', 0.5);
      tone(523, t + 0.05, 0.5, 'sine', 0.16);
      tone(784, t + 0.14, 0.6, 'sine', 0.14);
    },
    crash() {
      if (!started || !context || muted) return;
      const t = context.currentTime;
      tone(110, t, 0.7, 'sawtooth', 0.25);
      tone(55, t + 0.1, 0.9, 'sine', 0.4);
    },
    stallBeep() {
      if (!started || !context || muted) return;
      tone(1180, context.currentTime, 0.12, 'square', 0.07);
    },
    toggleMute() {
      muted = !muted;
      return muted;
    },
    get muted() {
      return muted;
    },
  };
}
