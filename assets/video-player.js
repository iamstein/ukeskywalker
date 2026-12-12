// A small player for the Sanctuary Boston YouTube page. It plays a queue of
// videos one after another in a YouTube player that stays in the corner.
//
//   ▶ in a row             play that video, then the rows below it
//   Play / Shuffle buttons  play every row the table shows, in order or shuffled
//   ▶ Songs on a gathering  play the songs sung that night
//
// Nothing plays, and nothing is loaded from YouTube, until you press a play
// button: never autoplay when the page opens. Only the tables' own buttons
// start it, so it plays songs unless you press play on the reflections table. YouTube's rules require the video to stay
// visible, so it is shown, not hidden.
(function () {
  var queue = [], at = -1, player = null, apiLoading = false, pending = null;

  // Small drawn icons, so phones do not turn the buttons into emoji.
  function icon(d) {
    return '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="currentColor"><path d="' + d + '"/></svg>';
  }
  var ICON = {
    prev: icon("M6 5h2v14H6zM20 5v14L9 12z"),
    next: icon("M16 5h2v14h-2zM4 5l11 7-11 7z"),
    play: icon("M7 4l13 8-13 8z"),
    pause: icon("M6 4h4v16H6zM14 4h4v16h-4z"),
    close: icon("M6.4 5L12 10.6 17.6 5 19 6.4 13.4 12 19 17.6 17.6 19 12 13.4 6.4 19 5 17.6 10.6 12 5 6.4z")
  };
  var panel, titleEl, infoEl, playBtn;

  // Everything known about a video, from its ▶ button: id -> {title, date}
  var known = {};
  document.querySelectorAll(".play-btn[data-vid]").forEach(function (b) {
    known[b.getAttribute("data-vid")] = {
      id: b.getAttribute("data-vid"),
      title: b.getAttribute("data-title"),
      date: b.getAttribute("data-date")
    };
  });

  function item(id) { return known[id] || { id: id, title: "", date: "" }; }

  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1)), t = a[i];
      a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  // The rows a table shows right now, top to bottom (after filter and sort).
  function shownIds(table) {
    var ids = [];
    Array.prototype.forEach.call(table.tBodies[0].rows, function (row) {
      var b = row.querySelector(".play-btn[data-vid]");
      if (b && !row.hidden) ids.push(b.getAttribute("data-vid"));
    });
    return ids;
  }

  function buildPanel() {
    panel = document.createElement("div");
    panel.className = "video-player";
    panel.setAttribute("role", "region");
    panel.setAttribute("aria-label", "Player");
    panel.innerHTML =
      '<div class="video-player-frame"><div id="video-player-yt"></div></div>' +
      '<div class="video-player-bar">' +
      '  <div class="video-player-text"><div class="video-player-title"></div>' +
      '  <div class="video-player-info"></div></div>' +
      '  <div class="video-player-buttons">' +
      '    <button type="button" data-act="prev" aria-label="Previous" title="Previous">' + ICON.prev + "</button>" +
      '    <button type="button" data-act="toggle" aria-label="Pause" title="Pause">' + ICON.pause + "</button>" +
      '    <button type="button" data-act="next" aria-label="Next" title="Next">' + ICON.next + "</button>" +
      '    <button type="button" data-act="close" aria-label="Stop and close" title="Stop and close">' + ICON.close + "</button>" +
      "  </div>" +
      "</div>";
    document.body.appendChild(panel);
    titleEl = panel.querySelector(".video-player-title");
    infoEl = panel.querySelector(".video-player-info");
    playBtn = panel.querySelector('[data-act="toggle"]');
    panel.addEventListener("click", function (e) {
      var b = e.target.closest && e.target.closest("button");
      var act = b && b.getAttribute("data-act");
      if (act === "prev") go(at - 1);
      else if (act === "next") go(at + 1);
      else if (act === "toggle") toggle();
      else if (act === "close") close();
    });
  }

  function loadApi(then) {
    if (window.YT && window.YT.Player) return then();
    pending = then;
    if (apiLoading) return;
    apiLoading = true;
    var previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = function () {
      if (previous) previous();
      if (pending) { var f = pending; pending = null; f(); }
    };
    var s = document.createElement("script");
    s.src = "https://www.youtube.com/iframe_api";
    document.head.appendChild(s);
  }

  function showPlaying(id) {
    document.querySelectorAll("tr.is-playing").forEach(function (r) { r.classList.remove("is-playing"); });
    document.querySelectorAll('.play-btn[data-vid="' + id + '"]').forEach(function (b) {
      var row = b.closest("tr");
      if (row) row.classList.add("is-playing");
    });
  }

  function go(i) {
    if (i < 0 || i >= queue.length) {
      if (i >= queue.length) { setPaused(true); infoEl.textContent = "End of the list"; }
      return;
    }
    at = i;
    var v = item(queue[at]);
    titleEl.textContent = v.title || "Video";
    infoEl.textContent = (v.date ? v.date + " · " : "") + (at + 1) + " of " + queue.length;
    showPlaying(v.id);
    setPaused(false);
    if (player && player.loadVideoById) {
      player.loadVideoById(v.id);
    } else if (!player) {
      loadApi(function () {
        player = new YT.Player("video-player-yt", {
          width: "100%", height: "100%", videoId: queue[at],
          playerVars: { autoplay: 1, playsinline: 1, rel: 0 },
          events: {
            // Another ▶ may have been pressed while the player was loading.
            onReady: function (e) { e.target.loadVideoById(queue[at]); },
            onStateChange: function (e) {
              if (e.data === YT.PlayerState.ENDED) go(at + 1);
              else if (e.data === YT.PlayerState.PLAYING) setPaused(false);
              else if (e.data === YT.PlayerState.PAUSED) setPaused(true);
            },
            // A video that will not play here (removed, private, or not
            // allowed on other sites): skip it.
            onError: function () { setTimeout(function () { go(at + 1); }, 800); }
          }
        });
      });
    }
  }

  function setPaused(paused) {
    playBtn.innerHTML = paused ? ICON.play : ICON.pause;
    playBtn.setAttribute("aria-label", paused ? "Play" : "Pause");
    playBtn.title = paused ? "Play" : "Pause";
  }

  function toggle() {
    if (!player || !player.getPlayerState) return;
    if (player.getPlayerState() === YT.PlayerState.PLAYING) player.pauseVideo();
    else if (player.getPlayerState() === YT.PlayerState.ENDED) go(at);
    else player.playVideo();
  }

  function close() {
    if (player && player.stopVideo) player.stopVideo();
    panel.hidden = true;
    document.body.classList.remove("video-player-open");
    showPlaying(null);
  }

  function start(ids, from) {
    if (!ids.length) return;
    if (!panel) buildPanel();
    panel.hidden = false;
    document.body.classList.add("video-player-open");
    queue = ids;
    go(from || 0);
  }

  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("button");
    if (!b) return;
    if (b.classList.contains("play-btn")) {
      // This row, then the rows shown below it.
      var ids = shownIds(b.closest("table"));
      var i = ids.indexOf(b.getAttribute("data-vid"));
      start(i < 0 ? [b.getAttribute("data-vid")] : ids, Math.max(i, 0));
    } else if (b.classList.contains("play-all")) {
      var all = shownIds(document.getElementById(b.getAttribute("data-table")));
      start(b.hasAttribute("data-shuffle") ? shuffle(all) : all, 0);
    } else if (b.classList.contains("play-set")) {
      start(b.getAttribute("data-vids").split(/\s+/).filter(Boolean), 0);
    }
  });
})();
