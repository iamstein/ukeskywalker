#!/usr/bin/env python3
"""List every video on the Sanctuary Boston YouTube channel and build its page.

Writes data/sanctuary-youtube.csv (one row per video) and
libraries/sanctuary-boston-youtube.qmd (the page, built from that CSV).

Each video is sorted into one of three kinds from its title and length:
  song     one song from a worship gathering, a carol sing or a music video
  service  a full worship gathering, start to finish
  other    reflections, readings, chalice lightings, welcomes, announcements
The song name, artist and gathering date are pulled from the title; for the
other kind, the artist column holds the speaker instead. Where the
title is wrong or the guess is, put a row in data/sanctuary-youtube-fixes.csv:
any column left blank there keeps the guessed value.

Run from the repository root:
  python3 _scripts/import_sanctuary_youtube.py            # fetch, then build
  python3 _scripts/import_sanctuary_youtube.py --offline  # rebuild the page from the CSV

Fetching reads the channel's public pages; no API key or sign-in. View counts
are as of the run. New videos have their upload date read from their own page,
a few seconds apart so YouTube does not block the run.

GitHub runs this on the 1st of each month and publishes the result:
.github/workflows/update-sanctuary-youtube.yml.
"""

import csv
import datetime as dt
import html
import json
import re
import sys
import time
import urllib.request
from pathlib import Path

CHANNEL = "https://www.youtube.com/@sanctuaryboston6656"
TABS = ["videos", "shorts", "streams"]
DATA = Path("data/sanctuary-youtube.csv")
FIXES = Path("data/sanctuary-youtube-fixes.csv")
PAGE = Path("libraries/sanctuary-boston-youtube.qmd")
SONGS = Path("songs")
FIELDS = ["id", "kind", "song", "artist", "service_date", "views", "seconds",
          "published", "title"]
UA = {"User-Agent": "Mozilla/5.0", "Accept-Language": "en-US"}
SERVICE_SECONDS = 25 * 60   # longer than this is a full gathering
TALK_SECONDS = 9 * 60       # a non-song this long is a reflection
MIN_KEPT = 0.95             # stop if a run finds less than this share of the last run's videos


# --------------------------------------------------------------------------
# Fetching

def get(url, data=None):
    headers = dict(UA)
    if data is not None:
        data = json.dumps(data).encode()
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=headers)
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read().decode("utf-8")


def find(obj, key):
    """Every value stored under `key`, anywhere in a parsed JSON tree."""
    if isinstance(obj, dict):
        for k, v in obj.items():
            if k == key:
                yield v
            yield from find(v, key)
    elif isinstance(obj, list):
        for v in obj:
            yield from find(v, key)


def views_from(label):
    """'15,176 views' -> 15176; '1.2K views' -> 1200; 'No views' or no count -> 0."""
    m = re.search(r"([\d.,]+)\s*([KM]?)\s+views?\b", label or "", re.I)
    if not m:
        return 0
    n = float(m.group(1).replace(",", ""))
    return int(n * {"": 1, "K": 1000, "M": 1000000}[m.group(2).upper()])


def seconds_from(text):
    """'1:04:31' -> 3871."""
    total = 0
    for part in (text or "").split(":"):
        if not part.isdigit():
            return 0
        total = total * 60 + int(part)
    return total


def videos_in(tree):
    for lv in find(tree, "lockupViewModel"):
        if lv.get("contentType") not in (None, "LOCKUP_CONTENT_TYPE_VIDEO"):
            continue
        meta = lv["metadata"]["lockupMetadataViewModel"]
        parts = [p for row in find(meta, "metadataParts") for p in row]
        labels = [p.get("accessibilityLabel") or p.get("text", {}).get("content", "")
                  for p in parts]
        views = next((views_from(t) for t in labels if "view" in t.lower()), 0)
        badge = next(find(lv, "thumbnailBadgeViewModel"), {})
        yield {"id": lv["contentId"], "title": meta["title"]["content"],
               "views": views, "seconds": seconds_from(badge.get("text"))}
    for sv in find(tree, "shortsLockupViewModel"):
        vid = sv.get("entityId", "").replace("shorts-shelf-item-", "")
        om = sv.get("overlayMetadata", {})
        yield {"id": vid, "title": om.get("primaryText", {}).get("content", ""),
               "views": views_from(sv.get("accessibilityText")), "seconds": 0}


def fetch_channel():
    found = {}
    for tab in TABS:
        try:
            page = get(f"{CHANNEL}/{tab}")
        except urllib.error.HTTPError:
            continue
        m = re.search(r"ytInitialData\s*=\s*(\{.+?\});</script>", page)
        if not m:
            continue
        version = re.search(r'"INNERTUBE_CLIENT_VERSION":"([^"]+)"', page).group(1)
        tree = json.loads(m.group(1))
        # The tab bar links to every tab; only read the one that is selected.
        tree = [t for t in find(tree, "tabRenderer") if t.get("selected")]
        while tree:
            for v in videos_in(tree):
                found.setdefault(v["id"], v)
            token = next((c["continuationEndpoint"]["continuationCommand"]["token"]
                          for c in find(tree, "continuationItemRenderer")
                          if "continuationEndpoint" in c), None)
            if not token:
                break
            body = {"context": {"client": {"clientName": "WEB", "clientVersion": version,
                                           "hl": "en", "gl": "US"}},
                    "continuation": token}
            tree = json.loads(get("https://www.youtube.com/youtubei/v1/browse?prettyPrint=false", body))
        print(f"{tab}: {len(found)} videos so far", file=sys.stderr)
    return list(found.values())


def fetch_published(vid):
    page = get(f"https://www.youtube.com/watch?v={vid}")
    m = re.search(r'"publishDate":"(\d{4}-\d{2}-\d{2})', page)
    return m.group(1) if m else ""


# --------------------------------------------------------------------------
# Reading titles

# A date at the start: 8-19-26, 7 1 26, 5.20.2020, 9. 29.2021, 3-19- 25
LEAD_DATE = re.compile(r"^\s*(\d{1,2})\s*[-. ]\s*(\d{1,2})\s*[-. ]\s*(\d{2}|\d{4})(?!\d)\s*-?\s*")
# A date in brackets at the end: (10.20.2021), (07 20 22), )04.20.22)
TAIL_DATE = re.compile(r"\s*[()](\d{1,2})[-. ](\d{1,2})[-. ](\d{2}|\d{4})\)\s*$")
OTHER_WORDS = re.compile(
    r"reflection|chalice|words of|^reading$|^welcome$|welcome reading|#sanctuarymoment|"
    r"story for all ages|support the|album|announce|sermon|\brev\b|trans day|ash wednesday", re.I)
# "... with Rev. Susan Chorley", "... with Lindsay": a speaker, so not a song
SPEAKER = re.compile(r"\bwith (Rev|[A-Z][a-z]+ [A-Z]|[A-Z][a-z]+$)")
# Words that are part of the channel's naming, not of the song.
NOISE = [
    r"\s*[-–]?\s*the sanctuary boston\s*\(official music video\)",
    r"\s*\(official music video\)",
    r"\s*[-–]\s*sanctuary boston (worship|(annual )?carols & light)\s*$",
    r"\s*[-–]\s*sanctuary boston\s*$",
    r"^\s*[-–]?\s*sanctuary boston (song|music|worship)\s*[-:–]?\s*",
    r"^\s*sanctuary music:\s*",
    r"^\s*sanctuary boston\s*[-–]\s*",
    r"\s*[-–]\s*\d{4} carol sing\s*$",
    r"\s*\(with lyrics\)",
    r"\s*#sanctuaryboston\s*",
]


def make_date(month, day, year):
    year = int(year)
    year += 2000 if year < 100 else 0
    try:
        return dt.date(year, int(month), int(day)).isoformat()
    except ValueError:
        return ""


def split_artist(name):
    """'Closer to Fine by The Indigo Girls' -> ('Closer to Fine', 'The Indigo Girls')."""
    m = re.match(r"(.+?),?\s+[-–]?\s*(?:music and lyrics )?by\s+(.+?)\.?(?:\s+performed by.*)?$", name, re.I)
    if m:
        return m.group(1).strip(" -,"), m.group(2).strip()
    m = re.match(r"(.+?)\s*\(([^()]+)\)$", name)
    if m and not re.search(r"\d|reprise|instrumental|medley", m.group(2), re.I):
        return m.group(1).strip(), m.group(2).strip()
    return name, ""


# A person's name: "Matt Meyer", "Rev. Heather Concannon & Rev. Allison Palm", "LJ Williams".
_NAME = r"(?:Rev\.?\s+)?[A-Z][\w'’-]*(?:\s+[A-Z][\w'’-]*){0,3}"
PERSON = re.compile(rf"{_NAME}(?:\s*&\s*{_NAME})?")
NOT_NAMES = re.compile(r"\b(reflection|worship|sanctuary|boston)\b", re.I)


def split_speaker(text):
    """'Unearthing Shame with K Milano' -> ('Unearthing Shame', 'K Milano'). The
    speaker is found as "Rev. Name - topic", "topic with/by Name" or
    "topic - Name" / "topic, Name"; a bare one-word name only after with or by."""
    def ok(name, one_word=False):
        return (PERSON.fullmatch(name) and not NOT_NAMES.search(name)
                and (one_word or " " in name.strip()))
    def tidy(t):
        t = t.strip(" -–,:")
        return t[1:-1].strip() if re.fullmatch(r"[\"“][^\"“”]*[\"”]", t) else t
    m = re.match(r"(Rev\.?\s+[A-Z][\w'’-]*(?:\s+[A-Z][\w'’-]*){0,3})\s+[-–]\s+(.+)$", text)
    if m:
        return tidy(m.group(2)), m.group(1)
    m = re.match(r"(.+)\s+(?:with|by)\s+(.+)$", text)
    if m and ok(m.group(2), one_word=True):
        return tidy(m.group(1)), m.group(2)
    m = re.match(r"(.+)\s*(?:\s[-–]|,)\s+(.+)$", text)
    if m and ok(m.group(2)):
        return tidy(m.group(1)), m.group(2)
    return text, ""


def read_title(title, seconds):
    """Guess kind, song, artist and gathering date from a video title."""
    text = " ".join(title.split())
    date = ""
    m = LEAD_DATE.match(text)
    if m:
        date, text = make_date(*m.groups()), text[m.end():]
    m = TAIL_DATE.search(text)
    if m:
        date, text = date or make_date(*m.groups()), text[:m.start()]

    full = re.search(r"full (service|worship)", text, re.I)
    if full or (seconds > SERVICE_SECONDS and not re.search(r"reflection", text, re.I)):
        theme = re.sub(r"[\"“”]", "", text)
        theme = re.sub(r"\s*[-–]*\s*(sanctuary boston( worship)?\s*[-–:]*\s*)?(full (service|worship))?\s*$",
                       "", theme, flags=re.I)
        theme = re.sub(r"^\s*(sanctuary boston( worship)?\s*[-:–]*\s*)?(full service\s*[-–]\s*)?", "",
                       theme, flags=re.I)
        return "service", theme.strip(" -–"), "", date

    is_song = re.search(r"sanctuary boston (song|music)\b|carol sing|music video", text, re.I)
    for pattern in NOISE:
        text = re.sub(pattern, "", text, flags=re.I)
    text = text.replace("_", " / ").strip(" -–:")
    if not is_song and (OTHER_WORDS.search(text) or SPEAKER.search(text)
                        or seconds >= TALK_SECONDS or not text):
        talk, speaker = split_speaker(text or title)
        speaker = re.sub(r"\bRev\.?\s+", "Rev. ", speaker)
        return "other", talk, speaker, date
    song, artist = split_artist(text.strip('"'))
    return "song", song, artist, date


# --------------------------------------------------------------------------
# Matching songs to song pages on this site

def key(name):
    name = re.sub(r"\(.*?\)", "", name.lower()).replace("&", "and")
    name = re.sub(r"[^a-z0-9 ]", "", name)
    return re.sub(r"^the |\s+", lambda m: "" if m.group(0) == "the " else " ", name).strip()


def site_songs():
    """Song key -> (page slug, artist) for every song page on this site."""
    pages = {}
    for path in SONGS.glob("*.qmd"):
        text = path.read_text(encoding="utf-8")
        title = re.search(r'^title:\s*"?(.+?)"?\s*$', text, re.M)
        artist = re.search(r'^artist:\s*"?(.*?)"?\s*$', text, re.M)
        if title:
            pages[key(title.group(1))] = (path.stem, artist.group(1) if artist else "")
    return pages


def group_key(name):
    """Key for putting versions of one song in one row: like key(), and also
    'Another World/All Shall Be Well' = 'Another World - All Shall Be Well',
    St = Saint = Street, and 'Medley' left off the end of a two-song name."""
    two = re.search(r"/|\s[-–]\s", name)
    k = key(re.sub(r"\s*[/–]\s*|\s+-\s+", " ", name))
    k = re.sub(r"\b(saint|street)\b", "st", k)
    return re.sub(r" medley$", "", k) if two else k


def same_song(artist, site_artist):
    """Two songs with one title are the same unless both artists are known and share no name."""
    words = lambda a: set(re.findall(r"[a-z]+", a.lower())) - {"the", "and", "by", "of"}
    a, b = words(artist), words(site_artist)
    return not a or not b or bool(a & b)


def site_page(pages, row):
    slug, artist = pages.get(key(row["song"]), (None, ""))
    return slug if slug and same_song(row["artist"], artist) else None


# --------------------------------------------------------------------------
# The page

def esc(s):
    return html.escape(str(s), quote=True)


def nice_date(iso):
    if not iso:
        return ""
    d = dt.date.fromisoformat(iso)
    return f"{d:%b} {d.day}, {d.year}"


def length(seconds):
    s = int(seconds or 0)
    if not s:
        return ""
    h, rem = divmod(s, 3600)
    return f"{h}:{rem // 60:02d}:{rem % 60:02d}" if h else f"{rem // 60}:{rem % 60:02d}"


def watch(vid, text, extra=""):
    return f'<a href="https://www.youtube.com/watch?v={esc(vid)}{extra}">{esc(text)}</a>'


def views(row):
    v = row["views"]
    return cell(f"{int(v):,}" if str(v).strip() else "", v)


def cell(text, sort=None):
    attr = f' data-sort="{esc(sort)}"' if sort is not None else ""
    return f"<td{attr}>{text}</td>"


def table(table_id, headers, rows):
    head = "".join(f'<th data-type="{t}"' + (' aria-label="Play"' if t == "none" else "") + f'>{esc(h)}</th>'
                   for h, t in headers)
    body = "\n".join("<tr>" + "".join(r) + "</tr>" for r in rows)
    return (f'<div class="video-table-wrap">\n'
            f'<table id="{table_id}" class="table table-striped table-hover table-sm video-table" '
            f'data-quarto-disable-processing="true">\n'
            f"<thead><tr>{head}</tr></thead>\n<tbody>\n{body}\n</tbody>\n</table>\n</div>")


def play_cell(row, label=None):
    """A ▶ button for the player in assets/video-player.js."""
    title = row["song"] or "Worship gathering"
    d = nice_date(row["service_date"] or row["published"])
    return cell(f'<button type="button" class="play-btn" data-vid="{esc(row["id"])}" '
                f'data-title="{esc(title)}" data-date="{esc(("Sung " if row["kind"] == "song" else "") + d)}" '
                f'aria-label="Play {esc(title)}" title="Play">▶</button>')


def controls(table_id, placeholder, noun):
    """Filter box and Play buttons above a table."""
    return f"""```{{=html}}
<div class="video-controls">
<input type="search" class="form-control video-filter" data-table="{table_id}" placeholder="{esc(placeholder)}">
<button type="button" class="btn btn-sm btn-primary play-all" data-table="{table_id}">▶ Play {noun}</button>
<button type="button" class="btn btn-sm btn-outline-primary play-all" data-table="{table_id}" data-shuffle="1">Shuffle</button>
</div>
```"""


def date_cell(row):
    d = row["service_date"] or row["published"]
    return cell(esc(nice_date(d)), d)


def build_page(rows, as_of):
    pages = site_songs()
    services = {r["service_date"]: r for r in rows if r["kind"] == "service" and r["service_date"]}
    songs = [r for r in rows if r["kind"] == "song"]
    # A song's artist, when only one is named on any of its videos, goes on all of them.
    artists = {}
    for r in songs:
        if r["artist"]:
            artists.setdefault(key(r["song"]), set()).add(r["artist"])
    for r in songs:
        named = artists.get(key(r["song"]), set())
        if not r["artist"] and len(named) == 1:
            r["artist"] = next(iter(named))
    # One row per song. Versions with the same name are one song unless both
    # name artists that share no word. The most-viewed version is the row's
    # link; the rest are numbered links under Other versions.
    groups = {}
    for r in sorted(songs, key=lambda r: (-int(r["views"] or 0), r["service_date"] or r["published"])):
        versions = groups.setdefault(group_key(r["song"]), [])
        for g in versions:
            if same_song(r["artist"], next((v["artist"] for v in g if v["artist"]), "")):
                g.append(r)
                break
        else:
            versions.append([r])
    song_groups = [g for versions in groups.values() for g in versions]
    distinct = len(song_groups)

    song_rows = []
    for g in sorted(song_groups, key=lambda g: key(g[0]["song"])):
        r, rest = g[0], g[1:]
        svc = services.get(r["service_date"])
        page = next((site_page(pages, v) for v in g if site_page(pages, v)), None)
        total = sum(int(v["views"] or 0) for v in g)
        others = " ".join(
            f'<a href="https://www.youtube.com/watch?v={esc(v["id"])}" '
            f'title="{esc(nice_date(v["service_date"] or v["published"]) or "Undated")} · '
            f'{int(v["views"] or 0):,} views">{i}</a>' for i, v in enumerate(rest, 1))
        song_rows.append([
            play_cell(r),
            cell(watch(r["id"], r["song"]), key(r["song"])),
            cell(esc(next((v["artist"] for v in g if v["artist"]), ""))),
            date_cell(r),
            cell(f"{total:,}", total),
            cell(f'<span class="versions">{others}</span>', len(rest)),
            cell(watch(svc["id"], "Full service") if svc else ""),
            cell(f'<a href="../songs/{page}.html">Chords</a>' if page else ""),
        ])

    svc_rows = []
    for r in sorted((r for r in rows if r["kind"] == "service"),
                    key=lambda r: r["service_date"] or r["published"], reverse=True):
        sung = sorted((s for s in songs if s["service_date"] and s["service_date"] == r["service_date"]),
                      key=lambda s: s["song"])
        play = (f'<button type="button" class="btn btn-sm btn-outline-primary play-set" '
                f'data-vids="{" ".join(esc(s["id"]) for s in sung)}" '
                f'aria-label="Play the songs from {esc(nice_date(r["service_date"]))}">▶ Songs</button>'
                if sung else "")
        svc_rows.append([
            cell(play),
            date_cell(r),
            cell(watch(r["id"], r["song"] or "Worship gathering"), r["song"]),
            cell(" · ".join(watch(s["id"], s["song"]) for s in sung)),
            cell(length(r["seconds"]), r["seconds"]),
            views(r),
        ])

    other_rows = []
    for r in sorted((r for r in rows if r["kind"] == "other"),
                    key=lambda r: r["service_date"] or r["published"], reverse=True):
        other_rows.append([
            play_cell(r),
            date_cell(r),
            cell(watch(r["id"], r["song"]), r["song"].lower()),
            cell(esc(r["artist"]), r["artist"].lower()),
            cell(length(r["seconds"]), r["seconds"]),
            views(r),
        ])

    return f"""---
title: "Sanctuary Boston on YouTube"
toc: true
toc-depth: 2
format:
  html:
    page-layout: full
    include-after-body:
      - text: |
          <script src="../assets/video-table.js"></script>
          <script src="../assets/video-player.js"></script>
---

<!-- Built by _scripts/import_sanctuary_youtube.py from data/sanctuary-youtube.csv
     and data/sanctuary-youtube-fixes.csv. Edit those, not this file: the next run
     overwrites it. -->
<!-- as-of: {as_of} -->

Every video on the [Sanctuary Boston YouTube channel]({CHANNEL}), as of
{nice_date(as_of)}: {len(songs)} song videos ({distinct} different songs),
{len(svc_rows)} full worship gatherings, and {len(other_rows)} reflections and
other parts of the service. View counts are as of that date.

Most songs were filmed during a worship gathering, and many more than once.
Each song has one row, linked to its most-watched video; **Other versions**
links the rest, numbered from most to least watched (point at a number to see
its date and views), and **Views** adds up every version. **Full service**
links to the whole gathering the main version was sung in, when that is on the
channel too. **Chords** links to the song's page on this site.
Type in a box to filter its table; click a column heading to sort.

**Listening here.** Press ▶ beside a song, or **Play songs** to play every song
the table shows, top to bottom, each in its most-watched version; filter or sort first to choose what plays.
**▶ Songs** beside a gathering plays the songs sung that night. Only songs play
unless you press play in the reflections table. A small player stays in the
corner while you scroll. On a phone it plays while this page is open and the
screen is on.

## Songs

{controls("song-videos", "Filter songs by title, artist or date", "songs")}

```{{=html}}
{table("song-videos", [("", "none"), ("Song", "text"), ("Artist", "text"), ("Sung", "text"),
                  ("Views", "number"), ("Other versions", "number"), ("Gathering", "text"),
                  ("This site", "text")], song_rows)}
```

## Full services

<input type="search" class="form-control video-filter" data-table="service-videos" placeholder="Filter services by theme, song or date">

```{{=html}}
{table("service-videos", [("", "none"), ("Date", "text"), ("Theme", "text"), ("Songs from this gathering", "text"),
                     ("Length", "number"), ("Views", "number")], svc_rows)}
```

## Reflections and other videos

{controls("other-videos", "Filter by title, speaker or date", "these")}

```{{=html}}
{table("other-videos", [("", "none"), ("Date", "text"), ("Video", "text"), ("Speaker", "text"), ("Length", "number"),
                  ("Views", "number")], other_rows)}
```
"""


# --------------------------------------------------------------------------

def read_csv(path):
    if not path.exists():
        return []
    with path.open(newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def main():
    offline = "--offline" in sys.argv
    old = {r["id"]: r for r in read_csv(DATA)}
    fixes = {r["id"]: r for r in read_csv(FIXES)}

    if offline:
        videos = [{"id": r["id"], "title": r["title"], "views": r["views"],
                   "seconds": r["seconds"]} for r in old.values()]
        # The counts are unchanged, so keep the date they were read on.
        m = re.search(r"<!-- as-of: (\d{4}-\d{2}-\d{2}) -->", PAGE.read_text(encoding="utf-8")) \
            if PAGE.exists() else None
        as_of = m.group(1) if m else dt.date.today().isoformat()
    else:
        videos = fetch_channel()
        # Far fewer videos than last time means YouTube blocked the run or changed
        # its pages, not that they were deleted: stop before overwriting the list.
        if len(videos) < MIN_KEPT * len(old):
            sys.exit(f"Read only {len(videos)} videos; the last run had {len(old)}. "
                     "Nothing was changed.")
        as_of = dt.date.today().isoformat()

    rows = []
    for v in videos:
        published = old.get(v["id"], {}).get("published", "")
        if not published and not offline:
            time.sleep(4)
            try:
                published = fetch_published(v["id"])
            except Exception as e:  # keep going; the date can be read next run
                print(f"could not read upload date of {v['id']}: {e}", file=sys.stderr)
        # A count the channel page did not show is unknown, not zero:
        # keep the last one read, or leave it blank.
        prev = old.get(v["id"], {})
        views = v["views"] or prev.get("views", "")
        seconds = v["seconds"] or prev.get("seconds", "")
        kind, song, artist, date = read_title(v["title"], int(seconds or 0))
        row = {"id": v["id"], "kind": kind, "song": song, "artist": artist,
               "service_date": date, "views": views, "seconds": seconds,
               "published": published, "title": v["title"]}
        for field, value in fixes.get(v["id"], {}).items():
            if field in ("kind", "song", "artist", "service_date") and value.strip():
                row[field] = "" if value.strip() == "-" else value.strip()
        rows.append(row)

    # "... - 2024 Carol Sing" has a year but no date: use that December's carol service.
    carols = {r["service_date"][:4]: r["service_date"] for r in rows
              if r["kind"] == "service" and re.search(r"carol", r["song"], re.I) and r["service_date"]}
    for r in rows:
        m = re.search(r"(\d{4}) Carol Sing", r["title"])
        if m and not r["service_date"]:
            r["service_date"] = carols.get(m.group(1), "")

    rows.sort(key=lambda r: (r["published"], r["id"]), reverse=True)
    with DATA.open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=FIELDS)
        w.writeheader()
        w.writerows(rows)
    PAGE.write_text(build_page(rows, as_of), encoding="utf-8")
    counts = {k: sum(1 for r in rows if r["kind"] == k) for k in ("song", "service", "other")}
    print(f"{len(rows)} videos: {counts}. Wrote {DATA} and {PAGE}.", file=sys.stderr)


if __name__ == "__main__":
    main()
