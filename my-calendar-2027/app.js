/* 跑马日历 2027 app */
(function () {
  'use strict';
  var MONTHS = ['一月','二月','三月','四月','五月','六月','七月','八月','九月','十月','十一月','十二月'];
  var WD = ['星期日','星期一','星期二','星期三','星期四','星期五','星期六'];
  var STORE_STATE = 'mycal2027.state';
  var STORE_MONTH = 'mycal2027.month';
  var DATA = null;
  var state = 'penang';
  var month = 0; // 0-based
  var midnightTimer = null;

  // ---- Malaysia time (UTC+8, no DST) ----
  var params = new URLSearchParams(location.search);
  var simBase = null, simStart = 0;
  if (params.get('now')) { var t = Date.parse(params.get('now')); if (!isNaN(t)) { simBase = t; simStart = Date.now(); } }
  function nowMs() { return simBase == null ? Date.now() : simBase + (Date.now() - simStart); }
  function klToday() {
    return new Date(nowMs() + 8 * 3600 * 1000).toISOString().slice(0, 10);
  }
  function msToNextMidnightKL() {
    var kl = nowMs() + 8 * 3600 * 1000;
    var dayMs = 86400 * 1000;
    return dayMs - (kl % dayMs);
  }
  function isPast(iso) { return iso < klToday(); }

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function isoOf(m, d) { return '2027-' + pad(m + 1) + '-' + pad(d); }
  function daysIn(m) { return new Date(Date.UTC(2027, m + 1, 0)).getUTCDate(); }
  function dow(iso) { return new Date(iso + 'T00:00:00Z').getUTCDay(); }
  function fmtZh(iso) { var p = iso.split('-'); return (+p[1]) + '月' + (+p[2]) + '日'; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function stateObj(id) { return DATA.states.filter(function (s) { return s.id === id; })[0]; }
  function groupOf(id) { return DATA.schoolGroups.A.states.indexOf(id) >= 0 ? 'A' : 'B'; }

  function holidaysOn(iso) { return DATA.publicHolidays.filter(function (h) { return h.date === iso; }); }
  function observancesOn(iso) { return DATA.observances.filter(function (o) { return o.date === iso; }); }
  function schoolOn(iso, grp) { return DATA.schoolHolidays.filter(function (s) { return s.group === grp && s.start <= iso && iso <= s.end; }); }
  function appliesToState(h) { return h.states.indexOf(state) >= 0; }
  function isStateOnly(h) { return !h.nationwide; }
  var OBS_ICONS = {
    'Beginning of Spring': '🌱',
    "Valentine's Day": '💘',
    'Chap Goh Mei': '🏮',
    "Women's Day": '🌷',
    'Guanyin Birthday': '🪷',
    'April Fool': '🃏',
    'Qing Ming Festival': '🌿',
    'Awal Zulhijjah': '🌙',
    "Mother's Day": '💐',
    "Teachers' Day": '🍎',
    'Dragon Boat Festival': '🐲',
    "Father's Day": '👔',
    "Parent's Day": '👨‍👩‍👧',
    "Chinese Valentine's Day": '💕',
    'Hungry Ghost Festival': '🪔',
    'Mid-Autumn Festival': '🌕',
    'Double-Ninth Festival': '🌼',
    'Halloween': '🎃',
    'Winter Solstice': '❄️'
  };
  function obsIcon(o) { return OBS_ICONS[o.nameEn] || '✨'; }

  // ---- Month view ----
  function renderMonth() {
    document.getElementById('monthTitle').textContent = MONTHS[month] + ' 2027';
    var la = DATA.lunar[isoOf(month, 1)], lz = DATA.lunar[isoOf(month, daysIn(month))];
    document.getElementById('monthLunar').textContent = la.year + '(' + la.zodiac + ')年 ' + la.month +
      (la.year !== lz.year ? ' — ' + lz.year + '(' + lz.zodiac + ')年 ' + lz.month : (la.month !== lz.month ? ' — ' + lz.month : ''));
    var g = groupOf(state);
    document.getElementById('groupLabel').textContent = '学校假期：' + DATA.schoolGroups[g].labelZh + ' · ' + stateObj(state).zh;
    document.getElementById('prev').disabled = month === 0;
    document.getElementById('next').disabled = month === 11;
    var first = dow(isoOf(month, 1));
    var n = daysIn(month);
    var today = klToday();
    var html = '<tr>';
    var col = 0;
    for (var i = 0; i < first; i++) { html += '<td><div class="day empty"></div></td>'; col++; }
    for (var d = 1; d <= n; d++) {
      var iso = isoOf(month, d);
      var wd = dow(iso);
      var hs = holidaysOn(iso).filter(appliesToState);
      var os = observancesOn(iso);
      var sch = schoolOn(iso, g);
      var cls = ['day'];
      if (wd === 0) cls.push('sun');
      if (wd === 6) cls.push('sat');
      if (hs.length) cls.push('hol');
      if (sch.length) cls.push('school');
      if (hs.some(isStateOnly)) cls.push('state-hol');
      if (iso === today) cls.push('today');
      if (isPast(iso)) cls.push('past');
      var lu = DATA.lunar[iso];
      var lunarShort = lu.day === '初一' ? lu.month : lu.month + lu.day;
      var label = (+iso.slice(5, 7)) + '月' + d + '日 ' + WD[wd] + '，农历' + lu.month + lu.day;
      if (lu.solarTerm) label += '，' + lu.solarTerm;
      if (hs.length) label += '，' + hs.map(function (h) { return h.nameEn; }).join(', ');
      if (os.length) label += '，' + os.map(function (o) { return o.nameEn; }).join(', ');
      if (isPast(iso)) label += '，已过去';
      html += '<td><button type="button" class="' + cls.join(' ') + '" data-date="' + iso + '" aria-label="' + esc(label) + '">';
      html += '<span class="n">' + d + '</span>';
      html += '<span class="lunar' + (lu.day === '初一' ? ' first' : '') + (lunarShort.length > 5 ? ' long' : '') + '">' + esc(lunarShort) + '</span>';
      hs.forEach(function (h) { html += '<span class="tag h">' + esc(h.nameEn) + '</span>'; });
      os.forEach(function (o) { html += '<span class="tag o" role="img" aria-label="' + esc(o.nameEn) + '" title="' + esc(o.nameEn) + '">' + obsIcon(o) + '</span>'; });
      if (lu.solarTerm && !os.some(function (o) { return o.nameZh === lu.solarTerm + '节'; }))
        html += '<span class="tag term">' + esc(lu.solarTerm) + '</span>';
      html += '</button></td>';
      col++;
      if (col === 7 && d !== n) { html += '</tr><tr>'; col = 0; }
    }
    while (col > 0 && col < 7) { html += '<td><div class="day empty"></div></td>'; col++; }
    html += '</tr>';
    document.getElementById('grid').innerHTML = html;
  }

  // ---- List view ----
  function renderList() {
    var st = stateObj(state).zh;
    var g = groupOf(state);
    var out = '';
    out += '<section><h3>公共假期 2027</h3>';
    DATA.publicHolidays.forEach(function (h) {
      var mine = appliesToState(h);
      var cls = ['item', 'public', mine ? (isStateOnly(h) ? 'state-hol' : 'national-hol') : 'other-state'];
      if (isPast(h.date)) cls.push('past');
      out += '<button type="button" class="' + cls.join(' ') + '" data-date="' + h.date + '">' +
        '<span class="dt"><b>' + fmtZh(h.date) + '</b><small>' + h.dayZh + '</small></span>' +
        '<span><span class="nm">' + esc(h.nameEn) + (mine ? '<span class="badge">' + esc(st) + '</span>' : '') + '</span>' +
        '<br><span class="sc">' + esc(h.scopeZh) + '</span></span></button>';
    });
    out += '</section>';
    ['A', 'B'].forEach(function (grp) {
      out += '<section><h3>学校假期 · ' + esc(DATA.schoolGroups[grp].labelZh) + (grp === g ? '<span class="badge">' + esc(st) + '</span>' : '') + '</h3>';
      out += '<p class="sc" style="margin:0 0 6px;font-size:.78rem;color:var(--muted)">' + esc(DATA.schoolGroups[grp].statesZh) + '</p>';
      DATA.schoolHolidays.filter(function (s) { return s.group === grp; }).forEach(function (s) {
        var cls = ['item', 'school'];
        if (isPast(s.end)) cls.push('past');
        out += '<button type="button" class="' + cls.join(' ') + '" data-date="' + s.start + '">' +
          '<span class="dt"><b>' + fmtZh(s.start) + '</b><small>至 ' + fmtZh(s.end) + '</small></span>' +
          '<span><span class="nm">' + esc(s.nameZh) + '</span><br><span class="sc">' + esc(s.startTextZh) + ' — ' + esc(s.endTextZh) + '</span></span></button>';
      });
      out += '</section>';
    });
    out += '<section><h3>节日与特别日子 2027</h3>';
    DATA.observances.forEach(function (o) {
      var cls = ['item', 'obs'];
      if (isPast(o.date)) cls.push('past');
      out += '<button type="button" class="' + cls.join(' ') + '" data-date="' + o.date + '">' +
        '<span class="dt"><b>' + fmtZh(o.date) + '</b><small>' + o.dayZh + '</small></span>' +
        '<span><span class="nm">' + obsIcon(o) + ' ' + esc(o.nameEn) + '</span></span></button>';
    });
    out += '</section>';
    document.getElementById('listView').innerHTML = out;
  }

  function renderAll() {
    renderMonth();
    renderList();
    var t = klToday();
    document.getElementById('todayLabel').textContent = '今天 ' + t + (simBase != null ? '（模拟）' : '');
  }

  // ---- Detail popup ----
  function openDetail(iso) {
    var st = stateObj(state).zh;
    var g = groupOf(state);
    document.getElementById('dlgTitle').textContent = '2027年' + fmtZh(iso) + ' ' + WD[dow(iso)] + (isPast(iso) ? '（已过去）' : (iso === klToday() ? '（今天）' : ''));
    var b = '';
    var lu = DATA.lunar[iso];
    var lunarHtml = '<div class="lunar-detail">农历 ' + esc(lu.year + '(' + lu.zodiac + ')年 ') + esc(lu.month + lu.day) +
      (lu.solarTerm ? ' · 节气：' + esc(lu.solarTerm) : '') + '</div>';
    var hs = holidaysOn(iso);
    hs.filter(appliesToState).forEach(function (h) {
      b += '<div class="ev h"><div class="t">' + esc(h.nameEn) + '</div>' +
        '<div class="secondary">' + esc(h.nameZh) + '</div>' +
        '<div class="m">Public holiday · ' + esc(h.nameMs) + '</div>' +
        '<div class="m">适用地区：' + esc(h.scopeZh) + '</div>' +
        '<div class="mine">✓ ' + esc(st) + '放假</div></div>';
    });
    var others = '';
    hs.filter(function (h) { return !appliesToState(h); }).forEach(function (h) {
      var where = h.states.map(function (id) { return stateObj(id).en; }).join(', ');
      others += '<div class="ev other"><div class="t">Other states: ' + esc(h.nameEn) + '</div>' +
        '<div class="secondary">' + esc(h.nameZh) + '</div>' +
        '<div class="m">' + esc(h.nationwide && h.exceptStates.length ?
          'All states except ' + h.exceptStates.map(function (id) { return stateObj(id).en; }).join(', ') : where) + '</div>' +
        '<div class="m">No public holiday in ' + esc(stateObj(state).en) + '</div></div>';
    });
    b += others;
    ['A', 'B'].forEach(function (grp) {
      schoolOn(iso, grp).forEach(function (s) {
        b += '<div class="ev s"><div class="t">学校假期 · ' + esc(s.nameZh) + '</div>' +
          '<div class="m">' + esc(s.groupLabelZh) + '：' + esc(s.startTextZh) + ' — ' + esc(s.endTextZh) + '</div>' +
          (grp === g ? '<div class="mine">' + esc(st) + '学校属' + esc(s.groupLabelZh) + '</div>' : '') + '</div>';
      });
    });
    observancesOn(iso).forEach(function (o) {
      b += '<div class="ev o"><div class="t"><span class="obs-icon" aria-hidden="true">' + obsIcon(o) + '</span> ' + esc(o.nameEn) + '</div><div class="secondary">' + esc(o.nameZh) + '</div></div>';
    });
    if (!b) b = '<p class="none">这一天没有列出的假期或节日。</p>';
    document.getElementById('dlgBody').innerHTML = lunarHtml + b;
    var dlg = document.getElementById('detail');
    if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
  }

  // ---- Midnight rollover ----
  function scheduleMidnight() {
    if (midnightTimer) clearTimeout(midnightTimer);
    midnightTimer = setTimeout(function () { renderAll(); scheduleMidnight(); }, msToNextMidnightKL() + 250);
  }
  function recheck() { renderAll(); scheduleMidnight(); }

  function showTab(list) {
    document.getElementById('monthView').hidden = list;
    document.getElementById('listView').hidden = !list;
    document.getElementById('tabMonth').setAttribute('aria-selected', String(!list));
    document.getElementById('tabList').setAttribute('aria-selected', String(list));
  }

  function init(data) {
    DATA = data;
    try {
      var s = localStorage.getItem(STORE_STATE);
      if (s && stateObj(s)) state = s;
      var m = parseInt(localStorage.getItem(STORE_MONTH), 10);
      if (m >= 0 && m <= 11) month = m;
    } catch (e) {}
    var sel = document.getElementById('state');
    sel.innerHTML = DATA.states.map(function (s) { return '<option value="' + s.id + '">' + esc(s.zh) + ' ' + esc(s.en) + '</option>'; }).join('');
    sel.value = state;
    sel.addEventListener('change', function () {
      state = sel.value;
      try { localStorage.setItem(STORE_STATE, state); } catch (e) {}
      renderAll();
    });
    function go(delta) {
      month = Math.min(11, Math.max(0, month + delta));
      try { localStorage.setItem(STORE_MONTH, String(month)); } catch (e) {}
      renderMonth();
    }
    document.getElementById('prev').addEventListener('click', function () { go(-1); });
    document.getElementById('next').addEventListener('click', function () { go(1); });
    document.getElementById('tabMonth').addEventListener('click', function () { showTab(false); });
    document.getElementById('tabList').addEventListener('click', function () { showTab(true); });
    document.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('[data-date]');
      if (b) openDetail(b.getAttribute('data-date'));
    });
    document.getElementById('dlgClose').addEventListener('click', function () { document.getElementById('detail').close(); });
    document.getElementById('detail').addEventListener('click', function (e) { if (e.target === this) this.close(); });

    // swipe between months
    var x0 = null, y0 = null;
    var mv = document.getElementById('monthView');
    mv.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
    mv.addEventListener('touchend', function (e) {
      if (x0 == null) return;
      var dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
      if (Math.abs(dx) > 60 && Math.abs(dy) < 50) go(dx < 0 ? 1 : -1);
      x0 = null;
    }, { passive: true });

    // open on the current month if today is in 2027 and no saved month
    var t = klToday();
    var saved = null; try { saved = localStorage.getItem(STORE_MONTH); } catch (e) {}
    if (saved == null && t.slice(0, 4) === '2027') month = (+t.slice(5, 7)) - 1;
    if (params.get('month')) { var pm = parseInt(params.get('month'), 10); if (pm >= 1 && pm <= 12) month = pm - 1; }

    renderAll();
    scheduleMidnight();
    document.addEventListener('visibilitychange', function () { if (!document.hidden) recheck(); });
    window.addEventListener('focus', recheck);
    window.addEventListener('pageshow', recheck);

    if ('serviceWorker' in navigator) {
      var reg = function () { navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(function () {}); };
      if (document.readyState === 'complete') reg(); else window.addEventListener('load', reg);
    }
  }

  fetch('./data.json').then(function (r) { return r.json(); }).then(init).catch(function () {
    document.getElementById('grid').innerHTML = '<tr><td>无法载入日历资料。</td></tr>';
  });
})();
