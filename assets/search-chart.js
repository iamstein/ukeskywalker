/* Charts for the Site Statistics page: times shown on Google and clicks, each
   day, as two charts one above the other on the same dates (never one chart
   with two scales). Marked days get a dashed line. Point at a chart to read a
   day. The data is the JSON in figure.search-charts, written by
   _scripts/build_stats.py. */
(function () {
  "use strict";
  var NS = "http://www.w3.org/2000/svg";
  var SERIES = [
    { key: "i", title: "Times shown on Google", cls: "is-shown" },
    { key: "c", title: "Clicks", cls: "is-clicks" }
  ];

  function el(name, attrs, parent) {
    var e = document.createElementNS(NS, name);
    for (var k in attrs) { e.setAttribute(k, attrs[k]); }
    if (parent) { parent.appendChild(e); }
    return e;
  }
  function day(iso) { var p = iso.split("-"); return new Date(+p[0], p[1] - 1, +p[2]); }
  function nice(iso, withYear) {
    var d = day(iso);
    return d.toLocaleDateString("en-US", withYear ? { month: "short", day: "numeric", year: "numeric" }
                                                  : { month: "short", day: "numeric" });
  }
  // A whole-number step (1, 2, 5, 10, 20, 50...) giving at most five steps up to v.
  function niceStep(v) {
    for (var p = 1; ; p *= 10) {
      for (var f of [1, 2, 5]) { if (v / (f * p) <= 5) { return f * p; } }
    }
  }

  function draw(fig, data) {
    var old = fig.querySelectorAll(".search-panel, .search-tip");
    old.forEach(function (n) { n.remove(); });
    var days = data.days, n = days.length;
    var W = Math.max(280, fig.clientWidth), H = 190;
    var L = 46, R = 12, T = 44, B = 26;
    var x = function (i) { return L + (W - L - R) * i / (n - 1); };
    var index = {};
    days.forEach(function (d, i) { index[d.d] = i; });
    var panels = [];

    SERIES.forEach(function (s, si) {
      var wrap = document.createElement("div");
      wrap.className = "search-panel";
      var h = document.createElement("div");
      h.className = "search-panel-title";
      h.textContent = s.title;
      wrap.appendChild(h);
      var top = si === 0 ? T : 12;
      var svg = el("svg", { width: W, height: H - T + top, viewBox: "0 0 " + W + " " + (H - T + top),
                            role: "img", "aria-label": s.title + " each day" }, wrap);
      fig.appendChild(wrap);  // in the page now, so label widths can be measured
      var most = Math.max(1, Math.max.apply(null, days.map(function (d) { return d[s.key]; })));
      var step = niceStep(most), max = step * Math.ceil(most / step);
      var bottom = H - T + top - B;
      var y = function (v) { return bottom - (bottom - top) * v / max; };
      // Grid and y labels.
      for (var v = 0; v <= max; v += step) {
        el("line", { x1: L, x2: W - R, y1: y(v), y2: y(v), class: "search-grid" + (v === 0 ? " is-base" : "") }, svg);
        el("text", { x: L - 8, y: y(v) + 4, class: "search-axis", "text-anchor": "end" }, svg).textContent =
          v.toLocaleString("en-US");
      }
      // Month labels along the bottom.
      days.forEach(function (d, i) {
        if (d.d.slice(8) === "01") {
          el("line", { x1: x(i), x2: x(i), y1: bottom, y2: bottom + 4, class: "search-grid is-base" }, svg);
          el("text", { x: x(i), y: bottom + 18, class: "search-axis", "text-anchor": "middle" }, svg).textContent =
            day(d.d).toLocaleDateString("en-US", { month: "short" });
        }
      });
      // Marked days: a dashed line on both charts, the label once, above the top chart.
      data.marks.forEach(function (m, mi) {
        var i = index[m.date];
        if (i === undefined) { return; }
        // Each label has its own row, and its line starts at that row, so a
        // label right of its line never crosses a later line.
        var line = el("line", { x1: x(i), x2: x(i), y1: si === 0 ? 4 + mi * 17 : top, y2: bottom,
                                class: "search-mark" }, svg);
        if (si === 0) {
          var t = el("text", { x: x(i) + 5, y: 16 + mi * 17, class: "search-mark-label" }, svg);
          t.textContent = m.label;
          if (x(i) + 5 + t.getComputedTextLength() > W) { t.textContent = m.short; }
          var len = t.getComputedTextLength();
          if (x(i) + 5 + len > W) {
            // No room right of the line: end the label at the right edge, with
            // its line starting below it, unless that would cross an earlier line.
            var earlier = data.marks.slice(0, mi).map(function (e) { return x(index[e.date]); });
            var crosses = earlier.some(function (ex) { return ex > W - len - 2; });
            t.setAttribute("x", crosses ? x(i) - 5 : W - 2);
            t.setAttribute("text-anchor", "end");
            if (!crosses) { line.setAttribute("y1", 21 + mi * 17); }
          }
        }
      });
      // The line.
      var dpath = days.map(function (d, i) { return (i ? "L" : "M") + x(i).toFixed(1) + "," + y(d[s.key]).toFixed(1); }).join("");
      el("path", { d: dpath, class: "search-line " + s.cls }, svg);
      var cross = el("line", { x1: 0, x2: 0, y1: top, y2: bottom, class: "search-cross", visibility: "hidden" }, svg);
      var dot = el("circle", { r: 4, class: "search-dot " + s.cls, visibility: "hidden" }, svg);
      panels.push({ svg: svg, cross: cross, dot: dot, y: y, key: s.key });
    });

    var tip = document.createElement("div");
    tip.className = "search-tip";
    tip.hidden = true;
    fig.appendChild(tip);

    function show(evt) {
      var r = panels[0].svg.getBoundingClientRect();
      var i = Math.round((evt.clientX - r.left - L) / (W - L - R) * (n - 1));
      if (i < 0 || i >= n) { hide(); return; }
      var d = days[i];
      panels.forEach(function (p) {
        p.cross.setAttribute("x1", x(i)); p.cross.setAttribute("x2", x(i));
        p.cross.setAttribute("visibility", "visible");
        p.dot.setAttribute("cx", x(i)); p.dot.setAttribute("cy", p.y(d[p.key]));
        p.dot.setAttribute("visibility", "visible");
      });
      tip.innerHTML = "<strong>" + nice(d.d, true) + "</strong><br>" + d.i.toLocaleString("en-US") +
        " shown · " + d.c.toLocaleString("en-US") + (d.c === 1 ? " click" : " clicks");
      tip.hidden = false;
      var fr = fig.getBoundingClientRect();
      var left = r.left - fr.left + x(i) + 12;
      if (left + tip.offsetWidth > fr.width) { left = r.left - fr.left + x(i) - 12 - tip.offsetWidth; }
      tip.style.left = Math.max(0, left) + "px";
      tip.style.top = (evt.clientY - fr.top - tip.offsetHeight - 12) + "px";
    }
    function hide() {
      tip.hidden = true;
      panels.forEach(function (p) {
        p.cross.setAttribute("visibility", "hidden");
        p.dot.setAttribute("visibility", "hidden");
      });
    }
    panels.forEach(function (p) {
      p.svg.addEventListener("pointermove", show);
      p.svg.addEventListener("pointerdown", show);
      p.svg.addEventListener("pointerleave", hide);
    });
  }

  document.querySelectorAll("figure.search-charts").forEach(function (fig) {
    var data = JSON.parse(fig.querySelector("script.search-data").textContent);
    var width = 0;
    var redraw = function () {
      if (fig.clientWidth !== width) { width = fig.clientWidth; draw(fig, data); }
    };
    redraw();
    if (window.ResizeObserver) { new ResizeObserver(redraw).observe(fig); }
  });
})();
