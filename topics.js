// Topics page — per-chapter circle (ALEKS-style): slice = set (topic group),
// dark = mastered topics, light = learning, pale = ready.
// Interaction: moving around the circle lights the slice under the pointer and
// the center shows that slice's % in its color; only the active slice's topics
// are shown (in the panel under the circle). Tap/click locks a slice open.
// Topic status comes from the latest finished attempt per exam file (examHistory).
(function () {
  var PALETTE = ['#2563eb', '#0891b2', '#059669', '#65a30d', '#d97706', '#dc2626', '#7c3aed', '#db2777', '#0d9488', '#475569', '#9333ea'];
  var STATUS = {
    'Mastered': '#15803d',
    'Learning': '#f59e0b',
    'Ready to Learn': '#2563eb'
  };
  var hist = {};
  try { hist = JSON.parse(localStorage.getItem('examHistory') || '{}'); } catch (e) { hist = {}; }

  // "Done with this slice" (Damoni, Nov 28, 2026): a manual completion mark
  // per slice — a topic in a set — stored in the sliceDone key and synced
  // like everything else. Record key: file + '|' + topic; shape
  // { done: bool, ts: ms }. While done, that topic shows Mastered. The mark
  // STANDS over attempts — a later unfinished attempt does not un-complete
  // it; tapping the button again (done:false with a newer ts) is the undo,
  // and the topic falls back to its attempt-based status. The button lives
  // on every exam question (it completes the current question's slice) and
  // on the set's panel here (it writes one record per topic in the set).
  var sliceDone = {};
  try { sliceDone = JSON.parse(localStorage.getItem('sliceDone') || '{}'); } catch (e) { sliceDone = {}; }
  function sliceIsDone(f, topic) { var r = sliceDone[f + '|' + topic]; return !!(r && r.done); }
  function setSliceDone(f, topic, done) {
    sliceDone[f + '|' + topic] = { done: !!done, ts: Date.now() };
    try { localStorage.setItem('sliceDone', JSON.stringify(sliceDone)); } catch (e) {}
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function tint(hex, f) { // mix hex color with white; f = fraction of white
    var n = parseInt(hex.slice(1), 16);
    var r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    r = Math.round(r + (255 - r) * f); g = Math.round(g + (255 - g) * f); b = Math.round(b + (255 - b) * f);
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }
  function shortTitle(e) {
    var t = e.title || e.file;
    var pre = (e.category || '') + ' \u2014 ';
    if (t.indexOf(pre) === 0) t = t.slice(pre.length);
    var pre2 = 'Chapter ' + e.chapter + ', ';
    if (t.indexOf(pre2) === 0) t = t.slice(pre2.length);
    return t;
  }
  function wedge(cx, cy, r, a0, a1) {
    if (a1 - a0 >= Math.PI * 2) a1 = a0 + Math.PI * 2 - 0.0001;
    var x0 = cx + r * Math.cos(a0), y0 = cy + r * Math.sin(a0);
    var x1 = cx + r * Math.cos(a1), y1 = cy + r * Math.sin(a1);
    var large = (a1 - a0) > Math.PI ? 1 : 0;
    return 'M' + cx + ' ' + cy + ' L' + x0.toFixed(1) + ' ' + y0.toFixed(1) + ' A' + r + ' ' + r + ' 0 ' + large + ' 1 ' + x1.toFixed(1) + ' ' + y1.toFixed(1) + ' Z';
  }

  var params = new URLSearchParams(location.search);
  var chParam = params.get('ch');

  fetch('index.json', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (idx) {
    var allNremt = (idx.exams || []).filter(function (e) { return e.category === 'Rates'; });
    var entries = allNremt; // scroll book form: no pie filter (Dec 4, 2026 fix — the pie flag is gone from the entry, and the book branch renders the chapter)
    var chapters = [];
    entries.forEach(function (e) { if (chapters.indexOf(e.chapter) === -1) chapters.push(e.chapter); });
    chapters.sort(function (a, b) { return a - b; });
    if (!chParam) return renderCards(entries, chapters);
    var macro = allNremt.filter(function (e) { return /macro/.test(e.file) && String(e.chapter) === String(chParam); })[0] || null;
    // Chapter 1 (Damoni, Nov 29, 2026): the ORIGINAL Ch 1 pie (the 6
    // sets) is removed. In its place sits a SECOND pie populated by
    // the diagnostic (see renderDiagPie). His Ch 1 attempt history and
    // the set files stay in storage untouched. Other chapters render
    // as before; Macro and Case Study pies too.
    if (String(chParam) === '1' && params.get('form') === 'exam') { renderNewCh1Pie(entries.filter(function (e) { return String(e.chapter) === '1'; })); return; }
    if (String(chParam) === '1') { renderDiagPie(); return; }
    renderChapter(entries.filter(function (e) { return String(e.chapter) === String(chParam); }), chParam, macro);
  }).catch(function () {
    document.getElementById('tp-chapters').textContent = 'Could not load the exam list.';
  });

  function renderCards(entries, chapters) {
    var box = document.getElementById('tp-chapters');
    chapters.forEach(function (ch) {
      var es = entries.filter(function (e) { return e.chapter === ch; });
      var topics = 0, questions = 0;
      es.forEach(function (e) {
        var m = /Topics (\d+)\u2013(\d+)/.exec(e.title || '');
        if (m) topics += (+m[2] - +m[1] + 1);
        var q = /(\d+) questions/.exec(e.note || '');
        if (q) questions += +q[1];
      });
      var a = document.createElement('a');
      a.className = 'nav-card tp-card';
      a.href = 'topics.html?ch=' + ch;
      a.innerHTML = 'Chapter ' + ch + '<small>' + topics + ' topics \u00B7 ' + questions + ' questions</small>';
      box.appendChild(a);
    });
  }

  function statusFor(file, questions) {
    // Evidence per topic, newest wins, from two sources:
    //  - the latest full-set attempt: hist[file]
    //  - the latest topic run:        hist[file + '#topic:' + name]
    var byTopicQ = {};
    questions.forEach(function (q) {
      if (!q.topic) return;
      (byTopicQ[q.topic] || (byTopicQ[q.topic] = [])).push(q);
    });
    var out = {};
    function consider(topic, attempt, runQuestions) {
      if (!attempt) return;
      var missed = {};
      (attempt.missed || []).forEach(function (m) { missed[m.question] = true; });
      var flagged = {};
      (attempt.flagged || []).forEach(function (m) { flagged[m.question] = true; });
      var n = 0, correct = 0, fl = 0;
      runQuestions.forEach(function (q) {
        n++;
        if (!missed[q.question]) correct++;
        if (flagged[q.question]) fl++;
      });
      if (!n) return;
      var ts = Date.parse(attempt.ts || '') || 0;
      if (!out[topic] || ts >= out[topic].ts) {
        out[topic] = { n: n, correct: correct, flagged: fl, ts: ts };
      }
    }
    var setAttempts = hist[file] || [];
    var latestSet = setAttempts.length ? setAttempts[0] : null;
    Object.keys(byTopicQ).forEach(function (topic) {
      consider(topic, latestSet, byTopicQ[topic]);
      var key = file + '#topic:' + topic;
      var tAttempts = hist[key] || [];
      var latestTopic = tAttempts.length ? tAttempts[0] : null;
      consider(topic, latestTopic, byTopicQ[topic]);
    });
    return out;
  }

  // Chapter 1's pie (Damoni, Nov 29, 2026, as corrected the same day):
  // a SECOND pie in the original pie's place, populated by the
  // diagnostic — NOT a pie on the diagnostic page (that page stays
  // list-only). One slice per diagnostic topic (33), sized by question
  // count. Solid color = marked Done in the diagnostic (diagDone);
  // faded color = he has left a comment sheet on the topic
  // (diagCommented, written by diag-sheet.js on each successful send);
  // pale = neither. Comments the diagCommented key cannot prove are
  // seeded: medical control (x2), automated external defibrillator,
  // HIPAA — all Set 1, sent before the key existed — plus intravenous
  // therapy (Nov 29, 2026, report dg1795989012229; seeded because
  // whether his phone ran the recording build for that send is
  // unconfirmed). The outbox holds them permanently, so the seed is a
  // fact. Nothing here reads attempt history; the diagnostic stays
  // unscored.
  var DG_BASE_COMMENTED = { 'medical control': 1, 'automated external defibrillator': 1, 'HIPAA': 1, 'intravenous therapy': 1 };
  function renderDiagPie() {
    document.getElementById('tp-title').textContent = 'Chapter 1 \u2014 Diagnostic pie';
    document.getElementById('tp-note').textContent = 'This pie fills in from the diagnostic: a slice turns faded color once you leave a comment sheet on that topic in the diagnostic, and solid when you mark it Done there. The original Chapter 1 pie is retired; your attempt history is kept in storage, untouched.';
    document.getElementById('tp-main').hidden = false;
    var hint = document.querySelector('.tp-center-hint');
    if (hint) hint.textContent = 'Each slice is one diagnostic topic. Solid color = Done \u00B7 faded color = commented \u00B7 pale = not yet. Tap a slice to see its standing.';
    var dg = document.createElement('p');
    dg.innerHTML = '<a class="tp-practice" href="diagnostic.html">Chapter 1 \u2014 Diagnostic \u2014 every question, with comment sheets</a>';
    document.getElementById('tp-main').insertBefore(dg, document.getElementById('tp-main').children[1]);

    var doneMap = {};
    try { doneMap = JSON.parse(localStorage.getItem('diagDone') || '{}') || {}; } catch (e) { doneMap = {}; }
    var commentedMap = {};
    try { commentedMap = JSON.parse(localStorage.getItem('diagCommented') || '{}') || {}; } catch (e) { commentedMap = {}; }
    function isDone(t) { var r = doneMap[t]; return !!(r && r.done); }
    function hasCommented(t) { return !!DG_BASE_COMMENTED[t] || !!commentedMap[t]; }

    fetch('nremt-ch1-diagnostic.json', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (d) {
      var topics = [];
      var byTopic = {};
      (d.questions || []).forEach(function (q) {
        if (!byTopic[q.topic]) {
          byTopic[q.topic] = { topic: q.topic, fromTest: q.fromTest || '', n: q.topic_n || 0, questions: [] };
          topics.push(byTopic[q.topic]);
        }
        byTopic[q.topic].questions.push(q);
      });
      topics.sort(function (a, b) { return a.n - b.n; });
      var totalQ = topics.reduce(function (n, t) { return n + t.questions.length; }, 0);
      var covered = topics.filter(function (t) { return isDone(t.topic) || hasCommented(t.topic); }).length;

      var svg = document.getElementById('tp-pie');
      var detail = document.getElementById('tp-detail');
      var CX = 210, CY = 210, R = 198;
      var locked = -1;
      function drawPie() {
        var parts = [];
        var ang = -Math.PI / 2;
        topics.forEach(function (t, i) {
          var sweep = (Math.PI * 2) * (t.questions.length / totalQ);
          var a0 = ang, a1 = ang + sweep; ang = a1;
          var fill, op;
          if (isDone(t.topic)) { fill = PALETTE[i % PALETTE.length]; op = '1'; }
          else if (hasCommented(t.topic)) { fill = PALETTE[i % PALETTE.length]; op = '0.45'; }
          else { fill = '#e2e8f0'; op = '1'; }
          var dim = (locked >= 0 && i !== locked) ? ';opacity:0.55' : '';
          parts.push('<path d="' + wedge(CX, CY, R, a0, a1) + '" fill="' + fill + '" fill-opacity="' + op + '" stroke="#fff" stroke-width="2" data-i="' + i + '" style="cursor:pointer' + dim + '"><title>' + esc(t.topic) + '</title></path>');
        });
        parts.push('<circle cx="' + CX + '" cy="' + CY + '" r="80" fill="#fff" stroke="#cbd5e1" stroke-width="2" id="tp-center-bg"></circle>');
        parts.push('<text id="tp-center-num" x="' + CX + '" y="' + (CY - 2) + '" text-anchor="middle" font-size="30" font-weight="700" fill="#0f172a">' + covered + ' / 33</text>');
        parts.push('<text id="tp-center-lab" x="' + CX + '" y="' + (CY + 24) + '" text-anchor="middle" font-size="13" fill="#475569">topics covered</text>');
        svg.innerHTML = parts.join('');
        svg.querySelectorAll('path[data-i]').forEach(function (p) {
          p.addEventListener('click', function () {
            locked = +p.getAttribute('data-i');
            drawPie();
            drawDetail();
          });
        });
        var bg = document.getElementById('tp-center-bg');
        if (bg) bg.addEventListener('click', function () { locked = -1; drawPie(); drawDetail(); });
      }
      function drawDetail() {
        if (locked < 0) {
          var dc = topics.filter(function (t) { return isDone(t.topic); }).length;
          var cc = topics.filter(function (t) { return !isDone(t.topic) && hasCommented(t.topic); }).length;
          detail.innerHTML = '<p class="tp-detail-head">Chapter 1 \u2014 diagnostic standing</p>' +
            '<p class="tp-detail-counts">' + covered + ' of 33 topics covered \u00B7 ' + cc + ' commented \u00B7 ' + dc + ' marked Done</p>' +
            '<p class="tp-detail-hint">Tap a slice to see that topic\u2019s standing. Work the slices in the diagnostic \u2014 this pie updates from there.</p>';
          return;
        }
        var t = topics[locked];
        var state = isDone(t.topic) ? 'Marked Done in the diagnostic.' :
          (hasCommented(t.topic) ? 'You have commented on this slice in the diagnostic.' : 'Not covered yet \u2014 no comment on it, and not marked Done.');
        detail.innerHTML =
          '<p class="tp-detail-head"><span class="tp-chip-color" style="background:' + PALETTE[locked % PALETTE.length] + '"></span> ' + esc(t.topic) + '</p>' +
          '<p class="tp-detail-counts">Topic ' + (locked + 1) + ' of 33 \u00B7 ' + t.questions.length + ' questions \u00B7 from Chapter 1, ' + esc(t.fromTest) + '</p>' +
          '<p>' + esc(state) + '</p>' +
          '<p><a class="tp-practice" href="exam.html?exam=nremt-ch1-diagnostic.json&topic=' + encodeURIComponent(t.topic) + '">Open this slice in the diagnostic</a></p>';
      }
      drawPie();
      drawDetail();
    }).catch(function () {
      document.getElementById('tp-detail').textContent = 'Could not load the diagnostic questions.';
    });
  }

  // New Chapter 1 (Damoni, Dec 1, 2026): a REAL exam pie — one slice per
  // topic (33), sized by question count, holding the rebuilt Sets 1-6.
  // Status is the ordinary exam status (latest attempt per topic, plus
  // "Done with this slice" marks); the center shows the mastered share.
  // A slice's panel starts that topic's exam from its set file. No
  // diagnostic label and no comment coverage here — the diagnostic lives
  // only under the original Chapter 1 entry (renderDiagPie, untouched).
  function renderNewCh1Pie(chEntries) {
    document.getElementById('tp-title').textContent = 'New Chapter 1 \u2014 Topics';
    document.getElementById('tp-note').textContent = 'Status from your latest attempt on each topic \u2014 a topic run or a full set run, whichever is newer. Mastered = 80%+ correct. The % is your mastered share.';
    document.getElementById('tp-main').hidden = false;
    var hint = document.querySelector('.tp-center-hint');
    if (hint) hint.textContent = 'Each slice is one topic of the rebuilt Chapter 1 sets. Tap a slice to see its standing and start its exam.';
    var setEntries = chEntries.filter(function (e) { return /nremt-ch1-set\d+\.json/.test(e.file); });
    Promise.all(setEntries.map(function (e) {
      return fetch(e.file, { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (d) {
        return { entry: e, questions: d.questions || [] };
      }).catch(function () { return { entry: e, questions: [] }; });
    })).then(function (groups) {
      var topics = [];
      groups.forEach(function (g) {
        var per = statusFor(g.entry.file, g.questions);
        var byTopic = {};
        g.questions.forEach(function (q) {
          if (!q.topic) return;
          var t = byTopic[q.topic] || (byTopic[q.topic] = { topic: q.topic, n: q.topic_n || 0, file: g.entry.file, setName: shortTitle(g.entry), questions: [] });
          t.questions.push(q);
        });
        Object.keys(byTopic).forEach(function (k) {
          var t = byTopic[k];
          var s = per && per[t.topic];
          if (!s) { t.status = 'Ready to Learn'; t.pct = 0; }
          else { t.pct = Math.round(100 * s.correct / s.n); t.status = (s.correct / s.n) >= 0.8 ? 'Mastered' : 'Learning'; }
          t._auto = t.status;
          if (sliceIsDone(t.file, t.topic)) t.status = 'Mastered';
          topics.push(t);
        });
      });
      topics.sort(function (a, b) { return a.n - b.n; });
      var totalQ = topics.reduce(function (n, t) { return n + t.questions.length; }, 0);
      var mastered = topics.filter(function (t) { return t.status === 'Mastered'; }).length;
      var overallPct = topics.length ? Math.round(100 * mastered / topics.length) : 0;

      var svg = document.getElementById('tp-pie');
      var detail = document.getElementById('tp-detail');
      var CX = 210, CY = 210, R = 198;
      var locked = -1;
      function drawPie() {
        var parts = [];
        var ang = -Math.PI / 2;
        topics.forEach(function (t, i) {
          var sweep = (Math.PI * 2) * (t.questions.length / totalQ);
          var a0 = ang, a1 = ang + sweep; ang = a1;
          var fill, op;
          if (t.status === 'Mastered') { fill = PALETTE[i % PALETTE.length]; op = '1'; }
          else if (t.status === 'Learning') { fill = PALETTE[i % PALETTE.length]; op = '0.45'; }
          else { fill = '#e2e8f0'; op = '1'; }
          var dim = (locked >= 0 && i !== locked) ? ';opacity:0.55' : '';
          parts.push('<path d="' + wedge(CX, CY, R, a0, a1) + '" fill="' + fill + '" fill-opacity="' + op + '" stroke="#fff" stroke-width="2" data-i="' + i + '" style="cursor:pointer' + dim + '"><title>' + esc(t.topic) + '</title></path>');
        });
        var cNum, cLab, cFill;
        if (locked >= 0) {
          var lt = topics[locked];
          cNum = lt.pct + '%'; cLab = 'on this topic'; cFill = PALETTE[locked % PALETTE.length];
          if (lt.status === 'Mastered' && sliceIsDone(lt.file, lt.topic)) { cNum = '100%'; }
        } else { cNum = overallPct + '%'; cLab = 'mastered'; cFill = '#0f172a'; }
        parts.push('<circle cx="' + CX + '" cy="' + CY + '" r="80" fill="#fff" stroke="#cbd5e1" stroke-width="2" id="tp-center-bg"></circle>');
        parts.push('<text id="tp-center-num" x="' + CX + '" y="' + (CY - 2) + '" text-anchor="middle" font-size="30" font-weight="700" fill="' + cFill + '">' + cNum + '</text>');
        parts.push('<text id="tp-center-lab" x="' + CX + '" y="' + (CY + 24) + '" text-anchor="middle" font-size="13" fill="#475569">' + cLab + '</text>');
        svg.innerHTML = parts.join('');
        svg.querySelectorAll('path[data-i]').forEach(function (p) {
          p.addEventListener('click', function () {
            locked = +p.getAttribute('data-i');
            drawPie();
            drawDetail();
          });
        });
        var bg = document.getElementById('tp-center-bg');
        if (bg) bg.addEventListener('click', function () { locked = -1; drawPie(); drawDetail(); });
      }
      function drawDetail() {
        if (locked < 0) {
          var lc = topics.filter(function (t) { return t.status === 'Learning'; }).length;
          var rc = topics.filter(function (t) { return t.status === 'Ready to Learn'; }).length;
          detail.innerHTML = '<p class="tp-detail-head">New Chapter 1 \u2014 exam standing</p>' +
            '<p class="tp-detail-counts">' + mastered + ' of 33 topics mastered \u00B7 ' + lc + ' learning \u00B7 ' + rc + ' ready to learn \u00B7 ' + totalQ + ' questions</p>' +
            '<p class="tp-detail-hint">Tap a slice to see that topic\u2019s standing and start its exam.</p>';
          return;
        }
        var t = topics[locked];
        var done = sliceIsDone(t.file, t.topic);
        var state = t.status === 'Mastered' ? (done ? 'Marked done with this slice.' : 'Mastered \u2014 80%+ on your latest attempt.') :
          (t.status === 'Learning' ? 'Learning \u2014 latest attempt under 80% (' + t.pct + '%).' : 'Ready to Learn \u2014 no finished attempt on this topic yet.');
        detail.innerHTML =
          '<p class="tp-detail-head"><span class="tp-chip-color" style="background:' + PALETTE[locked % PALETTE.length] + '"></span> ' + esc(t.topic) + '</p>' +
          '<p class="tp-detail-counts">Topic ' + (locked + 1) + ' of 33 \u00B7 ' + t.questions.length + ' questions \u00B7 from Chapter 1, ' + esc(t.setName) + '</p>' +
          '<p>' + esc(state) + '</p>' +
          '<p><a class="tp-practice" href="exam.html?exam=' + encodeURIComponent(t.file) + '&topic=' + encodeURIComponent(t.topic) + '">Start this topic exam</a></p>' +
          '<p><a class="tp-practice" href="exam.html?exam=' + encodeURIComponent(t.file) + '">Open the full set</a></p>' +
          '<p><button type="button" class="tp-done-btn">' + (done ? 'Undo \u2014 not done with this slice' : 'Done with this slice') + '</button></p>';
        var btn = detail.querySelector('.tp-done-btn');
        if (btn) btn.addEventListener('click', function () {
          setSliceDone(t.file, t.topic, !done);
          t.status = sliceIsDone(t.file, t.topic) ? 'Mastered' : t._auto;
          mastered = topics.filter(function (x) { return x.status === 'Mastered'; }).length;
          overallPct = topics.length ? Math.round(100 * mastered / topics.length) : 0;
          drawPie();
          drawDetail();
        });
      }
      drawPie();
      drawDetail();
    }).catch(function () {
      document.getElementById('tp-detail').textContent = 'Could not load the Chapter 1 questions.';
    });
  }


  // Scroll book (Damoni, Dec 3, 2026 — "No more pies, use the scroll
  // book"): this chapter renders as a Baseline-style book — compact
  // one-line topic rows with percentages from attempts; a row opens
  // its test. No pie. Status = newest attempt by timestamp, topic
  // runs and full runs both count, with the lastAttempts rescue —
  // the same rules as the NREMT Baseline book.
  function bookHist() {
    var h = {};
    try { h = JSON.parse(localStorage.getItem('examHistory') || '{}'); } catch (e) { h = {}; }
    Object.keys(h || {}).forEach(function (k) {
      (h[k] || []).forEach(function (a) { if (a && typeof a.ts === 'number') a.ts = new Date(a.ts).toISOString(); });
    });
    try {
      var la = JSON.parse(localStorage.getItem('lastAttempts') || '[]');
      (la || []).forEach(function (r) {
        if (!r || !r.key || !r.ts) return;
        var a = {}; Object.keys(r).forEach(function (k) { if (k !== 'key') a[k] = r[k]; });
        var arr = h[r.key] || (h[r.key] = []);
        if (!arr.some(function (x) { return x && x.ts === a.ts; })) arr.push(a);
      });
    } catch (e) { /* no rescue copy */ }
    return h;
  }
  function bookStatusFor(hist, file, questions) {
    var byTopicQ = {};
    questions.forEach(function (q) { if (q.topic) (byTopicQ[q.topic] || (byTopicQ[q.topic] = [])).push(q); });
    var out = {};
    function newest(arr) {
      var best = null, bestTs = -1;
      (arr || []).forEach(function (a) { if (!a) return; var ts = Date.parse(a.ts || '') || 0; if (ts >= bestTs) { bestTs = ts; best = a; } });
      return best;
    }
    function consider(topic, attempt, runQuestions) {
      if (!attempt) return;
      var missed = {};
      (attempt.missed || []).forEach(function (m) { missed[m.question] = true; });
      var n = 0, correct = 0;
      runQuestions.forEach(function (q) { n++; if (!missed[q.question]) correct++; });
      if (!n) return;
      var ts = Date.parse(attempt.ts || '') || 0;
      if (!out[topic] || ts >= out[topic].ts) out[topic] = { n: n, correct: correct, ts: ts };
    }
    var latestSet = newest(hist[file] || []);
    Object.keys(byTopicQ).forEach(function (topic) {
      consider(topic, latestSet, byTopicQ[topic]);
      consider(topic, newest(hist[file + '#topic:' + topic] || []), byTopicQ[topic]);
    });
    return out;
  }
  function renderTopicBook(entry, opts) {
    document.getElementById('tp-title').textContent = opts.title;
    document.getElementById('tp-note').textContent = opts.note;
    var main = document.getElementById('tp-main');
    main.hidden = false;
    var piebox = main.querySelector('.tp-piebox');
    if (piebox) piebox.hidden = true;
    var detail = document.getElementById('tp-detail');
    if (detail) detail.innerHTML = '';
    fetch(entry.file, { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (d) {
      var questions = d.questions || [];
      var hist = bookHist();
      var per = bookStatusFor(hist, entry.file, questions);
      var byTopic = {}, order = [];
      questions.forEach(function (q) {
        if (!q.topic) return;
        if (!byTopic[q.topic]) { byTopic[q.topic] = { topic: q.topic, n: q.topic_n || 0, questions: [] }; order.push(byTopic[q.topic]); }
        byTopic[q.topic].questions.push(q);
      });
      order.sort(function (a, b) { return a.n - b.n; });
      var mastered = 0, totalQ = 0;
      var rows = order.map(function (t, i) {
        var s = per[t.topic];
        var correctN = s ? s.correct : 0;
        var pct = s ? Math.round(100 * s.correct / s.n) : 0;
        if (s && (s.correct / s.n) >= 0.8) mastered++;
        totalQ += t.questions.length;
        var rowHtml = '<div class="tp-row"><a class="tp-row-link" href="exam.html?exam=' + encodeURIComponent(entry.file) + '&topic=' + encodeURIComponent(t.topic) + '">' + (t.n || (i + 1)) + '. ' + t.topic + '</a><span class="tp-row-count">' + correctN + ' of ' + t.questions.length + ' \u00B7 ' + pct + '%</span></div>';
        if (opts.extraRowAfter && t.n === opts.extraRowAfter) rowHtml += opts.extraRow || '';
        return rowHtml;
      });
      var box = document.createElement('div');
      box.className = 'tp-book';
      box.innerHTML = '<p class="tp-detail-counts">' + mastered + ' of ' + order.length + ' topics mastered \u00B7 ' + totalQ + ' questions</p>' + rows.join('') + (opts.extraRowAfter ? '' : (opts.extraRow || ''));
      main.appendChild(box);
    }).catch(function () {
      if (detail) detail.textContent = 'Could not load the book.';
    });
  }

  function renderChapter(es, ch, macro) {
    if (String(ch) === 'Rates') {
      // Scroll book, no pie (Damoni, Dec 3, 2026). Topic 5 (Timed
      // Recall Trials) is a performance topic: its row opens the
      // trials page instead of a question test.
      renderTopicBook(es[0], { title: 'Rates', note: 'Rate = count \u00F7 time. Five question topics plus the timed recall trials. Click a topic to open its test. Mastered = 80%+ correct.', extraRowAfter: 4, extraRow: '<div class=\"tp-row\"><a class=\"tp-row-link\" href=\"trials.html\">5. Timed Recall Trials</a><span class=\"tp-row-count\">5 trials</span></div>' });
      return;
    }
    document.getElementById('tp-title').textContent = (/^\d+$/.test(String(ch)) ? 'Chapter ' + ch : ch) + ' \u2014 Topics';
    document.getElementById('tp-note').textContent = 'Status from your latest attempt on each topic \u2014 a topic run or a full set run, whichever is newer. Mastered = 80%+ correct. The % is your mastered share. A set\u2019s panel has a \u201CDone with this slice\u201D button: it marks the whole set complete, and it stands until you tap it again.';
    document.getElementById('tp-main').hidden = false;
    if (macro) {
      var mb = document.createElement('p');
      mb.innerHTML = '<a class="tp-practice" href="exam.html?exam=' + encodeURIComponent(macro.file) + '">Chapter ' + ch + ' macro exam \u2014 all questions</a>';
      document.getElementById('tp-main').insertBefore(mb, document.getElementById('tp-main').children[1]);
    }
    if (String(ch) === 'Rates') {
      var wr = document.createElement('p');
      wr.innerHTML = '<a class="tp-practice" href="trials.html">Topic 5 \u00B7 Timed Recall Trials \u2014 5 timed streams: count the instances, then recall your count</a>';
      document.getElementById('tp-main').insertBefore(wr, document.getElementById('tp-main').children[1]);
    }
    if (String(ch) === '1') {
      var dg = document.createElement('p');
      dg.innerHTML = '<a class="tp-practice" href="diagnostic.html">Chapter 1 \u2014 Diagnostic \u2014 every question, with comment sheets</a>';
      document.getElementById('tp-main').insertBefore(dg, document.getElementById('tp-main').children[1]);
    }
    Promise.all(es.map(function (e) {
      return fetch(e.file, { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (d) {
        return { entry: e, questions: d.questions || [] };
      }).catch(function () { return { entry: e, questions: [] }; });
    })).then(function (groups) {
      buildChapter(groups, ch);
    });
  }

  function buildChapter(groups, ch) {
    // Recompute a group's counts / done / pct from its topics' current
    // statuses. Used at build time and again when "Done with this slice"
    // is tapped (the manual mark forces pct to 100).
    function recount(g) {
      g.counts = { 'Mastered': 0, 'Learning': 0, 'Ready to Learn': 0 };
      g.topics.forEach(function (t) { g.counts[t.status]++; });
      g.done = g.counts['Mastered'];
      g.pct = g.topics.length ? Math.round(100 * g.done / g.topics.length) : 0;
      if (g.isTextbook) {
        var tb = (hist[g.entry.file] || [])[0];
        g.pct = (tb && tb.total) ? Math.round(100 * (tb.score || 0) / tb.total) : 0;
      }
      if (g.manualDone) g.pct = 100;
    }
    groups.forEach(function (g, gi) {
      g.color = PALETTE[gi % PALETTE.length];
      g.name = shortTitle(g.entry);
      g.isTextbook = /textbook/.test(g.entry.file);
      var per = statusFor(g.entry.file, g.questions);
      var byTopic = {};
      g.questions.forEach(function (q) {
        if (!q.topic) return;
        var t = byTopic[q.topic] || (byTopic[q.topic] = { name: q.topic, n: 0, topic_n: q.topic_n || 0 });
        t.n++;
      });
      g.topics = Object.keys(byTopic).map(function (k) { return byTopic[k]; }).sort(function (a, b) { return a.topic_n - b.topic_n; });
      g.topics.forEach(function (t) {
        var s = per && per[t.name];
        if (!s) { t.status = 'Ready to Learn'; t.flagged = 0; }
        else {
          t.flagged = s.flagged;
          t.status = (s.correct / s.n) >= 0.8 ? 'Mastered' : 'Learning';
        }
      });
      if (g.isTextbook) {
        var attempted = (hist[g.entry.file] || []).length > 0;
        g.topics = [{ name: 'All textbook case questions', n: g.questions.length, topic_n: 0, status: attempted ? 'Learning' : 'Ready to Learn', flagged: 0, all: true }];
      }
      // Snapshot the attempt-based status of every topic (the undo target),
      // then apply any manual "Done with this slice" marks, topic by topic.
      g.topics.forEach(function (t) {
        t._auto = t.status;
        if (sliceIsDone(g.entry.file, t.name)) t.status = 'Mastered';
      });
      g.manualDone = g.topics.length > 0 && g.topics.every(function (t) { return sliceIsDone(g.entry.file, t.name); });
      recount(g);
    });

    var totalTopics = groups.reduce(function (s, g) { return s + g.topics.length; }, 0);
    var realTopics = groups.reduce(function (s, g) { return s + (g.isTextbook ? 0 : g.topics.length); }, 0);
    var masteredTopics = 0;
    var doneTopics = 0;
    function refreshTotals() {
      masteredTopics = 0;
      groups.forEach(function (g) { if (g.isTextbook) return; masteredTopics += g.counts['Mastered']; });
      doneTopics = masteredTopics;
    }
    refreshTotals();

    // Up next: first Learning topic, else first Ready topic
    function renderUpNext() {
      var up = null;
      ['Learning', 'Ready to Learn'].forEach(function (want) {
        if (up) return;
        groups.forEach(function (g) { if (up) return; g.topics.forEach(function (t) { if (!up && t.status === want && !t.all) up = { g: g, t: t }; }); });
      });
      var upEl = document.getElementById('tp-upnext');
      if (up) {
        upEl.hidden = false;
        upEl.innerHTML = 'UP NEXT: <strong>' + esc(up.t.name) + '</strong> \u00B7 ' + esc(up.g.name) +
          ' <a class="tp-practice" href="exam.html?exam=' + encodeURIComponent(up.g.entry.file) + '&topic=' + encodeURIComponent(up.t.name) + '">Practice</a>';
      } else {
        upEl.hidden = true;
        upEl.innerHTML = '';
      }
    }
    renderUpNext();

    // Pie
    var svg = document.getElementById('tp-pie');
    var CX = 210, CY = 210, R = 198;
    function pieHtml() {
      var a = -Math.PI / 2;
      var parts = [];
      groups.forEach(function (g, gi) {
        var span = totalTopics ? (Math.PI * 2) * (g.topics.length / totalTopics) : 0;
        var order = [['Mastered', g.color], ['Learning', tint(g.color, 0.45)], ['Ready to Learn', tint(g.color, 0.82)]];
        var cur = a;
        order.forEach(function (o) {
          if (!g.counts[o[0]]) return;
          var sub = span * (g.counts[o[0]] / g.topics.length);
          parts.push('<path d="' + wedge(CX, CY, R, cur, cur + sub) + '" fill="' + o[1] + '" stroke="#fff" stroke-width="2" data-group="' + gi + '"><title>' + esc(g.name) + '</title></path>');
          cur += sub;
        });
        a += span;
      });
      parts.push('<circle cx="' + CX + '" cy="' + CY + '" r="80" fill="#fff" stroke="#cbd5e1" stroke-width="2" id="tp-center-bg"></circle>');
      parts.push('<text id="tp-center-num" x="' + CX + '" y="' + (CY - 2) + '" text-anchor="middle" font-size="40" font-weight="700" fill="#0f172a"></text>');
      parts.push('<text id="tp-center-lab" x="' + CX + '" y="' + (CY + 24) + '" text-anchor="middle" font-size="14" fill="#475569"></text>');
      return parts.join('');
    }
    svg.innerHTML = pieHtml();

    // Interaction state: preview = slice under the pointer; locked = tapped slice.
    var preview = -1, locked = -1, mi = 0;
    function active() { return preview >= 0 ? preview : locked; }

    function drawCenter() {
      var num = document.getElementById('tp-center-num');
      var lab = document.getElementById('tp-center-lab');
      var gi = active();
      if (gi >= 0) {
        var g = groups[gi];
        num.textContent = g.pct + '%';
        num.setAttribute('fill', g.color);
        lab.textContent = g.name;
        return;
      }
      num.setAttribute('fill', '#0f172a');
      var modes = [
        [doneTopics, 'topics done'],
        [masteredTopics, 'mastered'],
        [(realTopics ? Math.round(100 * doneTopics / realTopics) : 0) + '%', 'done']
      ];
      num.textContent = modes[mi][0];
      lab.textContent = modes[mi][1] + ' of ' + realTopics + ' topics';
    }

    function renderDetail() {
      var box = document.getElementById('tp-detail');
      var gi = active();
      if (gi < 0) {
        var mc = 0, lc = 0, rc = 0;
        groups.forEach(function (g) { if (g.isTextbook) return; mc += g.counts['Mastered']; lc += g.counts['Learning']; rc += g.counts['Ready to Learn']; });
        box.innerHTML = '<p class="tp-detail-head">Whole chapter</p>' +
          '<p class="tp-detail-counts"><span style="color:#15803d">Mastered ' + mc + '</span> \u00B7 <span style="color:#f59e0b">Learning ' + lc + '</span> \u00B7 <span style="color:#2563eb">Ready ' + rc + '</span></p>' +
          '<p class="tp-detail-hint">Move around the circle \u2014 only the section you touch shows its topics.</p>';
        return;
      }
      var g = groups[gi], c = g.counts;
      var html = '<p class="tp-detail-head"><span class="tp-chip-color" style="background:' + g.color + '"></span> ' + esc(g.name) +
        (locked >= 0 ? ' <button type="button" class="tp-reset" id="tp-reset">Whole chapter</button>' : '') + '</p>' +
        '<p class="tp-detail-counts"><span style="color:' + g.color + ';font-weight:700">' + g.pct + '% done</span> \u00B7 <span style="color:#15803d">Mastered ' + c['Mastered'] + '</span> \u00B7 <span style="color:#f59e0b">Learning ' + c['Learning'] + '</span> \u00B7 <span style="color:#2563eb">Ready ' + c['Ready to Learn'] + '</span></p>';
      html += '<p class="tp-detail-counts"><button type="button" id="tp-done-btn">' + (g.manualDone ? '\u2713 Done with this slice \u2014 tap to undo' : 'Done with this slice') + '</button></p>';
      html += '<p class="tp-detail-counts"><a class="tp-practice" href="notepad.html?exam=' + encodeURIComponent(g.entry.file) + '">This set\'s Notepad</a> \u00B7 <a class="tp-practice" href="quality.html?exam=' + encodeURIComponent(g.entry.file) + '">This set\'s Quality review</a></p>';
      if (!g.isTextbook) {
        html += '<div class="tp-topic-row"><span class="tp-topic-name">Full set exam</span><span class="tp-topic-meta">every topic in this set</span><a class="tp-practice" href="exam.html?exam=' + encodeURIComponent(g.entry.file) + '">Start</a></div>';
      }
      ['Mastered', 'Learning', 'Ready to Learn'].forEach(function (st) {
        var ts = g.topics.filter(function (x) { return x.status === st; });
        if (!ts.length) return;
        html += '<p class="tp-detail-group" style="color:' + STATUS[st] + '">' + st + '</p>';
        ts.forEach(function (x) {
          var href = 'exam.html?exam=' + encodeURIComponent(g.entry.file) + (x.all ? '' : '&topic=' + encodeURIComponent(x.name));
          html += '<div class="tp-topic-row"><span class="tp-topic-name">' + esc(x.name) + (x.flagged ? ' <span class="tp-flag">\u2605 ' + x.flagged + '</span>' : '') + '</span><span class="tp-topic-meta">' + x.n + ' questions</span><a class="tp-practice" href="' + href + '">Practice</a></div>';
        });
      });
      box.innerHTML = html;
      var rb = document.getElementById('tp-reset');
      if (rb) rb.addEventListener('click', function () { locked = -1; preview = -1; draw(); });
      var dBtn = document.getElementById('tp-done-btn');
      if (dBtn) dBtn.addEventListener('click', function () {
        var nowDone = !g.manualDone;
        g.topics.forEach(function (t) {
          setSliceDone(g.entry.file, t.name, nowDone);
          t.status = nowDone ? 'Mastered' : t._auto;
        });
        g.manualDone = nowDone;
        recount(g);
        refreshTotals();
        svg.innerHTML = pieHtml();
        renderUpNext();
        draw();
      });
    }

    function draw() {
      var gi = active();
      svg.querySelectorAll('path[data-group]').forEach(function (p) {
        p.style.opacity = (gi < 0 || +p.getAttribute('data-group') === gi) ? '1' : '0.3';
      });
      drawCenter();
      renderDetail();
    }

    function sliceFromEvent(ev) {
      var t = ev.target;
      if (t && t.getAttribute && t.getAttribute('data-group') !== null) return +t.getAttribute('data-group');
      return -2; // center or background
    }
    svg.addEventListener('pointermove', function (ev) {
      var gi = sliceFromEvent(ev);
      if (gi >= 0 && gi !== preview) { preview = gi; draw(); }
    });
    svg.addEventListener('pointerleave', function () {
      if (preview >= 0) { preview = -1; draw(); }
    });
    svg.addEventListener('click', function (ev) {
      if (ev.target.id === 'tp-center-bg' || ev.target.id === 'tp-center-num' || ev.target.id === 'tp-center-lab') {
        if (active() >= 0) { locked = -1; preview = -1; draw(); }
        else { mi = (mi + 1) % 3; drawCenter(); }
        return;
      }
      var gi = sliceFromEvent(ev);
      if (gi >= 0) { locked = (locked === gi) ? -1 : gi; preview = -1; draw(); }
    });

    draw();
  }
})();
