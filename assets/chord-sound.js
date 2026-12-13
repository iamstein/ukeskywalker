// Chord sounds: play a fingering from assets/chord-shapes.js as a strum,
// low string to high, on ukulele (GCEA, high G) or guitar (EADGBE).
// The strings are made in the browser by the Karplus-Strong method: a short
// burst of noise sent round a delay line one period long, softened a little
// each time round, as a plucked string loses its high overtones.
// Exposes window.ChordSound.play(frets, instrument).
(function () {
  // Open strings as MIDI notes, low string first (as chord-shapes.js lists them).
  const OPEN = { ukulele: [67, 60, 64, 69], guitar: [40, 45, 50, 55, 59, 64] };
  // How long a note takes to die away (seconds to fall 60 dB), how far apart
  // the strings sound in the strum, and how loud each string is.
  const VOICE = {
    ukulele: { ring: 3.2, gap: 0.03, level: 0.32, soft: 0.55 },
    guitar: { ring: 4.5, gap: 0.025, level: 0.24, soft: 0.45 },
  };
  const LENGTH = 3.5; // seconds of sound made for each note

  let ctx = null, out = null;
  const made = new Map(); // "ukulele:64" → AudioBuffer
  let playing = [];

  function audio() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      // On iPhones, sound plays even with the silent switch on.
      try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch (e) { /* older Safari */ }
      ctx = new AC();
      out = ctx.createGain();
      out.gain.value = 0.9;
      // A gentle limiter, so six strings together never clip.
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -10;
      comp.ratio.value = 4;
      out.connect(comp).connect(ctx.destination);
    }
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  }

  // One plucked string at a MIDI note, as an AudioBuffer.
  function pluck(instrument, midi) {
    const key = instrument + ":" + midi;
    if (made.has(key)) return made.get(key);
    const v = VOICE[instrument];
    const sr = ctx.sampleRate;
    const freq = 440 * Math.pow(2, (midi - 69) / 12);
    // The loop is the delay line, half a sample in the averaging filter,
    // and a fractional delay (an all-pass filter) that tunes it exactly.
    let delay = sr / freq - 0.5;
    let len = Math.floor(delay), frac = delay - len;
    if (frac < 0.1) { len -= 1; frac += 1; }
    const c = (1 - frac) / (1 + frac);
    // Loss each time round, so the note falls 60 dB in about v.ring
    // seconds; high notes fade sooner, as they do on a real string. The
    // averaging filter already takes a little off the note each time round,
    // so that much less is taken here; its overtones still fade first.
    const ring = v.ring * Math.pow(220 / freq, 0.3);
    const w = 2 * Math.PI * freq / sr;
    const filterLoss = Math.sqrt(0.5 + 0.5 * Math.cos(w));
    const rho = Math.min(0.9999, Math.pow(10, -3 / (ring * freq)) / filterLoss);

    // The pluck: noise, softened (fingers and nylon, not a pick), with the
    // overtones a pluck near the bridge leaves out removed.
    const line = new Float32Array(len);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      lp += (1 - v.soft) * ((Math.random() * 2 - 1) - lp);
      line[i] = lp;
    }
    const at = Math.max(1, Math.round(len * 0.13));
    const shaped = line.map((x, i) => x - (i >= at ? line[i - at] : 0) * 0.6);
    let mean = 0;
    shaped.forEach((x) => { mean += x / len; });
    let peak = 0;
    shaped.forEach((x, i) => { line[i] = x - mean; peak = Math.max(peak, Math.abs(line[i])); });
    if (peak) line.forEach((x, i) => { line[i] = x / peak; });

    const n = Math.floor(sr * LENGTH);
    const buf = ctx.createBuffer(1, n, sr);
    const data = buf.getChannelData(0);
    let i = 0, prev = 0, apIn = 0, apOut = 0;
    for (let t = 0; t < n; t++) {
      const x = line[i];
      const avg = rho * 0.5 * (x + prev);
      prev = x;
      const y = c * avg + apIn - c * apOut;
      apIn = avg; apOut = y;
      line[i] = y;
      data[t] = x;
      i = i + 1 === len ? 0 : i + 1;
    }
    // Fade out the last fifth of a second, so the end makes no click.
    const tail = Math.floor(sr * 0.2);
    for (let t = 0; t < tail; t++) data[n - 1 - t] *= t / tail;
    made.set(key, buf);
    return buf;
  }

  // Strum a fingering: frets low string first, null for a string not played.
  function play(frets, instrument) {
    const a = audio();
    if (!a || !frets) return;
    if (!OPEN[instrument]) instrument = "ukulele";
    const v = VOICE[instrument];
    const now = a.currentTime;
    // A new chord stops the last one, as a hand on the strings would.
    playing.forEach((g) => {
      g.gain.cancelScheduledValues(now);
      g.gain.setTargetAtTime(0, now, 0.03);
    });
    playing = [];
    let k = 0;
    frets.forEach((f, s) => {
      if (f === null || f === undefined) return;
      const src = a.createBufferSource();
      src.buffer = pluck(instrument, OPEN[instrument][s] + f);
      const g = a.createGain();
      g.gain.value = v.level;
      src.connect(g).connect(out);
      const when = now + 0.01 + k * v.gap;
      src.start(when);
      src.onended = () => { g.disconnect(); playing = playing.filter((x) => x !== g); };
      playing.push(g);
      k += 1;
    });
  }

  window.ChordSound = { OPEN, play };
})();
