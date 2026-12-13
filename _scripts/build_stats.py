"""Build stats/_search.md, the Google Search part of the Site Statistics page,
from a Search Console export.

Usage, from the repository root:
  python3 _scripts/build_stats.py stats/2026-12-13/2026-12-13-Export-Daily

The export is Search Console > Performance (the main report, not "Generative AI
features") > Last 16 months > Export > Download CSV, unzipped into a folder under
stats/. It must hold Chart.csv with one row per day, and Pages.csv and Queries.csv.

stats/stats.qmd is written by hand and includes the file this script writes, so
rerunning it never touches the page's own text.
"""

import csv
import datetime as dt
import html
import json
import re
import sys
from pathlib import Path

OUT = Path("stats/_search.md")
SONGS = Path("songs")
# The chart starts here: before it there was almost nothing to see.
CHART_FROM = "2026-09-01"
# Days marked on the chart.
MARKS = [
    {"date": "2026-10-19", "label": "Oct 19: the Quarto site goes live", "short": "Oct 19: site live"},
    {"date": "2026-11-17", "label": "Nov 17: HTTPS certificate fixed", "short": "Nov 17: HTTPS fixed"},
]
TOP = 15


def read(folder, name):
    with (folder / name).open(newline="", encoding="utf-8-sig") as f:
        return list(csv.DictReader(f))


def num(s):
    return int(s or 0)


def pos(s):
    return f"{float(s):.0f}" if s else ""


def nice(iso):
    d = dt.date.fromisoformat(iso)
    return f"{d:%b} {d.day}, {d.year}"


def song_title(slug):
    page = SONGS / f"{slug}.qmd"
    if page.exists():
        m = re.search(r'^title:\s*"?(.+?)"?\s*$', page.read_text(encoding="utf-8"), re.M)
        if m:
            return m.group(1)
    return slug.replace("-", " ").title()


def esc(s):
    return html.escape(str(s), quote=True)


def table(headers, rows):
    """A table assets/video-table.js can sort: click a heading to sort by it.
    headers: (title, type) with type text, number or place (a number where
    smaller is better, so its first click sorts smallest first). rows: lists
    of (shown text as HTML, sort value or None)."""
    head = "".join(
        f'<th data-type="{"number" if t == "place" else t}"'
        + (' data-first="asc"' if t == "place" else "")
        + (' class="num"' if t != "text" else "") + f">{esc(h)}</th>" for h, t in headers)
    body = "\n".join(
        "<tr>" + "".join(
            f"<td" + (f' data-sort="{esc(v)}"' if v is not None else "")
            + (' class="num"' if headers[i][1] != "text" else "") + f">{text}</td>"
            for i, (text, v) in enumerate(r)) + "</tr>" for r in rows)
    return ('```{=html}\n<div class="video-table-wrap">\n'
            '<table class="table table-striped table-hover table-sm video-table stats-table" '
            'data-quarto-disable-processing="true">\n'
            f"<thead><tr>{head}</tr></thead>\n<tbody>\n{body}\n</tbody>\n</table>\n</div>\n```")


def main(folder):
    folder = Path(folder)
    days = read(folder, "Chart.csv")
    pages = read(folder, "Pages.csv")
    queries = read(folder, "Queries.csv")
    if "Date" not in days[0]:
        sys.exit("Chart.csv must have one row per day: export with the Daily view.")

    first, last = days[0]["Date"], days[-1]["Date"]
    clicks = sum(num(d["Clicks"]) for d in days)
    shows = sum(num(d["Impressions"]) for d in days)
    since = MARKS[0]["date"]
    clicks_since = sum(num(d["Clicks"]) for d in days if d["Date"] >= since)
    shows_since = sum(num(d["Impressions"]) for d in days if d["Date"] >= since)

    # Song pages only, one row per song.
    songs = {}
    for p in pages:
        m = re.search(r"/songs/([^/]+)\.html$", p["Top pages"])
        if not m:
            continue
        s = songs.setdefault(m.group(1), {"clicks": 0, "shows": 0, "pos": p["Position"]})
        s["clicks"] += num(p["Clicks"])
        s["shows"] += num(p["Impressions"])

    def song_row(slug, s):
        title = song_title(slug)
        return [(f'<a href="../songs/{esc(slug)}.html">{esc(title)}</a>', title.lower()),
                (f"{s['shows']:,}", s["shows"]), (f"{s['clicks']:,}", s["clicks"]),
                (pos(s["pos"]), s["pos"])]

    song_head = [("Song", "text"), ("Times shown", "number"), ("Clicks", "number"),
                 ("Average place", "place")]
    shown = sorted(songs.items(), key=lambda kv: (-kv[1]["shows"], -kv[1]["clicks"], kv[0]))[:TOP]
    clicked = sorted(((k, v) for k, v in songs.items() if v["clicks"]),
                     key=lambda kv: (-kv[1]["clicks"], -kv[1]["shows"], kv[0]))
    top_q = sorted(queries, key=lambda q: (-num(q["Impressions"]), -num(q["Clicks"])))[:TOP]

    chart = [{"d": d["Date"], "c": num(d["Clicks"]), "i": num(d["Impressions"])}
             for d in days if d["Date"] >= CHART_FROM]
    weeks = {}
    for d in chart:
        day = dt.date.fromisoformat(d["d"])
        start = (day - dt.timedelta(days=day.weekday())).isoformat()
        w = weeks.setdefault(start, [0, 0])
        w[0] += d["i"]
        w[1] += d["c"]

    out = []
    out.append(f"""<!-- Built by _scripts/build_stats.py from {folder.as_posix()}. Edit that
     script, not this file: the next run overwrites it. -->

From {nice(first)} to {nice(last)}, Google showed a page of this site in its
search results **{shows:,} times**, and people clicked through **{clicks:,} times**.
Almost all of that came after {nice(since)}: {shows_since:,} showings and
{clicks_since:,} clicks.

## Each day on Google

```{{=html}}
<figure class="search-charts" aria-label="Times shown on Google and clicks each day, from {nice(CHART_FROM)} to {nice(last)}">
<script type="application/json" class="search-data">{json.dumps({"days": chart, "marks": MARKS})}</script>
<noscript>The charts need JavaScript; the numbers are in the table below.</noscript>
</figure>
```

**Times shown** counts each time a page of this site came up in someone's
Google results; **clicks** counts the times someone clicked through to it.
Point at the charts to read a day.

<details>
<summary>The numbers, week by week</summary>

""")
    out.append(table([("Week of", "text"), ("Times shown", "number"), ("Clicks", "number")],
                     [[(nice(w), w), (f"{v[0]:,}", v[0]), (f"{v[1]:,}", v[1])]
                      for w, v in sorted(weeks.items())]))
    out.append(f"""

</details>

## Songs Google showed most

The song pages that came up most often in Google results.
**Average place** is where the page sat in the results, on average: 1 is the
top, and 10 is about the bottom of the first page. Click a column heading to
sort by it; click again to reverse.

""")
    out.append(table(song_head, [song_row(k, v) for k, v in shown]))
    out.append(f"""

## Songs people clicked

Every song page someone reached from Google: {len(clicked)} songs, {sum(v['clicks'] for _, v in clicked)} clicks.

""")
    out.append(table(song_head, [song_row(k, v) for k, v in clicked]))
    out.append("""

## What people searched for

The searches that showed this site most often.

""")
    out.append(table([("Search", "text"), ("Times shown", "number"), ("Clicks", "number"),
                      ("Average place", "place")],
                     [[(esc(q["Top queries"]), q["Top queries"].lower()),
                       (f"{num(q['Impressions']):,}", num(q["Impressions"])),
                       (f"{num(q['Clicks']):,}", num(q["Clicks"])),
                       (pos(q["Position"]), q["Position"])] for q in top_q]))
    out.append("\n")
    OUT.write_text("".join(out), encoding="utf-8")
    print(f"Wrote {OUT}: {len(songs)} songs, {len(chart)} days charted.", file=sys.stderr)


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
