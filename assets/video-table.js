// Sorting and filtering for the tables on the Sanctuary Boston YouTube page
// and the Site Statistics page.
// Click a column heading to sort by it (again to reverse). Type in the box
// above a table to show only the rows that contain every word typed.
(function () {
  function value(row, i, type) {
    var td = row.cells[i];
    var v = td.hasAttribute("data-sort") ? td.getAttribute("data-sort") : td.textContent;
    v = v.trim();
    if (v === "") return "";   // unknown: sorts last
    return type === "number" ? (parseFloat(v) || 0) : v.toLowerCase();
  }

  document.querySelectorAll("table.video-table").forEach(function (table) {
    var body = table.tBodies[0];
    table.querySelectorAll("thead th").forEach(function (th, i) {
      if (th.getAttribute("data-type") === "none") return;   // the play column
      th.setAttribute("role", "button");
      th.setAttribute("tabindex", "0");
      th.title = "Sort by " + th.textContent;
      function sort() {
        var type = th.getAttribute("data-type");
        // The first click sorts numbers biggest first and text A to Z, or
        // smallest first for a heading marked data-first="asc" (such as an
        // average place, where 1 is best); a second click reverses it.
        var first = th.getAttribute("data-first") === "asc" ? 1 : type === "number" ? -1 : 1;
        var shown = th.getAttribute("aria-sort") === (first === 1 ? "ascending" : "descending");
        var dir = shown ? -first : first;
        var rows = Array.prototype.slice.call(body.rows);
        rows.sort(function (a, b) {
          var x = value(a, i, type), y = value(b, i, type);
          if (x === "" && y !== "") return 1;   // blanks last, either way
          if (y === "" && x !== "") return -1;
          return x < y ? -dir : x > y ? dir : 0;
        });
        rows.forEach(function (r) { body.appendChild(r); });
        table.querySelectorAll("thead th").forEach(function (h) { h.removeAttribute("aria-sort"); });
        th.setAttribute("aria-sort", dir === 1 ? "ascending" : "descending");
      }
      th.addEventListener("click", sort);
      th.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); sort(); }
      });
    });
  });

  document.querySelectorAll("input.video-filter").forEach(function (input) {
    var table = document.getElementById(input.getAttribute("data-table"));
    input.addEventListener("input", function () {
      var words = input.value.toLowerCase().split(/\s+/).filter(Boolean);
      Array.prototype.forEach.call(table.tBodies[0].rows, function (row) {
        var text = row.textContent.toLowerCase();
        row.hidden = !words.every(function (w) { return text.indexOf(w) >= 0; });
      });
    });
  });
})();
