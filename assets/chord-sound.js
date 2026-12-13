// Chord sounds: play a fingering from assets/chord-shapes.js as a strum,
// low string to high, on ukulele (GCEA, high G), baritone ukulele (DGBE) or
// guitar (EADGBE).
//
// Each string is a recording of a nylon-string guitar (assets/sounds/guitar,
// one note every three semitones, played a little faster or slower for the
// notes between). The ukuleles use the same recordings, faded sooner, as
// their short strings ring less long.
//
// If the recordings can't be loaded, the strings are made in the browser by
// the Karplus-Strong method instead: a short burst of noise sent round a
// delay line one period long, softened a little each time round, as a
// plucked string loses its high overtones.
//
// Exposes window.ChordSound: play(frets, instrument), and preload() to
// fetch the recordings before the first tap.
(function () {
  // Open strings as MIDI notes, low string first (as chord-shapes.js lists them).
  const OPEN = { ukulele: [67, 60, 64, 69], baritone: [50, 55, 59, 64], guitar: [40, 45, 50, 55, 59, 64] };
  // How far apart the strings sound in the strum, and for each sound how
  // loud a string is and how it fades. Recordings: `fade` is the time
  // constant of an extra fade, or 0 to let the recording ring out. The
  // recordings are quiet (peaks near 0.12), hence levels above 1.
  // Made strings: `ring` is the seconds to fall 60 dB, `soft` how mellow.
  const VOICE = {
    ukulele: { gap: 0.03, level: 2.2, fade: 0.45, made: { ring: 3.2, level: 0.32, soft: 0.55 } },
    baritone: { gap: 0.03, level: 1.8, fade: 0.7, made: { ring: 3.8, level: 0.3, soft: 0.5 } },
    guitar: { gap: 0.025, level: 1.4, fade: 0, made: { ring: 4.5, level: 0.24, soft: 0.45 } },
  };
  const LENGTH = 3.5; // seconds of sound made for each note

  // The recordings: Ds2 (MIDI 39) to C6 (84), every three semitones, each
  // with its measured tuning in cents, from Belementary School.
  const LOWEST = 39, HIGHEST = 84, STEP = 3;
  const CENTS = [4, 3, 4, 4, 0, 7, 5, 4, 0, 0, 1, 0, -1, 1, 1, 1];
  const NAMES = ["C", "Cs", "D", "Ds", "E", "F", "Fs", "G", "Gs", "A", "As", "B"];
  const here = document.currentScript && document.currentScript.src;
  const FOLDER = new URL("sounds/guitar/", here || location.href);

  let ctx = null, out = null;
  const made = new Map(); // "ukulele:64" → AudioBuffer
  const fetched = new Map(); // 48 → Promise of the MP3's bytes
  const decoded = new Map(); // 48 → Promise of an AudioBuffer
  let playing = [];
  let plays = 0;

  // ---- recordings ----

  function nearest(midi) {
    const g = LOWEST + STEP * Math.round((midi - LOWEST) / STEP);
    return Math.max(LOWEST, Math.min(HIGHEST, g));
  }
  function bytes(g) {
    if (!fetched.has(g)) {
      const url = new URL(NAMES[g % 12] + (Math.floor(g / 12) - 1) + ".mp3", FOLDER);
      const p = fetch(url).then((r) => { if (!r.ok) throw new Error("no recording"); return r.arrayBuffer(); });
      p.catch(() => fetched.delete(g)); // tried again next time
      fetched.set(g, p);
    }
    return fetched.get(g);
  }
  function recording(g) {
    if (!decoded.has(g)) {
      // decodeAudioData takes over the bytes it is given, so it gets a copy.
      const p = bytes(g).then((data) => new Promise((ok, bad) => ctx.decodeAudioData(data.slice(0), ok, bad)));
      p.catch(() => decoded.delete(g));
      decoded.set(g, p);
    }
    return decoded.get(g);
  }
  // Fetch every recording (about 280 KB), so the first tap plays at once.
  function preload() {
    for (let g = LOWEST; g <= HIGHEST; g += STEP) bytes(g).catch(() => {});
  }
  // How fast to play recording g to sound MIDI note `midi`.
  function rate(g, midi) {
    return Math.pow(2, (midi - g - CENTS[(g - LOWEST) / STEP] / 100) / 12);
  }

  // ---- made strings ----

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
    const v = VOICE[instrument].made;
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

  // ---- playing ----

  // Strum a fingering: frets low string first, null for a string not played.
  function play(frets, instrument) {
    const a = audio();
    if (!a || !frets) return;
    if (!OPEN[instrument]) instrument = "ukulele";
    // A new chord stops the last one, as a hand on the strings would.
    const now = a.currentTime;
    playing.forEach((g) => {
      g.gain.cancelScheduledValues(now);
      g.gain.setTargetAtTime(0, now, 0.03);
    });
    playing = [];
    const notes = [];
    frets.forEach((f, s) => { if (f !== null && f !== undefined) notes.push(OPEN[instrument][s] + f); });
    const id = ++plays;
    // The recordings, once decoded; the made strings if they can't be had
    // within a second and a half.
    const late = new Promise((ok, bad) => setTimeout(bad, 1500));
    Promise.race([Promise.all(notes.map((m) => recording(nearest(m)))), late]).then(
      (bufs) => { if (id === plays) strum(notes, bufs, instrument); },
      () => { if (id === plays) strum(notes, null, instrument); },
    );
    preload();
  }

  function strum(notes, bufs, instrument) {
    const v = VOICE[instrument];
    const start = ctx.currentTime + 0.01;
    notes.forEach((m, k) => {
      const src = ctx.createBufferSource();
      const g = ctx.createGain();
      const when = start + k * v.gap;
      if (bufs) {
        src.buffer = bufs[k];
        src.playbackRate.value = rate(nearest(m), m);
        g.gain.value = v.level;
        if (v.fade) g.gain.setTargetAtTime(0, when + 0.08, v.fade);
      } else {
        src.buffer = pluck(instrument, m);
        g.gain.value = v.made.level;
      }
      src.connect(g).connect(out);
      src.start(when);
      src.onended = () => { g.disconnect(); playing = playing.filter((x) => x !== g); };
      playing.push(g);
    });
  }

  window.ChordSound = { OPEN, play, preload };
})();
