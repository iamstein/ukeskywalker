// Chord chart pages: a table of chord diagrams, one row per root note.
// The page has <div class="chord-chart" data-instrument="ukulele|guitar">.
// With assets/chord-sound.js loaded, each picture is a button that plays it.
(function () {
  const S = window.ChordShapes;
  const ROOT_NAMES = { "C#": "C♯ / D♭", Eb: "E♭ / D♯", "F#": "F♯ / G♭", Ab: "A♭ / G♯", Bb: "B♭ / A♯" };
  const COLUMNS = [
    ["", "Major"], ["m", "Minor"], ["7", "7"], ["m7", "m7"], ["maj7", "maj7"], ["6", "6"],
    ["sus2", "sus2"], ["sus4", "sus4"], ["dim", "dim"], ["aug", "aug"], ["9", "9"],
  ];
  document.querySelectorAll(".chord-chart").forEach((box) => {
    const instrument = box.dataset.instrument || "ukulele";
    const head = COLUMNS.map(([, t]) => `<th scope="col">${t}</th>`).join("");
    const rows = S.ROOTS.map((r) => {
      const cells = COLUMNS.map(([q]) => {
        const pic = S.svg(r + q, instrument, { scale: instrument === "guitar" ? 0.8 : 0.9 });
        if (!pic) return "<td></td>";
        return window.ChordSound
          ? `<td><button type="button" class="chord-play" data-chord="${r + q}" title="Play ${r + q}">${pic}</button></td>`
          : `<td>${pic}</td>`;
      }).join("");
      return `<tr id="${r.replace("#", "sharp")}"><th scope="row">${ROOT_NAMES[r] || r}</th>${cells}</tr>`;
    }).join("");
    box.innerHTML = `<table class="chord-chart-table"><thead><tr><th></th>${head}</tr></thead><tbody>${rows}</tbody></table>`;
    if (!window.ChordSound) return;
    window.ChordSound.preload();
    box.addEventListener("click", (e) => {
      const b = e.target.closest(".chord-play");
      const s = b && S.shape(b.dataset.chord, instrument);
      if (!s) return;
      window.ChordSound.play(s.frets, instrument);
      b.classList.remove("is-playing");
      void b.offsetWidth; // restart the flash
      b.classList.add("is-playing");
    });
  });
})();
