// Rates — Topic 5: Timed Recall Trials (Damoni, Dec 3, 2026).
// A timed stream shows items one at a time at a fixed rate for a set
// duration. When it ends, he enters how many he counted; scoring is
// exact-match against the true count, and the results show his
// count, the true count, and the true rate per second and per minute
// either way. Attempts save to localStorage 'ratesTrials' (synced).
(function () {
  var WORDS = ('river stone garden market window bridge summer winter copper silver meadow harbor lantern velvet cinder marble timber willow falcon otter beacon kettle saddle meadow'.split(' ')).filter(function (v, i, a) { return a.indexOf(v) === i; });
  var SHAPES = ['\u25CF', '\u25B2', '\u25A0', '\u2605', '\u25C6', '\u2665'];
  var TRIALS = [
    { id: 1, kind: 'word', every: 2000, seconds: 20, label: 'Trial 1 — words, 1 every 2 seconds, 20 seconds' },
    { id: 2, kind: 'word', every: 1000, seconds: 20, label: 'Trial 2 — words, 1 per second, 20 seconds' },
    { id: 3, kind: 'shape', every: 500, seconds: 15, label: 'Trial 3 — shapes, 2 per second, 15 seconds' },
    { id: 4, kind: 'word', every: 1500, seconds: 30, label: 'Trial 4 — words, 1 every 1.5 seconds, 30 seconds' },
    { id: 5, kind: 'shape', every: 500, seconds: 20, label: 'Trial 5 — shapes, 2 per second, 20 seconds' }
  ];
  TRIALS.forEach(function (t) { t.trueCount = Math.round(t.seconds * 1000 / t.every); });

  var cur = null, shown = 0, timerId = null, startedAt = 0;
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'); }
  function store() { try { return JSON.parse(localStorage.getItem('ratesTrials') || '{"attempts":[]}'); } catch (e) { return { attempts: [] }; } }
  function saveAttempt(a) {
    var st = store(); st.attempts = st.attempts || [];
    st.attempts.unshift(a); st.attempts = st.attempts.slice(0, 100);
    try { localStorage.setItem('ratesTrials', JSON.stringify(st)); } catch (e) { /* ignore */ }
  }

  function renderList() {
    $('trial-list').innerHTML = '<div class="tp-book">' + TRIALS.map(function (t) {
      var perSec = t.trueCount / t.seconds;
      return '<button type="button" class="tp-row" data-trial="' + t.id + '" style="cursor:pointer">' +
        '<span style="flex:1;font-weight:600">' + esc(t.label) + '</span>' +
        '<span class="tp-row-count">' + t.trueCount + ' items \u00B7 ' + (Math.round(perSec * 100) / 100) + '/s</span></button>';
    }).join('') + '</div>';
    $('trial-list').querySelectorAll('button[data-trial]').forEach(function (b) {
      b.addEventListener('click', function () { start(+b.getAttribute('data-trial')); });
    });
  }
  function renderHistory() {
    var st = store(), box = $('history');
    if (!st.attempts || !st.attempts.length) { box.innerHTML = '<p class="check-note">No attempts yet.</p>'; return; }
    box.innerHTML = st.attempts.map(function (a) {
      var d = new Date(a.ts);
      return '<p class="check-note">' + esc(a.label) + ' — you counted ' + a.said + ', true count ' + a.trueCount +
        ' (' + (a.correct ? 'exact ✓' : 'not exact') + ') · ' + d.toLocaleDateString() + ' ' +
        d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) + '</p>';
    }).join('');
  }

  function start(id) {
    cur = TRIALS.filter(function (t) { return t.id === id; })[0];
    if (!cur) return;
    shown = 0;
    $('trial-list').hidden = true;
    $('result-box').hidden = true;
    $('answer-box').hidden = true;
    $('run-box').hidden = false;
    $('run-title').textContent = cur.label;
    var stage = $('stage');
    stage.textContent = 'Ready…';
    stage.className = cur.kind === 'word' ? 'word' : '';
    startedAt = Date.now();
    clearInterval(timerId);
    timerId = setInterval(tick, 50);
    tick();
  }
  function tick() {
    var elapsed = Date.now() - startedAt;
    var remain = Math.max(0, cur.seconds - elapsed / 1000);
    $('run-timer').textContent = remain.toFixed(1) + 's';
    var shouldShow = Math.min(cur.trueCount, Math.floor(elapsed / cur.every) + 1);
    if (shouldShow > shown) {
      shown = shouldShow;
      var stage = $('stage');
      if (cur.kind === 'word') stage.textContent = WORDS[(shown - 1) % WORDS.length];
      else stage.textContent = SHAPES[(shown - 1) % SHAPES.length];
    }
    if (elapsed >= cur.seconds * 1000) endStream();
  }
  function endStream() {
    clearInterval(timerId);
    $('run-box').hidden = true;
    $('answer-box').hidden = false;
    $('answer-title').textContent = cur.label;
    $('answer-input').value = '';
    $('answer-input').focus();
  }
  $('run-stop').addEventListener('click', function () {
    // Stopping early ends the stream; the true count becomes the
    // number actually shown, and the rates use the elapsed time.
    if (!cur) return;
    var elapsed = (Date.now() - startedAt) / 1000;
    cur = Object.assign({}, cur, { trueCount: shown, seconds: Math.round(elapsed * 10) / 10, stopped: true });
    endStream();
  });
  $('answer-submit').addEventListener('click', function () {
    var said = parseInt($('answer-input').value, 10);
    if (isNaN(said)) { $('answer-input').focus(); return; }
    var correct = said === cur.trueCount;
    var perSec = cur.trueCount / cur.seconds;
    var perMin = perSec * 60;
    saveAttempt({ ts: new Date().toISOString(), trial: cur.id, label: cur.label, said: said, trueCount: cur.trueCount, correct: correct });
    $('answer-box').hidden = true;
    $('result-box').hidden = false;
    $('result-title').textContent = cur.label + ' — result';
    $('result-lines').innerHTML =
      'Your count: <b>' + said + '</b><br>True count: <b>' + cur.trueCount + '</b> — ' + (correct ? '<b>exact ✓</b>' : 'not exact') + '<br>' +
      'True rate: <b>' + (Math.round(perSec * 100) / 100) + ' instances per second</b> = <b>' + (Math.round(perMin * 100) / 100) + ' per minute</b>' +
      (cur.stopped ? '<br>(Stream stopped early at ' + cur.seconds + 's; rates use the elapsed time.)' : '');
    renderHistory();
  });
  $('result-back').addEventListener('click', function () {
    $('result-box').hidden = true;
    $('trial-list').hidden = false;
  });

  renderList();
  renderHistory();
})();
