/* 期末应试模块：真题模拟试卷 + 真题分类刷
 * 数据源：内嵌的 #exam-data（由 tools/build_exam_data.py 生成）
 */
(function () {
  'use strict';

  var DATA;
  try {
    var raw = document.getElementById('exam-data');
    DATA = raw ? JSON.parse(raw.textContent || '{}') : {};
  } catch (e) {
    DATA = {};
  }
  if (!DATA || !DATA.questions || !DATA.questions.length) {
    console.warn('题库数据未载入');
    return;
  }

  var QUESTIONS = DATA.questions;
  var PAPERS = DATA.papers || [];
  var QMAP = {};
  QUESTIONS.forEach(function (q) { QMAP[q.id] = q; });
  var KPMAP = {};
  (DATA.mapping || []).forEach(function (p) { KPMAP[p.id] = p; });

  var TYPE_LABEL = { X: '选择题', F: '填空题', L: '论述题', Y: '程序阅读题', P: '程序设计题' };

  // 把内部编号 23A-X07 转成读者看得懂的标签
  function qidLabel(q) {
    if (!q) return '';
    var id = q.id || '';
    var m = /^(\d{2})([ABC])-([XFLYP])(\d{2})$/.exec(id);
    if (!m) return id;
    return '20' + m[1] + ' 年 ' + m[2] + ' 卷 · ' + (q.typeName || TYPE_LABEL[m[3]] || m[3]) +
      '第 ' + parseInt(m[4], 10) + ' 题';
  }
  var LS_KEY = 'cpp-exam-progress-v1';

  function loadProgress() {
    try { return JSON.parse(localStorage.getItem(LS_KEY) || '{}'); }
    catch (e) { return {}; }
  }
  function saveProgress(p) {
    try { localStorage.setItem(LS_KEY, JSON.stringify(p)); } catch (e) {}
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function stars(n) {
    var s = '';
    for (var i = 0; i < 5; i++) s += i < n ? '★' : '☆';
    return s;
  }
  function fmtTime(sec) {
    var m = Math.floor(sec / 60), s = sec % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }
  function isAutoGrade(q) { return q.type === 'X' || q.type === 'F' || q.type === 'Y'; }

  /* ============ 判定逻辑 ============ */
  function norm(s) {
    return String(s || '').replace(/[`*_]/g, '').replace(/\s+/g, '').replace(/[，,]/g, ',').toLowerCase();
  }
  function gradeChoice(q, picked) {
    return picked === q.answer;
  }
  function gradeFill(q, inputs) {
    // 答案形如：(1) xxx；(2) yyy；允许 “或” 分隔多个可接受答案
    var text = q.answer || '';
    var parts = text.split(/[；;]/).filter(function (s) { return s.trim(); });
    if (!parts.length) return null;
    var total = parts.length, got = 0;
    parts.forEach(function (part, i) {
      var body = part.replace(/^[（(]\s*\d+\s*[）)]\s*/, '').trim();
      var alts = body.split(/或|\//).map(norm).filter(Boolean);
      var user = norm(inputs[i]);
      if (user && alts.some(function (a) { return user === a || (a.length > 3 && user.indexOf(a) >= 0); })) got++;
    });
    return { got: got, total: total, full: got === total };
  }
  function gradeReading(q, text) {
    // 按行比对官方输出，忽略空白与标点差异，按命中行数评分
    var ans = (q.answer || '').split(/[\/；;]/).map(function (s) {
      return norm(s.replace(/^`|`$/g, ''));
    }).filter(function (s) { return s.length > 0; });
    if (!ans.length) return null;
    var userLines = String(text || '').split(/\n/).map(norm).filter(Boolean);
    var got = 0;
    ans.forEach(function (a) {
      if (userLines.some(function (u) { return u === a || u.indexOf(a) >= 0 || a.indexOf(u) >= 0; })) got++;
    });
    return { got: got, total: ans.length, full: got === ans.length };
  }

  /* ============ 通用题目渲染 ============ */
  function renderQuestion(q, opts) {
    opts = opts || {};
    var idx = opts.index || 0;
    var canInput = opts.canInput !== false;
    var html = [];

    html.push('<div class="q-block" data-qid="' + esc(q.id) + '">');
    html.push('<div class="flex flex-wrap items-center gap-2 mb-2">');
    html.push('<span class="text-[11px] text-slate-400" title="题库编号 ' + esc(q.id) + '">' + esc(qidLabel(q)) + '</span>');
    html.push('<span class="text-[10px] px-2 py-0.5 rounded bg-slate-100 text-slate-500">' + esc(q.typeName) + '</span>');
    html.push('<span class="star-mark" title="难度">' + stars(q.stars) + '</span>');
    html.push('<span class="ml-auto text-[10px] text-slate-400">' + (q.score ? esc(q.score) + ' 分' : '') + '</span>');
    html.push('</div>');

    html.push('<p class="text-[13px] leading-6 text-slate-800">' + esc(q.stem) + '</p>');

    if (q.code) {
      html.push('<pre class="q-code">' + esc(q.code) + '</pre>');
    }

    if (q.type === 'X') {
      Object.keys(q.options).sort().forEach(function (k) {
        html.push('<button type="button" class="q-opt" data-opt="' + esc(k) + '"' + (canInput ? '' : ' disabled') + '>' +
          '<span class="font-bold mr-2">' + esc(k) + '.</span>' + esc(q.options[k]) + '</button>');
      });
    } else if (q.type === 'F') {
      var blanks = (q.answer || '').split(/[；;]/).filter(function (s) { return s.trim(); }).length || 1;
      for (var i = 0; i < blanks; i++) {
        html.push('<div class="mt-2 flex items-center gap-2">');
        html.push('<span class="text-[12px] text-slate-500 shrink-0">空 ' + (i + 1) + '</span>');
        html.push('<input class="q-input" data-blank="' + i + '" placeholder="填写第 ' + (i + 1) + ' 空"' + (canInput ? '' : ' disabled') + '>');
        html.push('</div>');
      }
    } else if (q.type === 'Y') {
      html.push('<textarea class="q-input mt-2" rows="4" data-output placeholder="写下你推导的运行结果，每行一条"' + (canInput ? '' : ' disabled') + '></textarea>');
    } else {
      html.push('<textarea class="q-input mt-2" rows="5" data-essay placeholder="在此作答（论述要点 / 程序代码），提交后对照参考答案"' + (canInput ? '' : ' disabled') + '></textarea>');
    }

    html.push('<div class="q-explain hidden" data-explain>');
    html.push('</div>');
    html.push('</div>');
    return html.join('');
  }

  function showExplain(block, q, result, userAnswer) {
    var box = block.querySelector('[data-explain]');
    if (!box) return;
    var html = [];
    var official = q.type === 'P' ? q.answer : q.answer;
    html.push('<p class="mb-1"><b>参考答案：</b></p>');
    if (q.type === 'P') {
      html.push('<pre class="q-code">' + esc(official) + '</pre>');
    } else {
      html.push('<p class="mb-2 leading-6">' + esc(official) + '</p>');
    }
    if (q.explanation) html.push('<p class="mb-2"><b>讲解：</b>' + esc(q.explanation) + '</p>');
    if (q.kps && q.kps.length) {
      html.push('<p class="mb-2"><b>涉及考点：</b>' + q.kps.map(function (k) {
        var name = KPMAP[k] ? KPMAP[k].name : '';
        return '<span class="kp-tag" title="' + esc(k) + '">' + esc(k) + (name ? ' · ' + esc(name) : '') + '</span>';
      }).join(' ') + '</p>');
    }
    if (result) {
      if (result.full === true || result === true) {
        html.push('<p class="mt-2 text-emerald-700 font-semibold">✓ 判定正确</p>');
      } else if (result.full === false || result === false) {
        html.push('<p class="mt-2 text-rose-700 font-semibold">✗ 判定错误' +
          (result.got != null ? '（命中 ' + result.got + ' / ' + result.total + '）' : '') + '</p>');
      }
    }
    if (userAnswer) html.push('<p class="mt-1 text-slate-500 text-[11px]">你的答案：' + esc(userAnswer) + '</p>');
    box.innerHTML = html.join('');
    box.classList.remove('hidden');
  }

  function collectAnswer(block, q) {
    if (q.type === 'X') {
      var picked = block.querySelector('.q-opt.picked');
      return picked ? picked.getAttribute('data-opt') : '';
    }
    if (q.type === 'F') {
      return Array.prototype.map.call(block.querySelectorAll('[data-blank]'), function (el) { return el.value; });
    }
    if (q.type === 'Y') {
      var o = block.querySelector('[data-output]');
      return o ? o.value : '';
    }
    var e = block.querySelector('[data-essay]');
    return e ? e.value : '';
  }

  /* ============ 模块一：模拟试卷 ============ */
  var paperState = { id: null, answers: {}, timer: null, seconds: 0, submitted: false };

  function initPapers() {
    var list = document.getElementById('paper-list');
    var tabs = document.getElementById('paper-year-tabs');
    if (!list || !tabs) return;

    function renderList(year) {
      var arr = PAPERS.filter(function (p) { return year === 'all' || p.year === year; });
      list.innerHTML = arr.map(function (p) {
        return '<div class="paper-card' + (paperState.id === p.id ? ' selected' : '') + '" data-paper="' + esc(p.id) + '">' +
          '<div class="flex items-center gap-2">' +
          '<span class="text-[13px] font-bold text-slate-900">' + esc(p.title) + '</span>' +
          '<span class="ml-auto text-[11px] font-mono text-slate-400">' + esc(p.count) + ' 题</span></div>' +
          '<p class="mt-2 text-[11px] text-slate-500">满分 ' + esc(p.total) + ' 分 · ' +
          p.groups.map(function (g) { return g.typeName + ' ' + g.questions.length; }).join(' / ') + '</p>' +
          '<button type="button" class="exam-btn-primary mt-3 w-full" data-start="' + esc(p.id) + '">开始答题</button>' +
          '</div>';
      }).join('');

      Array.prototype.forEach.call(list.querySelectorAll('[data-start]'), function (btn) {
        btn.addEventListener('click', function () {
          startPaper(btn.getAttribute('data-start'));
        });
      });
      Array.prototype.forEach.call(list.querySelectorAll('[data-paper]'), function (card) {
        card.addEventListener('click', function (e) {
          if (e.target.closest('[data-start]')) return;
          startPaper(card.getAttribute('data-paper'));
        });
      });
    }
    renderList('all');
    Array.prototype.forEach.call(tabs.querySelectorAll('[data-year]'), function (tab) {
      tab.addEventListener('click', function () {
        Array.prototype.forEach.call(tabs.children, function (t) { t.classList.remove('active'); });
        tab.classList.add('active');
        renderList(tab.getAttribute('data-year'));
      });
    });

    var back = document.getElementById('runner-back');
    if (back) back.addEventListener('click', function () {
      stopTimer();
      document.getElementById('paper-runner').classList.add('hidden');
      renderList(document.querySelector('#paper-year-tabs .active').getAttribute('data-year'));
    });
    var submit = document.getElementById('runner-submit');
    if (submit) submit.addEventListener('click', submitPaper);
  }

  function startPaper(pid) {
    var paper = PAPERS.filter(function (p) { return p.id === pid; })[0];
    if (!paper) return;
    paperState = { id: pid, answers: {}, timer: null, seconds: 0, submitted: false };

    document.getElementById('runner-title').textContent = paper.title + ' · 模拟测试';
    document.getElementById('runner-meta').textContent = paper.count + ' 题 / 满分 ' + paper.total + ' 分';
    var runner = document.getElementById('paper-runner');
    runner.classList.remove('hidden');
    document.getElementById('runner-result').classList.add('hidden');

    var html = [], n = 0;
    paper.groups.forEach(function (g) {
      html.push('<h4 class="mt-5 mb-2 text-[14px] font-bold text-slate-800">' + esc(g.typeName) +
        '<span class="ml-2 text-[11px] font-normal text-slate-400">共 ' + g.questions.length + ' 题</span></h4>');
      g.questions.forEach(function (qid) {
        var q = QMAP[qid];
        if (!q) return;
        n++;
        html.push('<div class="flex items-start gap-2">' +
          '<span class="shrink-0 mt-4 w-6 h-6 rounded-full bg-slate-100 text-slate-600 text-[11px] font-bold grid place-items-center">' + n + '</span>' +
          '<div class="flex-1">' + renderQuestion(q, { index: n }) + '</div></div>');
      });
    });
    document.getElementById('runner-questions').innerHTML = html.join('');
    updateRunnerProgress();
    runner.scrollIntoView({ behavior: 'smooth', block: 'start' });

    Array.prototype.forEach.call(runner.querySelectorAll('.q-opt'), function (btn) {
      btn.addEventListener('click', function () {
        var block = btn.closest('[data-qid]');
        Array.prototype.forEach.call(block.querySelectorAll('.q-opt'), function (b) { b.classList.remove('picked'); });
        btn.classList.add('picked');
        updateRunnerProgress();
      });
    });
    Array.prototype.forEach.call(runner.querySelectorAll('input,textarea'), function (el) {
      el.addEventListener('input', updateRunnerProgress);
    });

    startTimer();
  }

  function startTimer() {
    stopTimer();
    paperState.seconds = 0;
    var el = document.getElementById('runner-timer');
    el.textContent = '00:00';
    paperState.timer = setInterval(function () {
      paperState.seconds++;
      el.textContent = fmtTime(paperState.seconds);
    }, 1000);
  }
  function stopTimer() {
    if (paperState.timer) { clearInterval(paperState.timer); paperState.timer = null; }
  }

  function updateRunnerProgress() {
    var runner = document.getElementById('runner-questions');
    if (!runner) return;
    var blocks = runner.querySelectorAll('[data-qid]');
    var done = 0;
    Array.prototype.forEach.call(blocks, function (b) {
      var v = collectAnswer(b, QMAP[b.getAttribute('data-qid')]);
      if (Array.isArray(v) ? v.some(function (x) { return String(x).trim(); }) : String(v).trim()) done++;
    });
    var p = document.getElementById('runner-progress');
    if (p) p.textContent = '已答 ' + done + ' / ' + blocks.length;
  }

  function submitPaper() {
    if (paperState.submitted) return;
    stopTimer();
    var paper = PAPERS.filter(function (p) { return p.id === paperState.id; })[0];
    var runner = document.getElementById('runner-questions');
    var total = 0, earned = 0, autoCount = 0, autoRight = 0, selfCount = 0;
    var details = [];

    Array.prototype.forEach.call(runner.querySelectorAll('[data-qid]'), function (block) {
      var q = QMAP[block.getAttribute('data-qid')];
      var user = collectAnswer(block, q);
      var result = null;
      var qscore = q.score || 0;
      total += qscore;

      if (q.type === 'X') {
        var ok = gradeChoice(q, user);
        result = ok;
        if (ok) { earned += qscore; autoRight++; }
        autoCount++;
        block.classList.add(ok ? 'correct' : 'wrong');
        Array.prototype.forEach.call(block.querySelectorAll('.q-opt'), function (b) {
          if (b.getAttribute('data-opt') === q.answer) b.classList.add('right');
          else if (b.classList.contains('picked')) b.classList.add('bad');
        });
      } else if (q.type === 'F') {
        var gf = gradeFill(q, user);
        result = gf;
        if (gf) {
          earned += qscore * gf.got / gf.total;
          if (gf.full) autoRight++;
        }
        autoCount++;
        block.classList.add(gf && gf.full ? 'correct' : 'wrong');
      } else if (q.type === 'Y') {
        var gy = gradeReading(q, user);
        result = gy;
        if (gy) {
          earned += qscore * gy.got / gy.total;
          if (gy.full) autoRight++;
        }
        autoCount++;
        block.classList.add(gy && gy.full ? 'correct' : 'wrong');
      } else {
        selfCount++;
      }

      var ua = Array.isArray(user) ? user.join('；') : user;
      showExplain(block, q, result, ua);
      details.push({ q: q, result: result, user: ua });
    });

    var pct = total ? Math.round(earned / total * 100) : 0;
    var color = pct >= 80 ? '#16a34a' : (pct >= 60 ? '#f59e0b' : '#dc2626');
    var html = [];
    html.push('<div class="rounded-2xl border border-slate-200 bg-white p-5">');
    html.push('<h3 class="text-[16px] font-bold text-slate-900">交卷结果</h3>');
    html.push('<div class="mt-3 flex flex-wrap items-center gap-4">' +
      '<span class="score-badge" style="background:' + color + '1a;color:' + color + '">得分 ' + earned.toFixed(1) + ' / ' + total + '</span>' +
      '<span class="text-[12px] text-slate-500">客观题正确率 ' + autoCount + ' 题中 ' + autoRight + ' 题全对</span>' +
      '<span class="text-[12px] text-slate-500">用时 ' + fmtTime(paperState.seconds) + '</span>' +
      (selfCount ? '<span class="text-[12px] text-rose-600">' + selfCount + ' 道主观题请对照参考答案自评</span>' : '') +
      '</div>');
    html.push('<p class="mt-3 text-[11px] text-slate-400">解析已展开在每道题下方，红色为错误、绿色为正确。滚动回看即可复习。</p>');
    html.push('</div>');

    var res = document.getElementById('runner-result');
    res.innerHTML = html.join('');
    res.classList.remove('hidden');
    res.scrollIntoView({ behavior: 'smooth', block: 'start' });

    // 进度记录
    var prog = loadProgress();
    prog.papers = prog.papers || {};
    prog.papers[paperState.id] = { score: earned, total: total, time: paperState.seconds, at: Date.now() };
    saveProgress(prog);
    paperState.submitted = true;
    document.getElementById('runner-submit').disabled = true;
  }

  /* ============ 模块二：分类刷题 ============ */
  var TYPE_ORDER = ['X', 'F', 'Y', 'L', 'P'];
  var drill = { type: 'X', star: 0, list: [], idx: 0, done: {}, random: false };

  function initDrill() {
    var tabs = document.getElementById('drill-type-tabs');
    var starsBox = document.getElementById('drill-star-filter');
    if (!tabs) return;

    tabs.innerHTML = TYPE_ORDER.map(function (t) {
      var c = QUESTIONS.filter(function (q) { return q.type === t; }).length;
      return '<button type="button" class="exam-tab' + (t === drill.type ? ' active' : '') +
        '" data-type="' + t + '">' + ({ X: '选择题', F: '填空题', Y: '程序阅读', L: '论述题', P: '程序设计' }[t]) +
        ' <span class="opacity-60">' + c + '</span></button>';
    }).join('');

    Array.prototype.forEach.call(tabs.children, function (tab) {
      tab.addEventListener('click', function () {
        drill.type = tab.getAttribute('data-type');
        Array.prototype.forEach.call(tabs.children, function (t) { t.classList.remove('active'); });
        tab.classList.add('active');
        rebuildDrill();
      });
    });
    Array.prototype.forEach.call(starsBox.querySelectorAll('[data-star]'), function (chip) {
      chip.addEventListener('click', function () {
        drill.star = parseInt(chip.getAttribute('data-star'), 10);
        Array.prototype.forEach.call(starsBox.children, function (c) { c.classList.remove('active'); });
        chip.classList.add('active');
        rebuildDrill();
      });
    });
    var rnd = document.getElementById('drill-random');
    if (rnd) rnd.addEventListener('change', function () { drill.random = rnd.checked; rebuildDrill(); });
    var reset = document.getElementById('drill-reset');
    if (reset) reset.addEventListener('click', function () {
      var p = loadProgress(); p.drill = {}; saveProgress(p);
      drill.done = {}; rebuildDrill();
    });

    var prev = document.getElementById('drill-prev');
    var next = document.getElementById('drill-next');
    var sub = document.getElementById('drill-submit');
    if (prev) prev.addEventListener('click', function () { moveDrill(-1); });
    if (next) next.addEventListener('click', function () { moveDrill(1); });
    if (sub) sub.addEventListener('click', submitDrill);

    var pr = loadProgress();
    drill.done = pr.drill || {};
    rebuildDrill();
  }

  function rebuildDrill() {
    var list = QUESTIONS.filter(function (q) {
      return q.type === drill.type && (!drill.star || q.stars === drill.star);
    });
    if (drill.random) {
      list = list.slice().sort(function () { return Math.random() - 0.5; });
    }
    drill.list = list;
    drill.idx = 0;
    renderDrillCard();
  }

  function renderDrillCard() {
    var card = document.getElementById('drill-card');
    if (!card) return;
    document.getElementById('drill-feedback').textContent = '';
    if (!drill.list.length) {
      card.innerHTML = '<p class="text-[13px] text-slate-400">当前筛选条件下没有题目，请调整题型或难度。</p>';
      updateDrillProgress();
      return;
    }
    var q = drill.list[drill.idx];
    card.innerHTML = renderQuestion(q, { index: drill.idx + 1 });
    var block = card.querySelector('[data-qid]');

    Array.prototype.forEach.call(block.querySelectorAll('.q-opt'), function (btn) {
      btn.addEventListener('click', function () {
        Array.prototype.forEach.call(block.querySelectorAll('.q-opt'), function (b) { b.classList.remove('picked'); });
        btn.classList.add('picked');
      });
    });

    // 已做过的题恢复判定状态
    var rec = drill.done[q.id];
    if (rec) {
      applyDrillResult(block, q, rec);
    }
    updateDrillProgress();
  }

  function moveDrill(delta) {
    if (!drill.list.length) return;
    drill.idx = (drill.idx + delta + drill.list.length) % drill.list.length;
    renderDrillCard();
  }

  function submitDrill() {
    var card = document.getElementById('drill-card');
    var block = card.querySelector('[data-qid]');
    if (!block) return;
    var q = QMAP[block.getAttribute('data-qid')];
    var user = collectAnswer(block, q);
    var result = null;

    if (q.type === 'X') {
      result = gradeChoice(q, user);
      Array.prototype.forEach.call(block.querySelectorAll('.q-opt'), function (b) {
        if (b.getAttribute('data-opt') === q.answer) b.classList.add('right');
        else if (b.classList.contains('picked')) b.classList.add('bad');
      });
    } else if (q.type === 'F') {
      result = gradeFill(q, user);
    } else if (q.type === 'Y') {
      result = gradeReading(q, user);
    } else {
      result = { full: null, self: true };
    }
    applyDrillResult(block, q, result, user);

    drill.done[q.id] = {
      ok: result && (result.full === true || result === true),
      self: !!(result && result.self), at: Date.now()
    };
    var p = loadProgress(); p.drill = drill.done; saveProgress(p);
    updateDrillProgress();
  }

  function applyDrillResult(block, q, result, user) {
    var ua = user != null ? user : collectAnswer(block, q);
    showExplain(block, q, result, Array.isArray(ua) ? ua.join('；') : ua);
    var fb = document.getElementById('drill-feedback');
    if (result && result.self) {
      fb.textContent = '主观题：请对照上方参考答案自行评判。';
      fb.className = 'text-[12px] text-rose-600';
    } else if (result && (result.full === true || result === true)) {
      block.classList.add('correct');
      fb.textContent = '✓ 回答正确！';
      fb.className = 'text-[12px] text-emerald-600 font-semibold';
    } else {
      block.classList.add('wrong');
      fb.textContent = '✗ ' + (result && result.got != null ? '命中 ' + result.got + '/' + result.total + '，' : '') + '已展开讲解。';
      fb.className = 'text-[12px] text-rose-600 font-semibold';
    }
    Array.prototype.forEach.call(block.querySelectorAll('input,textarea,.q-opt'), function (el) {
      if (el.tagName === 'BUTTON') el.disabled = true; else el.disabled = true;
    });
  }

  function updateDrillProgress() {
    var done = drill.list.filter(function (q) { return drill.done[q.id]; }).length;
    var bar = document.getElementById('drill-progress-bar');
    var txt = document.getElementById('drill-progress-text');
    if (bar) bar.style.width = (drill.list.length ? done / drill.list.length * 100 : 0) + '%';
    if (txt) txt.textContent = done + ' / ' + drill.list.length;
  }

  /* ============ 启动 ============ */
  function boot() {
    initPapers();
    initDrill();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
