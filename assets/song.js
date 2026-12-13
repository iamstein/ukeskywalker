// Song page toolbar: chords (inline, above, off, simple), melody switch, key
// menu, chord pictures and sounds, auto-scroll and step-through; and the
// screen kept on while a song is open.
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

  // ---- keep the screen on while the song is open, so a phone on a music
  // stand doesn't go dark. The browser lets go when the tab is hidden, so
  // ask again when it comes back. ----
  async function keepAwake() {
    try {
      if (navigator.wakeLock && document.visibilityState === "visible") await navigator.wakeLock.request("screen");
    } catch (e) { /* not allowed or not supported: the screen dims as usual */ }
  }
  keepAwake();
  document.addEventListener("visibilitychange", keepAwake);
  // Some browsers allow it only after a tap.
  document.addEventListener("pointerdown", keepAwake, { once: true });

  // ---- simple chords: G7 → G, Cmaj7 → C, Am7 → Am, Dsus4 → D, G/B → G ----
  const SIMPLE = {
    "": "", m: "m", 7: "", m7: "m", maj7: "", sus2: "", sus4: "", 6: "", m6: "m", dim: "dim",
    dim7: "dim", aug: "aug", 9: "", add9: "", 5: "", "7sus4": "", m7b5: "dim",
  };
  let simple = load("simple", "off") === "on";
  function simplifyName(name) {
    const p = window.ChordShapes && window.ChordShapes.parse(name);
    if (!p) return name;
    // Leave words alone ("Chorus", "Am-high"), and anything not a chord.
    const rest = name.slice(p.root.length).split("/")[0].replace(/maj|min|sus|add|dim|aug/g, "");
    if (/[a-z]{3,}/i.test(rest) || !(p.quality in SIMPLE)) return name;
    return p.root + SIMPLE[p.quality];
  }
  // "G7,F" → "G,F": each name between commas, semicolons and spaces.
  const simplify = (text) => text.split(/([,;\s]+)/).map((part, i) => (i % 2 ? part : simplifyName(part))).join("");

  // ---- key menu ----
  const chords = Array.from(song.querySelectorAll(".chord"));
  const C = window.Chords;
  // Each chord as written, moved to the key chosen and simplified if asked.
  let shift = 0, spelling = null;
  function renderChords() {
    chords.forEach((c) => {
      const t = spelling ? C.transposeChord(c.dataset.chord, shift, spelling) : c.dataset.chord;
      c.textContent = simple ? simplify(t) : t;
    });
    song.dispatchEvent(new Event("keychange"));
  }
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
      shift = C.semitonesBetween(original, key);
      spelling = C.spelling(key);
      select.value = key;
      song.dataset.key = key;
      renderChords();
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
    const simpleSwitch = el("input", { type: "checkbox", role: "switch", id: "simple-switch", class: "form-check-input" });
    simpleSwitch.checked = simple;
    simpleSwitch.addEventListener("change", () => { simple = simpleSwitch.checked; save("simple", simple ? "on" : "off"); renderChords(); });
    if (simple) renderChords();
    bar.insertBefore(el("div", { class: "song-tool song-chords" }, [
      el("span", { class: "song-tool-label", text: "Chords" }), group,
      el("div", { class: "form-check form-switch" }, [
        simpleSwitch, el("label", { class: "form-check-label", for: "simple-switch", text: "Simple" }),
      ]),
    ]), bar.firstChild);
  }

  // Set below when there are chord sounds: plays a chord span's chords.
  let playSpan = null;

  // ---- chord pictures: point at a chord (or tap it) to see how to play it;
  // click or tap a chord, in the song or at the top, to hear it
  // (assets/chord-sound.js) ----
  const S = window.ChordShapes;
  if (chords.length && S) {
    const INSTRUMENTS = [["ukulele", "Ukulele"], ["baritone", "Baritone uke"], ["guitar", "Guitar"]];
    let instrument = load("instrument", "ukulele");
    if (!INSTRUMENTS.some(([v]) => v === instrument)) instrument = "ukulele";
    const pick = el("select", { class: "form-select form-select-sm", id: "instrument-select", "aria-label": "Chord pictures for" });
    INSTRUMENTS.forEach(([v, t]) => pick.appendChild(el("option", { value: v, text: t })));
    pick.value = instrument;
    pick.addEventListener("change", () => { instrument = pick.value; save("instrument", instrument); hide(); drawAll(); });

    // "All chords": a picture of every chord in the song, above the song.
    // Off unless switched on; the choice is remembered.
    const allSwitch = el("input", { type: "checkbox", role: "switch", id: "all-chords-switch", class: "form-check-input" });
    allSwitch.checked = load("allchords", "off") === "on";
    allSwitch.addEventListener("change", () => { save("allchords", allSwitch.checked ? "on" : "off"); drawAll(); });
    // "Left-handed": the pictures mirrored, low string on the right.
    const leftySwitch = el("input", { type: "checkbox", role: "switch", id: "lefty-switch", class: "form-check-input" });
    let lefty = load("lefty", "off") === "on";
    leftySwitch.checked = lefty;
    leftySwitch.addEventListener("change", () => { lefty = leftySwitch.checked; save("lefty", lefty ? "on" : "off"); hide(); drawAll(); });
    bar.appendChild(el("div", { class: "song-tool song-instrument" }, [
      el("label", { for: "instrument-select", text: "Chord pictures" }), pick,
      el("div", { class: "form-check form-switch" }, [
        allSwitch, el("label", { class: "form-check-label", for: "all-chords-switch", text: "Show chords at top" }),
      ]),
      el("div", { class: "form-check form-switch" }, [
        leftySwitch, el("label", { class: "form-check-label", for: "lefty-switch", text: "Left-handed" }),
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
        const pic = S.svg(label, instrument, { lefty });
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
        .map((name) => S.svg(name, instrument, { scale: 1.3, lefty })).filter(Boolean);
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
    playSpan = (c) => { if (sound()) playNames(c.textContent.split(/[,;\s]+/).filter(Boolean)); };
  }

  // ---- play along: auto-scroll, or step through the chords one at a time.
  // Each opens a bar at the foot of the screen with its controls. ----
  const dock = el("div", { class: "song-dock", role: "toolbar" });
  dock.hidden = true;
  document.body.appendChild(dock);
  let closeMode = null; // closes whichever is open
  function openDock(children, close) {
    if (closeMode) closeMode();
    dock.replaceChildren(...children, el("button", { type: "button", class: "btn btn-sm btn-outline-secondary song-dock-close", "aria-label": "Close", text: "✕" }));
    dock.lastChild.addEventListener("click", () => closeMode && closeMode());
    dock.hidden = false;
    // A clicked button lets go of the focus, so the space bar steps on.
    dock.onclick = (e) => { const b = e.target.closest("button"); if (b && e.detail) b.blur(); };
    document.body.classList.add("has-song-dock");
    closeMode = () => {
      close();
      dock.hidden = true;
      dock.replaceChildren();
      document.body.classList.remove("has-song-dock");
      closeMode = null;
    };
  }
  const btn = (text, label, cls) => el("button", { type: "button", class: "btn btn-sm " + (cls || "btn-outline-primary"), "aria-label": label || text, text });

  // Auto-scroll: speed 1 to 10, remembered for each song.
  const SPEEDS = [6, 9, 12, 16, 20, 25, 32, 40, 50, 64]; // pixels a second
  const speedKey = "scroll:" + location.pathname.replace(/^.*\//, "");
  function openScroll() {
    let level = Math.min(10, Math.max(1, parseInt(load(speedKey, "3"), 10) || 3));
    let running = true, last = null, carry = 0, frame = 0;
    const pause = btn("⏸", "Pause"), slower = btn("−", "Slower"), faster = btn("+", "Faster");
    const shown = el("span", { class: "song-dock-label" });
    const draw = () => {
      pause.textContent = running ? "⏸" : "▶";
      pause.setAttribute("aria-label", running ? "Pause" : "Scroll");
      shown.textContent = "Speed " + level;
    };
    function step(t) {
      if (last !== null) {
        carry += SPEEDS[level - 1] * (t - last) / 1000;
        const px = Math.floor(carry);
        if (px) { window.scrollBy({ top: px, behavior: "instant" }); carry -= px; }
        if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) { running = false; draw(); }
      }
      last = t;
      if (running) frame = requestAnimationFrame(step);
    }
    const go = () => { cancelAnimationFrame(frame); last = null; if (running) frame = requestAnimationFrame(step); draw(); };
    pause.addEventListener("click", () => { running = !running; go(); });
    const setLevel = (d) => { level = Math.min(10, Math.max(1, level + d)); save(speedKey, String(level)); draw(); };
    slower.addEventListener("click", () => setLevel(-1));
    faster.addEventListener("click", () => setLevel(1));
    openDock([el("span", { class: "song-dock-title", text: "Auto-scroll" }), pause, slower, shown, faster],
      () => { running = false; cancelAnimationFrame(frame); });
    go();
  }

  // Step through: Next (or space, →, ↓, Page Down, a page-turner pedal)
  // lights up the next chord and plays it; Back goes the other way. Tap a
  // chord to carry on from there.
  let at = -1;
  const stepping = () => dock.dataset.mode === "step";
  function mark(i) {
    chords.forEach((c) => c.classList.remove("is-current"));
    at = Math.max(0, Math.min(chords.length - 1, i));
    const c = chords[at];
    c.classList.add("is-current");
    if (playSpan) playSpan(c);
    // Keep it in the upper part of the screen, clear of both bars.
    const r = c.getBoundingClientRect();
    const top = Math.max(0, bar.getBoundingClientRect().bottom) + 20;
    const bottom = window.innerHeight - dock.offsetHeight - 40;
    if (r.top < top || r.bottom > bottom) {
      window.scrollBy({ top: r.top - Math.max(top, window.innerHeight * 0.3) });
    }
  }
  function openStep() {
    if (song.classList.contains("no-chords")) document.getElementById("chords-inline").click();
    const back = btn("◀ Back", "Back"), next = btn("Next ▶", "Next chord", "btn-primary song-dock-next");
    back.addEventListener("click", () => mark(at - 1));
    // The first Next starts from the first chord on the screen.
    const first = () => {
      const top = Math.max(0, bar.getBoundingClientRect().bottom);
      const i = chords.findIndex((c) => c.getBoundingClientRect().top >= top);
      return i < 0 ? 0 : i;
    };
    next.addEventListener("click", () => mark(at < 0 ? first() : at + 1));
    at = -1;
    openDock([el("span", { class: "song-dock-title", text: "Step through" }), back, next], () => {
      chords.forEach((c) => c.classList.remove("is-current"));
      delete dock.dataset.mode;
    });
    dock.dataset.mode = "step";
  }
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && closeMode) { closeMode(); return; }
    const t = e.target instanceof Element ? e.target : document.body;
    if (!stepping() || t.closest("input, select, textarea") || e.altKey || e.ctrlKey || e.metaKey) return;
    // Space and Enter on a focused button press that button instead.
    if ((e.key === " " || e.key === "Enter") && t.closest("button, a")) return;
    const fwd = [" ", "ArrowRight", "ArrowDown", "PageDown", "Enter"].includes(e.key);
    const bwd = ["ArrowLeft", "ArrowUp", "PageUp"].includes(e.key);
    if (!fwd && !bwd) return;
    e.preventDefault();
    mark(fwd ? (at < 0 ? 0 : at + 1) : at - 1);
  });
  // In step-through, a tapped chord becomes the current one.
  song.addEventListener("click", (e) => {
    const c = stepping() && e.target.closest(".chord");
    if (!c) return;
    chords.forEach((x) => x.classList.remove("is-current"));
    c.classList.add("is-current");
    at = chords.indexOf(c);
  });

  const scrollBtn = btn("Auto-scroll", "Auto-scroll");
  scrollBtn.addEventListener("click", openScroll);
  const tools = [scrollBtn];
  if (chords.length) {
    const stepBtn = btn("Step through", "Step through the chords");
    stepBtn.addEventListener("click", openStep);
    tools.push(stepBtn);
  }
  bar.appendChild(el("div", { class: "song-tool song-play" }, [el("span", { class: "song-tool-label", text: "Play along" }), ...tools]));
})();
