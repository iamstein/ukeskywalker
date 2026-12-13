// Song page toolbar: chords (inline, above, off), melody switch, key menu.
// The song HTML comes from _filters/song.lua; chord names from assets/chords.js.
(function () {
  const song = document.querySelector(".song");
  const bar = document.querySelector(".song-toolbar");
  if (!song || !bar) return;

  function load(name, fallback) {
    try { return localStorage.getItem("ukeskywalker." + name) ?? fallback; } catch (e) { return fallback; }
  }
  function save(name, value) {
    try { localStorage.setItem("ukeskywalker." + name, value); } catch (e) { /* private window */ }
  }

  function el(tag, attrs, children) {
    const e = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([k, v]) => {
      if (k === "text") e.textContent = v; else e.setAttribute(k, v);
    });
    (children || []).forEach((c) => e.appendChild(c));
    return e;
  }

  // ---- melody switch ----
  if (song.classList.contains("has-melody")) {
    const input = el("input", { type: "checkbox", role: "switch", id: "melody-switch", class: "form-check-input" });
    input.checked = load("melody", "on") === "on";
    const apply = () => song.classList.toggle("hide-melody", !input.checked);
    input.addEventListener("change", () => { save("melody", input.checked ? "on" : "off"); apply(); });
    apply();
    bar.appendChild(el("div", { class: "form-check form-switch song-tool" }, [
      input, el("label", { class: "form-check-label", for: "melody-switch", text: "Melody" }),
    ]));
  }

  // ---- key menu ----
  const chords = Array.from(song.querySelectorAll(".chord"));
  const C = window.Chords;
  const original = bar.dataset.key || (chords[0] && C.guessKey("[" + chords[0].dataset.chord + "]"));
  if (chords.length && original && C.parseKey(original)) {
    const minor = C.parseKey(original).minor;
    const all = minor ? C.MINOR_KEYS : C.MAJOR_KEYS;
    const favourites = [original].concat((bar.dataset.altKeys || "").split(/\s+/).filter(Boolean));
    const select = el("select", { class: "form-select form-select-sm", id: "key-select", "aria-label": "Key" });
    const group = (label, keys) => {
      const g = el("optgroup", { label });
      keys.forEach((k) => g.appendChild(el("option", { value: k, text: k === original ? k + " (as written)" : k })));
      select.appendChild(g);
    };
    group("Song keys", favourites.filter((k, i) => favourites.indexOf(k) === i));
    group("All keys", all.filter((k) => !favourites.includes(k)));

    const setKey = (key) => {
      const shift = C.semitonesBetween(original, key);
      const spell = C.spelling(key);
      chords.forEach((c) => { c.textContent = C.transposeChord(c.dataset.chord, shift, spell); });
      select.value = key;
      song.dataset.key = key;
      song.dispatchEvent(new Event("keychange"));
    };
    select.addEventListener("change", () => setKey(select.value));
    const down = el("button", { type: "button", class: "btn btn-sm btn-outline-primary", "aria-label": "Down a semitone", text: "−" });
    const up = el("button", { type: "button", class: "btn btn-sm btn-outline-primary", "aria-label": "Up a semitone", text: "+" });
    down.addEventListener("click", () => setKey(C.shiftKey(select.value, -1)));
    up.addEventListener("click", () => setKey(C.shiftKey(select.value, 1)));
    bar.appendChild(el("div", { class: "song-tool song-key" }, [
      el("label", { for: "key-select", text: "Key" }), down, select, up,
    ]));
    setKey(original);
  }

  // ---- chords: inline, above the lyrics, or off. First in the toolbar. ----
  if (chords.length) {
    const modes = [["inline", "Inline"], ["above", "Above"], ["off", "Off"]];
    let mode = load("layout", "inline");
    if (!modes.some(([m]) => m === mode)) mode = "inline";
    const apply = () => {
      song.classList.toggle("chords-above", mode === "above");
      song.classList.toggle("no-chords", mode === "off");
    };
    const group = el("div", { class: "btn-group btn-group-sm", role: "group", "aria-label": "Chords" });
    modes.forEach(([m, text]) => {
      const input = el("input", { type: "radio", class: "btn-check", name: "chords-mode", id: "chords-" + m, autocomplete: "off" });
      input.checked = m === mode;
      input.addEventListener("change", () => { mode = m; save("layout", m); apply(); });
      group.appendChild(input);
      group.appendChild(el("label", { class: "btn btn-outline-primary", for: "chords-" + m, text }));
    });
    apply();
    bar.insertBefore(el("div", { class: "song-tool song-chords" }, [
      el("span", { class: "song-tool-label", text: "Chords" }), group,
    ]), bar.firstChild);
  }

  // ---- chord pictures: point at a chord (or tap it) to see how to play it;
  // click or tap a chord, in the song or at the top, to hear it
  // (assets/chord-sound.js) ----
  const S = window.ChordShapes;
  if (chords.length && S) {
    let instrument = load("instrument", "ukulele");
    if (!["ukulele", "guitar"].includes(instrument)) instrument = "ukulele";
    const pick = el("select", { class: "form-select form-select-sm", id: "instrument-select", "aria-label": "Chord pictures for" });
    [["ukulele", "Ukulele"], ["guitar", "Guitar"]].forEach(([v, t]) => pick.appendChild(el("option", { value: v, text: t })));
    pick.value = instrument;
    pick.addEventListener("change", () => { instrument = pick.value; save("instrument", instrument); hide(); drawAll(); });

    // "All chords": a picture of every chord in the song, above the song.
    // Off unless switched on; the choice is remembered.
    const allSwitch = el("input", { type: "checkbox", role: "switch", id: "all-chords-switch", class: "form-check-input" });
    allSwitch.checked = load("allchords", "off") === "on";
    allSwitch.addEventListener("change", () => { save("allchords", allSwitch.checked ? "on" : "off"); drawAll(); });
    bar.appendChild(el("div", { class: "song-tool song-instrument" }, [
      el("label", { for: "instrument-select", text: "Chord pictures" }), pick,
      el("div", { class: "form-check form-switch" }, [
        allSwitch, el("label", { class: "form-check-label", for: "all-chords-switch", text: "Show chords at top" }),
      ]),
    ]));

    // "Sound": clicking or tapping a chord plays it. On unless switched
    // off; the choice is remembered.
    const soundSwitch = el("input", { type: "checkbox", role: "switch", id: "sound-switch", class: "form-check-input" });
    soundSwitch.checked = load("sound", "on") === "on";
    soundSwitch.addEventListener("change", () => { save("sound", soundSwitch.checked ? "on" : "off"); drawAll(); });
    const sound = () => !!window.ChordSound && soundSwitch.checked;
    if (window.ChordSound) {
      bar.appendChild(el("div", { class: "form-check form-switch song-tool" }, [
        soundSwitch, el("label", { class: "form-check-label", for: "sound-switch", text: "Sound" }),
      ]));
    }

    const strip = el("div", { class: "song-chord-strip", "aria-label": "Chords in this song" });
    song.parentNode.insertBefore(strip, song);
    // One line under the toolbar saying how to hear the chords.
    const hint = el("p", { class: "chord-play-hint" });
    if (window.ChordSound) song.parentNode.insertBefore(hint, strip);
    function drawAll() {
      hint.hidden = !sound();
      hint.innerHTML = allSwitch.checked ? "Tap a chord to hear it."
        : "Tap a chord to hear it. <strong>Show chords at top</strong> puts them all above the song.";
      strip.hidden = !allSwitch.checked;
      if (strip.hidden) { strip.innerHTML = ""; return; }
      // Each chord once, in the order the song first plays it, spelled as
      // in the key chosen. Andy's marks after a chord (C', Em3) are dropped.
      const seen = new Set();
      const pics = [];
      chords.forEach((c) => c.textContent.split(/[,;\s]+/).filter(Boolean).forEach((name) => {
        const parsed = S.parse(name);
        const label = parsed ? S.label(parsed) : name;
        if (seen.has(label)) return;
        seen.add(label);
        const pic = S.svg(label, instrument);
        if (!pic) return;
        // With sound on, each picture is a button that plays the chord.
        pics.push(sound()
          ? `<button type="button" class="chord-play" data-chord="${label.replace(/"/g, "&quot;")}" title="Play ${label.replace(/"/g, "&quot;")}">${pic}</button>`
          : pic);
      }));
      strip.innerHTML = pics.join("");
      if (sound() && pics.length) window.ChordSound.preload();
    }
    strip.addEventListener("click", (e) => {
      const b = e.target.closest(".chord-play");
      const s = b && sound() && S.shape(b.dataset.chord, instrument);
      if (!s) return;
      window.ChordSound.play(s.frets, instrument);
      b.classList.remove("is-playing");
      void b.offsetWidth; // restart the flash
      b.classList.add("is-playing");
    });
    song.addEventListener("keychange", drawAll);
    drawAll();

    const pop = el("div", { class: "chord-pop", role: "tooltip" });
    pop.hidden = true;
    document.body.appendChild(pop);
    let current = null;

    function show(chord) {
      // "G,F,C" shows three pictures.
      const pics = chord.textContent.split(/[,;\s]+/).filter(Boolean)
        .map((name) => S.svg(name, instrument, { scale: 1.3 })).filter(Boolean);
      if (!pics.length) { hide(); return; }
      pop.innerHTML = pics.join("");
      pop.hidden = false;
      current = chord;
      const r = chord.getBoundingClientRect();
      const w = pop.offsetWidth, h = pop.offsetHeight;
      let left = r.left + r.width / 2 - w / 2;
      left = Math.max(8, Math.min(left, document.documentElement.clientWidth - w - 8));
      // Below the chord, or above it if there is no room.
      let top = r.bottom + 6;
      if (top + h > window.innerHeight && r.top - h - 6 > 0) top = r.top - h - 6;
      pop.style.left = left + window.scrollX + "px";
      pop.style.top = top + window.scrollY + "px";
    }
    function hide() { pop.hidden = true; current = null; }

    song.addEventListener("pointerover", (e) => {
      if (e.pointerType !== "mouse") return;
      const c = e.target.closest(".chord");
      if (c) show(c);
    });
    song.addEventListener("pointerout", (e) => {
      if (e.pointerType !== "mouse") return;
      const c = e.target.closest(".chord");
      if (c && !c.contains(e.relatedTarget)) hide();
    });
    // Click or tap a chord to hear it (and, on touch screens, to see it);
    // tap anywhere else to close the picture. "G,F,C" plays each in turn.
    let queue = [];
    function playNames(names) {
      queue.forEach(clearTimeout);
      queue = [];
      names.forEach((name, i) => queue.push(setTimeout(() => {
        const sh = S.shape(name, instrument);
        if (sh) window.ChordSound.play(sh.frets, instrument);
      }, i * 900)));
    }
    document.addEventListener("click", (e) => {
      const c = e.target.closest && e.target.closest(".song .chord");
      if (c) {
        if (c !== current) show(c);
        if (sound()) playNames(c.textContent.split(/[,;\s]+/).filter(Boolean));
      } else if (!pop.contains(e.target)) hide();
    });
    window.addEventListener("scroll", () => { if (current && !current.matches(":hover")) hide(); }, { passive: true });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") hide(); });
  }
})();
