"""Export editable, second-based transcription tables as MIDI and a synchronized video."""

import csv
import json
import subprocess
import sys
import tempfile
from pathlib import Path

import mido
import numpy as np
import soundfile as sf
from PIL import Image, ImageDraw, ImageFont

COLORS = ["#ffd06b", "#60daca", "#adacff", "#ff937e", "#e9a3dc", "#99d2fa"]
INK = "#f4f7fb"
MUTED = "#9fb0c8"
BG = "#101c30"


def read(folder, name):
    with (folder / (name + ".csv")).open() as f:
        return [
            (float(row[0]), float(row[1]), *row[2:]) for row in list(csv.reader(f))[1:]
        ]


def pitch(n):
    return ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"][
        n % 12
    ] + str(n // 12 - 1)


def midi(folder, notes, words, chords):
    # 500 ticks per quarter at 120 bpm gives millisecond timing without beat quantization.
    mid = mido.MidiFile(ticks_per_beat=500)

    def track(name, events):
        t = mid.add_track(name)
        prev = 0
        for ms, _, event in sorted(events, key=lambda e: e[:2]):
            event.time = ms - prev
            t.append(event)
            prev = ms

    events = [(0, 0, mido.MetaMessage("set_tempo", tempo=500000))]
    for rows, kind in [(words, "lyrics"), (chords, "marker")]:
        for a, b, label in rows:
            events.append(
                (round(1000 * a), 1, mido.MetaMessage(kind, text=label + " "))
            )
    track("Words and chord estimates", events)
    for i, part in enumerate(dict.fromkeys(x[2] for x in notes)):
        ch = 9 if part == "Drums" else i
        events = [
            (
                0,
                0,
                mido.Message(
                    "program_change",
                    channel=ch,
                    program={"Melody": 53, "Bass": 33, "Guitar": 24, "Other": 48}.get(
                        part, 0
                    ),
                ),
            )
        ]
        for a, b, voice, n, velocity in notes:
            if voice == part:
                for t, v in [(a, velocity), (b, 0)]:
                    events.append(
                        (
                            round(1000 * t),
                            int(v > 0),
                            mido.Message("note_on", channel=ch, note=n, velocity=v),
                        )
                    )
        track(part, events)
    mid.save(folder / "performance.mid")


def synthesize(path, output, duration):
    # Render only the events in the exported MIDI. No chord-based backing parts.
    rate = 32000
    mix = np.zeros(round(rate * duration))
    rng = np.random.default_rng(42)
    for track in mido.MidiFile(path).tracks:
        starts = {}
        ticks = 0
        for msg in track:
            ticks += msg.time
            if msg.type != "note_on":
                continue
            if msg.velocity:
                starts[msg.note] = (ticks, msg.velocity)
                continue
            start, velocity = starts.pop(msg.note)
            i = round(start * rate / 1000)
            length = (ticks - start) / 1000
            tail = 0.11 if track.name == "Melody" else 0.20
            buf = mix[i : i + round((length + tail) * rate)]
            t = np.arange(len(buf)) / rate
            phase = 2 * np.pi * 440 * 2 ** ((msg.note - 69) / 12) * t
            env = (
                np.minimum(t / 0.012, 1)
                * np.maximum(0, 1 - np.maximum(0, t - length) / tail) ** 2
            )
            if track.name == "Drums":
                tone = (
                    np.sin(phase * 1.1)
                    if msg.note == 36
                    else rng.standard_normal(len(t)) * 0.25
                )
                tone *= np.exp(-23 * t)
            elif track.name == "Melody":
                tone = (
                    1.2 * np.sin(phase)
                    + 0.24 * np.sin(2 * phase)
                    + 0.11 * np.sin(3 * phase)
                )
            elif track.name == "Bass":
                tone = 0.85 * np.sin(phase) + 0.37 * np.sin(2 * phase)
            else:
                decay = 1.6 if track.name == "Guitar" else 0.7
                tone = (
                    0.64 * np.sin(phase)
                    + 0.21 * np.sin(2 * phase)
                    + 0.1 * np.sin(3 * phase)
                ) * np.exp(-decay * t)
            buf += velocity / 100 * env * tone
    mix = np.tanh(mix * 0.7)
    sf.write(output, mix, rate)


def write_chart(folder, title, words, notes, chords):
    """Readable chart split at chord changes and every four seconds in long holds."""
    with (folder / "chart.md").open("w") as out:
        print(f"# {title}\n", file=out)
        print(
            "Transcription draft. Each row lists the words and melody notes that start in that interval. Repeated chord labels indicate a sustained harmony. Times follow the video.\n",
            file=out,
        )
        print("| Time | Chord | Words | Melody |\n|---|---|---|---|", file=out)
        for a, b, chord in chords:
            while a < b:
                stop = min(b, a + 4)
                lyric = " ".join(w for t, _, w in words if a <= t < stop)
                melody = " ".join(
                    pitch(n)
                    for t, _, v, n, _ in notes
                    if v == "Melody" and a <= t < stop
                )
                print(
                    f"| {int(a // 60):02}:{a % 60:05.2f} | {chord} | {lyric} | {melody} |",
                    file=out,
                )
                a = stop


def render(folder):
    meta = json.loads((folder / "source.json").read_text())
    duration = meta["end_seconds"] - meta["start_seconds"]
    words = read(folder, "words")
    chords = read(folder, "chords")
    notes = [(a, b, v, int(n), int(vel)) for a, b, v, n, vel in read(folder, "notes")]
    midi(folder, notes, words, chords)
    write_chart(folder, meta["title"], words, notes, chords)

    fonts = {}

    def font(size, bold=False):
        key = (size, bold)
        if key not in fonts:
            fonts[key] = ImageFont.truetype(
                "/System/Library/Fonts/Supplemental/Arial"
                + (" Bold" if bold else "")
                + ".ttf",
                size,
            )
        return fonts[key]

    lines = []
    for w in words:
        if (
            not lines
            or w[0] - lines[-1][-1][1] > 0.85
            or font(40, True).getlength(" ".join(x[2] for x in lines[-1] + [w])) > 1120
            or lines[-1][-1][2].endswith((".", "?", "!"))
        ):
            lines.append([])
        lines[-1].append(w)

    with (folder / "lyrics.txt").open("w") as f:
        for line in lines:
            t = int(line[0][0])
            print(f"[{t // 60:02}:{t % 60:02}]", " ".join(w[2] for w in line), file=f)
    if "--midi-only" in sys.argv:
        return
    temp = tempfile.TemporaryDirectory()
    src = Path(temp.name) / "midi.wav"
    synthesize(folder / "performance.mid", src, duration)
    base = Image.new("RGB", (1280, 720), BG)
    d = ImageDraw.Draw(base)

    def label(x, y, s, size, color=INK, bold=False, anchor="lm"):
        d.text((x, y), s, font=font(size, bold), fill=color, anchor=anchor)

    label(
        48,
        41,
        "SANCTUARY BOSTON     /     " + meta["performance_date"],
        18,
        MUTED,
        True,
    )
    label(46, 92, meta["title"], 40, INK, True)
    label(920, 42, "MELODY", 17, COLORS[0], True)
    label(1100, 42, "CHORD", 17, COLORS[1], True)
    d.rounded_rectangle((44, 151, 1236, 545), 16, "#192a42")

    def y(n):
        return 518 - (n - 28) * 6

    for n in range(36, 85, 12):
        d.line((100, y(n), 1215, y(n)), fill="#33455d")
        label(60, y(n), pitch(n), 15, MUTED)
    parts = list(dict.fromkeys(x[2] for x in notes))
    for i, part in enumerate(parts):
        label(52 + 158 * i, 568, part, 18, COLORS[i], True)
    label(1225, 576, "TRANSCRIPTION DRAFT", 15, MUTED, True, "rm")
    fps = 15
    out = folder / "follow-along.mp4"
    cmd = [
        "ffmpeg",
        "-v",
        "error",
        "-y",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "rgb24",
        "-s",
        "1280x720",
        "-r",
        str(fps),
        "-i",
        "-",
        "-i",
        str(src),
        "-map",
        "0:v",
        "-map",
        "1:a",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "18",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "160k",
        "-movflags",
        "+faststart",
        str(out),
    ]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    cursor = 0
    ordered = sorted(notes)
    visible = []
    for frame in range(int(duration * fps + 0.999)):
        t = frame / fps
        im = base.copy()
        d = ImageDraw.Draw(im)
        while cursor < len(ordered) and ordered[cursor][0] < t + 6:
            visible.append(ordered[cursor])
            cursor += 1
        visible = [e for e in visible if e[1] > t - 2]
        sounding = {part: [] for part in parts}
        lead = []
        for a, b, chord in chords:
            if t - 2 <= a <= t + 5.6:
                label(380 + (a - t) * 140, 165, chord, 16, MUTED, True)
        elapsed = int(t)
        label(
            1224,
            600,
            f"{elapsed // 60}:{elapsed % 60:02} / {int(duration) // 60}:{int(duration) % 60:02}",
            16,
            MUTED,
            False,
            "rm",
        )
        for a, b, v, n, vel in sorted(visible, key=lambda e: e[2] == "Melody"):
            x1, x2 = max(102, 380 + (a - t) * 140), min(1215, 380 + (b - t) * 140)
            if x2 <= x1:
                continue
            active = a <= t < b
            if active:
                sounding[v].append(
                    {36: "Kick", 38: "Snare", 42: "Hat"}.get(n, "")
                    if v == "Drums"
                    else pitch(n)
                )
            if v == "Melody" and active:
                lead.append(pitch(n))
            h = 8 if v == "Melody" else 3
            center = 531 if v == "Drums" else max(196, min(519, y(n)))
            d.rounded_rectangle(
                (x1, center - h, x2, center + h),
                3,
                INK if active else COLORS[parts.index(v)],
            )
            if h == 8 and x2 - x1 > 26:
                label((x1 + x2) / 2, center, pitch(n), 12, BG, True, "mm")
        d.line((380, 154, 380, 543), fill=INK, width=2)
        for i, part in enumerate(parts):
            label(52 + 158 * i, 592, " ".join(sounding[part][:4]), 15, INK)
        label(920, 94, " ".join(lead[:2]) or "–", 35, COLORS[0], True)
        label(
            1100,
            94,
            next((s for a, b, s in chords if a <= t < b), "–"),
            35,
            COLORS[1],
            True,
        )
        line = next((l for l in lines if l[0][0] <= t < l[-1][1]), [])
        x = (1280 - font(40, True).getlength(" ".join(w[2] for w in line))) / 2
        for a, b, s in line:
            label(x, 644, s, 40, COLORS[0] if a <= t < b else INK, True)
            x += font(40, True).getlength(s + " ")
        d.rectangle((0, 711, 1280 * t / duration, 720), fill=COLORS[1])
        proc.stdin.write(im.tobytes())
    proc.stdin.close()
    temp.cleanup()
    if proc.wait():
        raise RuntimeError(out)


if __name__ == "__main__":
    for path in sys.argv[1:]:
        if not path.startswith("--"):
            render(Path(path))
