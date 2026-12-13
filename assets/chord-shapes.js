// Chord fingerings for ukulele (GCEA), baritone ukulele (DGBE) and guitar
// (EADGBE), drawn as SVG, right- or left-handed.
// Used by the chord chart pages and the chord pop-ups on song pages.
// Exposes window.ChordShapes.
(function () {
  const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const ROOTS = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
  // Ukulele: G4 C4 E4 A4. Baritone: D3 G3 B3 E4. Guitar: E2 A2 D3 G3 B3 E4.
  const TUNING = { ukulele: [7, 0, 4, 9], baritone: [2, 7, 11, 4], guitar: [4, 9, 2, 7, 11, 4] };

  // Chord qualities: notes as semitones above the root. `optional` notes may
  // be left out on the ukulele, which has only four strings.
  const QUALITIES = {
    "": { name: "major", notes: [0, 4, 7] },
    m: { name: "minor", notes: [0, 3, 7] },
    "7": { name: "7", notes: [0, 4, 7, 10], optional: [7] },
    m7: { name: "m7", notes: [0, 3, 7, 10], optional: [7] },
    maj7: { name: "maj7", notes: [0, 4, 7, 11], optional: [7] },
    sus2: { name: "sus2", notes: [0, 2, 7] },
    sus4: { name: "sus4", notes: [0, 5, 7] },
    "6": { name: "6", notes: [0, 4, 7, 9], optional: [7] },
    m6: { name: "m6", notes: [0, 3, 7, 9], optional: [7] },
    dim: { name: "dim", notes: [0, 3, 6] },
    dim7: { name: "dim7", notes: [0, 3, 6, 9] },
    aug: { name: "aug", notes: [0, 4, 8] },
    "9": { name: "9", notes: [0, 4, 7, 10, 2], optional: [7, 0] },
    add9: { name: "add9", notes: [0, 4, 7, 2], optional: [7] },
    "5": { name: "5", notes: [0, 7] },
    "7sus4": { name: "7sus4", notes: [0, 5, 7, 10], optional: [7] },
    m7b5: { name: "m7b5", notes: [0, 3, 6, 10] },
  };
  // Other ways songs write the same qualities.
  const ALIASES = {
    min: "m", maj: "", M: "", M7: "maj7", ma7: "maj7", sus: "sus4", "4": "sus4", "2": "sus2",
    "°": "dim", o: "dim", o7: "dim7", "°7": "dim7", "+": "aug", "7+5": "aug", "m7-5": "m7b5", ø: "m7b5",
  };

  // Standard ukulele shapes, low string (G) first. Other chords are found by search.
  const UKE = {
    "": ["0003", "1114", "2220", "0331", "4442", "2010", "3121", "0232", "5343", "2100", "3211", "4322"],
    m: ["0333", "1104", "2210", "3321", "0432", "1013", "2120", "0231", "4342", "2000", "3111", "4222"],
    "7": ["0001", "1112", "2223", "3334", "1202", "2310", "3424", "0212", "1323", "0100", "1211", "2322"],
    m7: ["3333", "1102", "2213", "3324", "0202", "1313", "2424", "0211", "1322", "0000", "1111", "2222"],
    maj7: ["0002", "1113", "2224", "3335", "1302", "5500", null, "0222", "1333", "1100", "3210", "3322"],
    sus2: { C: "0233", D: "2200", G: "0230", A: "2452" },
    sus4: { C: "0013", D: "0230", G: "0233", A: "2200" },
    "6": { C: "0000", F: "2213", G: "0202" },
    "5": { C: "0033", D: "2255", G: "0235", A: "2400" },
  };

  // Guitar: open chords, low string (E) first; x is a string not played.
  const GUITAR_OPEN = {
    C: "x32010", C7: "x32310", Cmaj7: "x32000", Cadd9: "x32030", Csus2: "x30013", Csus4: "x33011", C6: "x32210",
    D: "xx0232", Dm: "xx0231", D7: "xx0212", Dm7: "xx0211", Dmaj7: "xx0222", Dsus2: "xx0230", Dsus4: "xx0233",
    D6: "xx0202", D5: "xx023x",
    Fmaj7: "xx3210",
    G: "320003", G7: "320001", Gmaj7: "320002", G6: "320000", Gsus4: "3x0013", Gadd9: "300203", G5: "355xxx",
    B7: "x21202",
    "C/G": "332010", "D/F#": "200232", "G/B": "x20003", "C/E": "032010", "F/C": "x33211", "F/A": "x03211",
    "C/B": "x22010", "D/C#": "x40232", "D/B": "x20232", "G/D": "xx0003", "A/E": "002220", "Am/G": "302210",
  };
  // Movable shapes, named by the string the root is on (E, A or D). They are
  // moved up the neck so the root lands on the right fret; the shape given
  // is the one for the E, A or D chord, or a fret higher where it has to be.
  const GUITAR_BARRE = {
    "": { E: "022100", A: "x02220" },
    m: { E: "022000", A: "x02210" },
    "7": { E: "020100", A: "x02020" },
    m7: { E: "020000", A: "x02010" },
    maj7: { E: "021100", A: "x02120" },
    sus2: { A: "x02200", D: "xx0230" },
    sus4: { E: "022200", A: "x02230" },
    "6": { E: "022120", A: "x02222" },
    m6: { E: "022020", A: "x02212" },
    dim: { E: "0120xx", A: "x0121x" },
    dim7: { E: "012020", A: "x01212" },
    aug: { E: "032110", A: "x03221" },
    "9": { E: "020102", A: "x21222" },
    add9: { A: "x02420", D: "xx3213" },
    "5": { E: "022xxx", A: "x022xx" },
    "7sus4": { E: "020200", A: "x02030" },
    m7b5: { E: "0100xx", A: "x0101x" },
  };

  function pitch(root) {
    let p = NOTE[root[0]];
    if (root[1] === "#") p += 1;
    if (root[1] === "b") p -= 1;
    return (p + 12) % 12;
  }

  // "F#m7/C#" → { root: "F#", quality: "m7", bass: "C#" }. Andy's own marks
  // after a chord (C', Fh, Bb*, Em3) are dropped: the diagram is the plain chord.
  function parse(name) {
    const m = /^([A-G][#b]?)([^/]*)(?:\/([A-G][#b]?))?/.exec((name || "").trim());
    if (!m) return null;
    let rest = m[2];
    let quality = null;
    // Longest known quality at the start of the suffix.
    const known = Object.keys(QUALITIES).concat(Object.keys(ALIASES)).sort((a, b) => b.length - a.length);
    for (const q of known) {
      if (q && rest.startsWith(q)) { quality = q; break; }
    }
    if (quality === null) quality = "";
    if (ALIASES[quality] !== undefined) quality = ALIASES[quality];
    return { root: m[1], quality, bass: m[3] || null, pitch: pitch(m[1]) };
  }

  // Spell a chord name the way the chart pages do.
  function label(c) {
    return c.root + c.quality + (c.bass ? "/" + c.bass : "");
  }

  function frets(str) {
    return str.split("").map((ch) => (ch === "x" ? null : parseInt(ch, 36)));
  }

  // Search every ukulele fingering within five frets of the nut or a barre,
  // and keep the easiest one that has the chord's notes.
  function searchUke(c) {
    const q = QUALITIES[c.quality];
    const tones = q.notes.map((n) => (n + c.pitch) % 12);
    const needed = q.notes.filter((n) => !(q.optional || []).includes(n)).map((n) => (n + c.pitch) % 12);
    const tuning = TUNING.ukulele;
    const options = tuning.map((open) => {
      const list = [];
      for (let f = 0; f <= 12; f++) if (tones.includes((open + f) % 12)) list.push(f);
      return list;
    });
    let best = null, bestScore = Infinity;
    const pick = (i, chosen) => {
      if (i === tuning.length) {
        const played = chosen.map((f, s) => (tuning[s] + f) % 12);
        if (!needed.every((n) => played.includes(n))) return;
        const fretted = chosen.filter((f) => f > 0);
        const lo = fretted.length ? Math.min(...fretted) : 0, hi = fretted.length ? Math.max(...fretted) : 0;
        if (hi - lo > 3) return;
        const distinct = new Set(played).size;
        const score = chosen.reduce((a, b) => a + b, 0) + 3 * (hi - lo) + 2 * lo - 2 * distinct;
        if (score < bestScore) { bestScore = score; best = chosen.slice(); }
        return;
      }
      for (const f of options[i]) { chosen.push(f); pick(i + 1, chosen); chosen.pop(); }
    };
    pick(0, []);
    return best;
  }

  function uke(c) {
    const table = UKE[c.quality];
    if (Array.isArray(table) && table[c.pitch]) return frets(table[c.pitch]);
    if (table && !Array.isArray(table)) {
      const hit = Object.keys(table).find((r) => pitch(r) === c.pitch);
      if (hit) return frets(table[hit]);
    }
    // A power chord with no shape in reach: play the major chord.
    return searchUke(c) || (c.quality === "5" ? uke(Object.assign({}, c, { quality: "" })) : null);
  }

  function guitar(c) {
    const open = GUITAR_OPEN[c.root + c.quality + (c.bass ? "/" + c.bass : "")];
    if (open) return frets(open);
    const shapes = GUITAR_BARRE[c.quality];
    if (!shapes) return null;
    // Slide each shape so its root (the lowest note) is on the right fret,
    // and keep the one nearest the nut.
    const ROOT_STRING = { E: 0, A: 1, D: 2 };
    let best = null;
    for (const [k, str] of Object.entries(shapes)) {
      const f = frets(str);
      const at = (c.pitch - TUNING.guitar[ROOT_STRING[k]] + 12) % 12;
      const move = at - f[ROOT_STRING[k]];
      const moved = f.map((v) => (v === null ? null : v + move));
      if (moved.some((v) => v !== null && v < 0)) continue;
      const top = Math.max(...moved.filter((v) => v !== null));
      if (!best || top < best.top) best = { moved, top };
    }
    if (!best) return null;
    const out = best.moved;
    // A slash chord's bass on the low E string, if it is close by.
    if (c.bass && out[0] === null) {
      const b = (pitch(c.bass) - 4 + 12) % 12;
      const used = out.filter((f) => f > 0);
      if (b === 0 || (used.length && b >= Math.min(...used) - 1 && b <= Math.max(...used) + 1)) out[0] = b;
    }
    return out;
  }

  // The baritone is tuned a fourth below the ukulele, so a chord's
  // baritone shape is the ukulele shape of the chord a fourth above it.
  function baritone(c) {
    const up = (c.pitch + 5) % 12;
    return uke(Object.assign({}, c, { root: ROOTS[up], pitch: up }));
  }

  // The fingering for a chord name on an instrument, or null.
  function shape(name, instrument) {
    const c = typeof name === "string" ? parse(name) : name;
    if (!c || !QUALITIES[c.quality]) return null;
    const f = instrument === "guitar" ? guitar(c) : instrument === "baritone" ? baritone(c) : uke(c);
    return f ? { chord: c, frets: f } : null;
  }

  // An SVG chord diagram, drawn like a printed chord chart: the name centred
  // on top, ○ and × above the nut, the strings running down (low string on
  // the left), the frets across, and a dot where each finger goes. Colours are
  // set on the drawing itself (currentColor), so it needs no stylesheet.
  // opts.lefty mirrors it, low string on the right, as a left-handed player
  // sees the neck.
  function svg(name, instrument, opts) {
    opts = opts || {};
    const s = shape(name, instrument);
    const title = opts.title || name;
    if (!s) return null;
    const f = s.frets;
    const n = f.length;
    const fretted = f.filter((x) => x > 0);
    const hi = fretted.length ? Math.max(...fretted) : 0;
    const lo = fretted.length ? Math.min(...fretted) : 0;
    const rows = instrument === "guitar" ? 5 : 4;
    const base = hi <= rows ? 1 : lo; // first fret shown
    const gap = instrument === "guitar" ? 14 : 16, fretH = 18, side = 26, top = 38;
    const gridW = gap * (n - 1), gridH = fretH * rows;
    const width = side * 2 + gridW, height = top + gridH + 6;
    const x = (i) => side + gap * (opts.lefty ? n - 1 - i : i);
    const y = (fr) => top + fretH * (fr - base) + fretH / 2;
    const mid = side + gridW / 2;
    const dotR = 5.5;
    const ink = 'stroke="currentColor"';
    const out = [];
    out.push(`<svg class="chord-diagram" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width * (opts.scale || 1)}" height="${height * (opts.scale || 1)}" role="img" aria-label="${esc(title)} on ${instrument === "baritone" ? "baritone ukulele" : instrument}${opts.lefty ? ", left-handed" : ""}: ${f.map((v) => (v === null ? "x" : v)).join(" ")}">`);
    out.push(`<text x="${mid}" y="17" text-anchor="middle" font-size="17" font-weight="600" fill="currentColor">${esc(title)}</text>`);
    // Frets across, strings down, and the nut (a thick line) when the
    // picture starts at the first fret.
    for (let r = 0; r <= rows; r++) {
      out.push(`<line x1="${x(0)}" y1="${top + fretH * r}" x2="${x(n - 1)}" y2="${top + fretH * r}" ${ink} stroke-width="1" stroke-opacity="0.55"/>`);
    }
    for (let i = 0; i < n; i++) {
      out.push(`<line x1="${x(i)}" y1="${top}" x2="${x(i)}" y2="${top + gridH}" ${ink} stroke-width="1.2" stroke-opacity="0.75"/>`);
    }
    if (base === 1) {
      out.push(`<line x1="${x(0) - 0.6}" y1="${top - 1.5}" x2="${x(n - 1) + 0.6}" y2="${top - 1.5}" ${ink} stroke-width="4"/>`);
    } else {
      out.push(opts.lefty
        ? `<text x="${x(0) + 7}" y="${y(base) + 4}" text-anchor="start" font-size="12" fill="currentColor">${base}fr</text>`
        : `<text x="${x(0) - 7}" y="${y(base) + 4}" text-anchor="end" font-size="12" fill="currentColor">${base}fr</text>`);
    }
    // A barre: one finger across the lowest fret, from a string to the
    // highest string, with nothing lower or open in between. Drawn when the
    // strings at that fret sit side by side or there are too many notes for
    // four fingers; on guitar only across four or more strings.
    if (lo > 0) {
      const at = f.map((v, i) => (v === lo ? i : -1)).filter((i) => i >= 0);
      const first = at[0];
      const across = f.slice(first).every((v) => v !== null && v >= lo);
      const together = at[at.length - 1] - first === at.length - 1;
      const needed = fretted.length > 4 || together;
      if (at.length >= 2 && at[at.length - 1] === n - 1 && across && needed && (instrument !== "guitar" || n - 1 - first >= 3)) {
        const left = Math.min(x(first), x(n - 1)), span = Math.abs(x(n - 1) - x(first));
        out.push(`<rect x="${left - dotR}" y="${y(lo) - dotR}" width="${span + 2 * dotR}" height="${2 * dotR}" rx="${dotR}" fill="currentColor"/>`);
      }
    }
    f.forEach((v, i) => {
      if (v === null) {
        const c = 3.5, cy = top - 11;
        out.push(`<path d="M${x(i) - c} ${cy - c}L${x(i) + c} ${cy + c}M${x(i) + c} ${cy - c}L${x(i) - c} ${cy + c}" ${ink} stroke-width="1.5" fill="none"/>`);
      } else if (v === 0) {
        out.push(`<circle cx="${x(i)}" cy="${top - 11}" r="4" ${ink} stroke-width="1.5" fill="none"/>`);
      } else {
        out.push(`<circle cx="${x(i)}" cy="${y(v)}" r="${dotR}" fill="currentColor"/>`);
      }
    });
    out.push("</svg>");
    return out.join("");
  }

  function esc(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  window.ChordShapes = { ROOTS, QUALITIES, parse, label, shape, svg };
})();
