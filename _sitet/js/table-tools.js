/* Sortable, filterable table headings for the Screener (12/22).
   Each column has a key, a label, a plain one-line summary (shown on hover, keyboard focus or tap) and a value function.
   Clicking a heading sorts high to low, then low to high, then back to the page's own order. A filter keeps rows whose
   value is at least / at most a number, in the units the column shows. Rows with no value (—) always sort last and are
   left out by a filter on that column, and the page says how many were left out.
   TableTools.apply(rows, cols, st) -> { rows, hidden }   (pure; tested in _test_table_tools.js)
   TableTools.head(cols, st, id) -> <tr> of headings      TableTools.bar(cols, st, id, hidden) -> sort and filter controls
   TableTools.wire(host, id, st, onChange)                 st = { sort: { key, dir } | null, filters: [{ key, min, max }] } */
(function () {
  function esc(x) { return String(x == null ? '' : x).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function num(v) { return v == null || v === '' || !isFinite(v) ? null : Number(v); }
  function colOf(cols, key) { return cols.filter(function (c) { return c.key === key; })[0] || null; }

  function apply(rows, cols, st) {
    st = st || {};
    var hidden = 0;
    var out = rows.filter(function (r) {
      var ok = (st.filters || []).every(function (f) {
        var c = colOf(cols, f.key); if (!c) return true;
        var v = num(c.val(r));
        if (v == null) return false;
        if (f.min != null && v < f.min) return false;
        if (f.max != null && v > f.max) return false;
        return true;
      });
      if (!ok) hidden++;
      return ok;
    });
    var s = st.sort, c = s && colOf(cols, s.key);
    if (c) {
      var dir = s.dir === 'asc' ? 1 : -1;
      out = out.map(function (r, i) { return { r: r, i: i }; }).sort(function (a, b) {
        var x = c.text ? c.val(a.r) : num(c.val(a.r)), y = c.text ? c.val(b.r) : num(c.val(b.r));
        if (x == null && y == null) return a.i - b.i;
        if (x == null) return 1;    // blanks last, either direction
        if (y == null) return -1;
        if (x === y) return a.i - b.i;
        return (x < y ? -1 : 1) * dir;
      }).map(function (o) { return o.r; });
    }
    return { rows: out, hidden: hidden };
  }

  // Next sort after a click on a heading: high to low, low to high, off. Text columns start A to Z.
  function cycle(st, key, cols) {
    var c = colOf(cols, key), first = c && c.text ? 'asc' : 'desc', second = first === 'asc' ? 'desc' : 'asc';
    if (!st.sort || st.sort.key !== key) st.sort = { key: key, dir: first };
    else if (st.sort.dir === first) st.sort = { key: key, dir: second };
    else st.sort = null;
    return st;
  }

  function dirWords(c, dir) { return c.text ? (dir === 'asc' ? 'A to Z' : 'Z to A') : (dir === 'asc' ? 'low to high' : 'high to low'); }

  function head(cols, st, id) {
    return '<tr>' + cols.map(function (c, i) {
      var on = st.sort && st.sort.key === c.key, arrow = on ? (st.sort.dir === 'asc' ? ' ▲' : ' ▼') : '';
      var tipId = id + '-tip-' + i;
      return '<th class="tt-th' + (on ? ' tt-on' : '') + (i >= cols.length - 3 ? ' tt-right' : '') + '"' + (on ? ' aria-sort="' + (st.sort.dir === 'asc' ? 'ascending' : 'descending') + '"' : '') + '>'
        + '<button type="button" class="tt-h" data-tt="' + esc(c.key) + '" aria-describedby="' + tipId + '">' + esc(c.label) + '<span class="tt-arrow">' + arrow + '</span></button>'
        + '<span class="tt-tip" role="tooltip" id="' + tipId + '">' + esc(c.tip) + (c.unit ? ' Filter in ' + esc(c.unit) + '.' : '') + ' Tap to sort.</span></th>';
    }).join('') + '</tr>';
  }

  function fmtF(c, f) {
    var u = c.unitShort || '';
    if (f.min != null && f.max != null) return c.label + ' ' + f.min + u + ' to ' + f.max + u;
    return c.label + (f.min != null ? ' at least ' + f.min + u : ' at most ' + f.max + u);
  }
  function bar(cols, st, id, hidden, total) {
    var fc = cols.filter(function (c) { return !c.text && !c.noFilter; });
    var chips = [];
    if (st.sort) { var c = colOf(cols, st.sort.key); if (c) chips.push('<span class="tt-chip">Sorted by ' + esc(c.label) + ', ' + dirWords(c, st.sort.dir) + ' <button type="button" class="tt-x" data-tt-clear="sort" aria-label="Clear the sort">×</button></span>'); }
    (st.filters || []).forEach(function (f, i) { var c = colOf(cols, f.key); if (c) chips.push('<span class="tt-chip">' + esc(fmtF(c, f)) + ' <button type="button" class="tt-x" data-tt-clear="f' + i + '" aria-label="Remove this filter">×</button></span>'); });
    return '<div class="tt-bar" id="' + id + '-bar">'
      + '<details class="tt-filter"' + ((st.filters || []).length ? '' : '') + '><summary>Filter</summary><div class="tt-form">'
      + '<label>Column <select data-tt-fcol>' + fc.map(function (c) { return '<option value="' + esc(c.key) + '">' + esc(c.label) + (c.unit ? ' (' + esc(c.unit) + ')' : '') + '</option>'; }).join('') + '</select></label>'
      + '<label>At least <input data-tt-min type="number" step="any" inputmode="decimal" placeholder="any"></label>'
      + '<label>At most <input data-tt-max type="number" step="any" inputmode="decimal" placeholder="any"></label>'
      + '<button type="button" class="pv-exp" data-tt-add>Add filter</button></div></details>'
      + (chips.length ? chips.join('') + ' <button type="button" class="tt-clearall" data-tt-clear="all">Clear all</button>' : '<span class="tt-hint">Tap a heading to sort.</span>')
      + (hidden ? '<span class="tt-hidden">' + hidden + ' of ' + total + ' hidden by the filter' + (hidden ? ' (rows with no value are left out)' : '') + '</span>' : '')
      + '</div>';
  }

  function wire(host, id, st, cols, onChange) {
    host.querySelectorAll('[data-tt]').forEach(function (b) { b.onclick = function () { cycle(st, b.getAttribute('data-tt'), cols); onChange(st); }; });
    var barEl = host.querySelector('#' + id + '-bar'); if (!barEl) return;
    barEl.querySelectorAll('[data-tt-clear]').forEach(function (b) {
      b.onclick = function () {
        var k = b.getAttribute('data-tt-clear');
        if (k === 'all') { st.sort = null; st.filters = []; }
        else if (k === 'sort') st.sort = null;
        else st.filters.splice(+k.slice(1), 1);
        onChange(st);
      };
    });
    var add = barEl.querySelector('[data-tt-add]');
    if (add) add.onclick = function () {
      var key = barEl.querySelector('[data-tt-fcol]').value, mn = num(barEl.querySelector('[data-tt-min]').value), mx = num(barEl.querySelector('[data-tt-max]').value);
      if (mn == null && mx == null) return;
      if (mn != null && mx != null && mn > mx) { var t = mn; mn = mx; mx = t; }
      st.filters = (st.filters || []).filter(function (f) { return f.key !== key; }).concat([{ key: key, min: mn, max: mx }]);
      onChange(st);
    };
  }

  function load(name) { try { var v = JSON.parse(localStorage.getItem(name) || 'null'); if (v && typeof v === 'object') return { sort: v.sort || null, filters: Array.isArray(v.filters) ? v.filters : [] }; } catch (e) {} return { sort: null, filters: [] }; }
  function save(name, st) { try { localStorage.setItem(name, JSON.stringify(st)); } catch (e) {} }

  var api = { apply: apply, cycle: cycle, head: head, bar: bar, wire: wire, load: load, save: save };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.TableTools = api;
})();
