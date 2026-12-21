/*
 * 公的データで見る50代キャリアの現実 — グラフと本文の数値
 *
 * 数値はすべて /data/scia_stats_latest.json から読み込みます。
 * JSON を差し替えるだけで、グラフ・表・本文中の数値（data-k の付いた箇所）が更新されます。
 * 本文中の data-k の中身は、読み込みに失敗したとき用の表示（公開時点の値）です。
 */
(function () {
  'use strict';

  var SRC = '/data/scia_stats_latest.json';
  var COLOR = { s1: '#D9634F', s2: '#4A62B8', s3: '#2E9B84', gray: '#9ca3af', grid: '#eef2f1', ink: '#4b5563', band: 'rgba(226,125,107,0.12)', bandInk: '#C25A47' };
  var FONT = "'Noto Sans JP', sans-serif";

  /* ---------- 値の取り出し ---------- */
  // 例: "wageCliff.highlights.large.annualDiffManYen"
  //     "seniorLaborTrend.employmentRateSeries[-1].age60to64"（-1 は最後の要素）
  //     "reskillingVsSocialCapital.seriesByAge{50〜54歳}.volunteerTotalPct"（{ } は年代・区分名で探す）
  function get(obj, path) {
    var segs = path.split('.');
    var cur = obj;
    for (var i = 0; i < segs.length && cur != null; i++) {
      var s = segs[i], m;
      if ((m = s.match(/^([^\[\{]+)\[(-?\d+)\]$/))) {
        var arr = cur[m[1]]; var n = parseInt(m[2], 10);
        cur = arr ? arr[n < 0 ? arr.length + n : n] : null;
      } else if ((m = s.match(/^([^\[\{]+)\{(.+)\}$/))) {
        var list = cur[m[1]] || []; var key = m[2];
        cur = null;
        for (var j = 0; j < list.length; j++) {
          var it = list[j];
          if (it.ageGroup === key || it.ageShort === key || it.role === key || String(it.year) === key || (it.category && it.category.indexOf(key) === 0)) { cur = it; break; }
        }
      } else {
        cur = cur[s];
      }
    }
    return cur;
  }

  /* ---------- 表示形式 ---------- */
  function fmt(v, type) {
    if (v == null || v === '' || (typeof v === 'number' && isNaN(v))) return null;
    switch (type) {
      case 'f1': return Number(v).toFixed(1);
      case 'f2': return Number(v).toFixed(2);
      case 'signed': // ▲230.6 / +0.8
        return (v < 0 ? '▲' : '+') + Math.abs(Number(v)).toFixed(1);
      case 'abs1': return Math.abs(Number(v)).toFixed(1);
      case 'man': return (Number(v) / 10000).toFixed(1); // 人数 → 万人
      case 'int': return Math.round(Number(v)).toLocaleString('ja-JP');
      case 'date': {
        var d = String(v).match(/^(\d{4})-(\d{2})-(\d{2})/);
        return d ? d[1] + '年' + parseInt(d[2], 10) + '月' + parseInt(d[3], 10) + '日' : String(v);
      }
      default: return String(v);
    }
  }

  /* ---------- 計算で出す数値 ---------- */
  var CALC = {
    // 就業率：最初の年 → 最新年の伸び（pt）
    empDiff: function (D, age) {
      var s = D.charts.seniorLaborTrend.employmentRateSeries;
      return s[s.length - 1][age] - s[0][age];
    },
    // 大企業と小企業の推定年収の差（万円）
    wageGap: function (D, ageGroup) {
      var r = get(D, 'charts.wageCliff.annualSeries{' + ageGroup + '}');
      return r ? r.large - r.small : null;
    }
  };

  function bindText(D) {
    var els = document.querySelectorAll('[data-k]');
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      var k = el.getAttribute('data-k');
      var v;
      if (k.indexOf('calc:') === 0) {
        var p = k.slice(5).split(':');
        v = CALC[p[0]] ? CALC[p[0]](D, p[1]) : null;
      } else {
        v = get(D, k);
      }
      var out = fmt(v, el.getAttribute('data-f'));
      if (out != null) el.textContent = out;
    }
  }

  /* ---------- グラフの共通設定 ---------- */
  var bandPlugin = {
    id: 'band',
    beforeDatasetsDraw: function (chart, args, opts) {
      if (!opts || !opts.from) return;
      var labels = chart.data.labels;
      var i0 = labels.indexOf(opts.from), i1 = labels.indexOf(opts.to);
      if (i0 < 0 || i1 < 0) return;
      var x = chart.scales.x, y = chart.scales.y, ctx = chart.ctx;
      var step = labels.length > 1 ? x.getPixelForValue(1) - x.getPixelForValue(0) : 40;
      var left = x.getPixelForValue(i0) - step / 2, right = x.getPixelForValue(i1) + step / 2;
      left = Math.max(left, chart.chartArea.left); right = Math.min(right, chart.chartArea.right);
      ctx.save();
      ctx.fillStyle = COLOR.band;
      ctx.fillRect(left, y.top, right - left, y.bottom - y.top);
      if (opts.label) {
        ctx.fillStyle = COLOR.bandInk;
        ctx.font = '700 11px ' + FONT;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        // 帯より文字が長いときは「〜」の後ろで2行に分ける
        var lines = [opts.label];
        if (ctx.measureText(opts.label).width > right - left + 16 && opts.label.indexOf('〜') > 0) {
          var k = opts.label.indexOf('〜') + 1;
          lines = [opts.label.slice(0, k), opts.label.slice(k)];
        }
        lines.forEach(function (t, n) { ctx.fillText(t, (left + right) / 2, y.top + 4 + n * 14); });
      }
      ctx.restore();
    }
  };

  function lineDataset(label, data, color, opt) {
    opt = opt || {};
    return {
      label: label, data: data,
      borderColor: color, backgroundColor: color,
      borderWidth: 2, borderDash: opt.dash || [],
      pointRadius: opt.point == null ? 4 : opt.point, pointHoverRadius: 6,
      pointBackgroundColor: color, pointBorderColor: '#fff', pointBorderWidth: 2,
      tension: 0, hidden: !!opt.hidden, spanGaps: true
    };
  }

  function baseOptions(unit, extra) {
    var o = {
      responsive: true, maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      layout: { padding: { top: 8 } },
      scales: {
        x: { grid: { display: false }, ticks: { color: COLOR.ink, font: { family: FONT, size: 11 }, maxRotation: 0, autoSkip: true } },
        y: { grid: { color: COLOR.grid }, border: { display: false }, ticks: { color: COLOR.ink, font: { family: FONT, size: 11 } }, title: { display: true, text: unit, color: COLOR.ink, font: { family: FONT, size: 11 } } }
      },
      plugins: {
        legend: { position: 'bottom', labels: { usePointStyle: true, pointStyle: 'circle', boxWidth: 8, boxHeight: 8, color: '#1f2937', font: { family: FONT, size: 12 }, padding: 14 } },
        tooltip: {
          backgroundColor: '#1f2937', titleFont: { family: FONT, weight: '700' }, bodyFont: { family: FONT }, padding: 10, boxPadding: 4, usePointStyle: true,
          callbacks: { label: function (c) { return ' ' + c.dataset.label + '：' + c.formattedValue + unit.replace(/^.*（|）$/g, ''); } }
        },
        band: {}
      }
    };
    if (extra) extra(o);
    return o;
  }

  function unitShort(u) { return u.split('／')[0]; } // "万円／年" → "万円"

  function makeTable(el, head, rows) {
    if (!el) return;
    var h = '<table><thead><tr>' + head.map(function (t) { return '<th scope="col">' + t + '</th>'; }).join('') + '</tr></thead><tbody>';
    rows.forEach(function (r) { h += '<tr>' + r.map(function (c, i) { return i === 0 ? '<th scope="row">' + c + '</th>' : '<td>' + (c == null ? '—' : c) + '</td>'; }).join('') + '</tr>'; });
    el.innerHTML = h + '</tbody></table>';
  }

  function sourceLine(el, src, D) {
    if (!el || !src) return;
    el.textContent = '出典：' + src.ministry + '「' + src.survey + '」（' + (src.scope || '') + '）／e-Stat 表番号：' + (src.estatTableIds || []).join('、') + '／データ更新：' + fmt(D.generatedAt, 'date') + '（SCIA集計）';
  }

  function tabs(root, onChange) {
    var btns = root.querySelectorAll('[data-tab]');
    for (var i = 0; i < btns.length; i++) {
      btns[i].addEventListener('click', function () {
        for (var j = 0; j < btns.length; j++) btns[j].setAttribute('aria-pressed', btns[j] === this ? 'true' : 'false');
        onChange(this.getAttribute('data-tab'));
      });
    }
  }

  /* ---------- グラフ① 賃金の崖 ---------- */
  function chartWage(D) {
    var W = D.charts.wageCliff, root = document.getElementById('viz-wage');
    if (!root) return;
    var keys = ['large', 'medium', 'small'], colors = [COLOR.s1, COLOR.s2, COLOR.s3];
    var mode = 'annual';
    function series() { return mode === 'annual' ? W.annualSeries : W.monthlySeries; }
    function unit() { return mode === 'annual' ? '推定年収（' + W.units.annual + '）' : '所定内給与額（' + W.units.monthly + '）'; }
    var visible = { large: true, medium: true, small: true };

    var chart = new Chart(root.querySelector('canvas'), {
      type: 'line',
      data: {
        labels: series().map(function (r) { return r.ageShort; }),
        datasets: keys.map(function (k, i) { return lineDataset(W.seriesLabels[k], series().map(function (r) { return r[k]; }), colors[i]); })
      },
      options: baseOptions(unit(), function (o) {
        o.plugins.legend.display = false;
        o.scales.y.grace = '18%'; // 帯の見出しと線が重ならないよう上に余白
        o.plugins.band = { from: W.highlightZone.from.replace('歳', ''), to: W.highlightZone.to.replace('歳', ''), label: W.highlightZone.label };
      }),
      plugins: [bandPlugin]
    });
    // 帯のラベルは ageShort（"50〜54"）に合わせる
    function update() {
      var s = series();
      chart.data.labels = s.map(function (r) { return r.ageShort; });
      chart.data.datasets.forEach(function (ds, i) { ds.data = s.map(function (r) { return r[keys[i]]; }); ds.hidden = !visible[keys[i]]; });
      var u = unit();
      chart.options.scales.y.title.text = u;
      chart.options.plugins.tooltip.callbacks.label = function (c) { return ' ' + c.dataset.label + '：' + c.formattedValue + unitShort(mode === 'annual' ? W.units.annual : W.units.monthly); };
      chart.update();
      makeTable(root.querySelector('.viz-tbl'), ['年齢'].concat(keys.map(function (k) { return W.seriesLabels[k]; })), s.map(function (r) { return [r.ageGroup].concat(keys.map(function (k) { return r[k] == null ? null : r[k].toFixed(1); })); }));
      root.querySelector('.viz-tbl-unit').textContent = '単位：' + u;
    }
    tabs(root.querySelector('.viz-tabs'), function (t) { mode = t; update(); });

    // 企業規模の表示切り替え
    var tg = root.querySelector('.viz-toggles');
    tg.innerHTML = keys.map(function (k, i) {
      return '<button type="button" class="viz-toggle" aria-pressed="true" data-key="' + k + '"><span class="sw" style="background:' + colors[i] + '"></span>' + W.seriesLabels[k] + '</button>';
    }).join('');
    tg.addEventListener('click', function (e) {
      var b = e.target.closest('.viz-toggle'); if (!b) return;
      var k = b.getAttribute('data-key');
      var on = Object.keys(visible).filter(function (x) { return visible[x]; });
      if (visible[k] && on.length === 1) return; // 全部は消さない
      visible[k] = !visible[k];
      b.setAttribute('aria-pressed', visible[k] ? 'true' : 'false');
      update();
    });

    // 役職別（大企業）の表
    var rt = document.getElementById('tbl-role');
    if (rt && W.roleHighlightsLargeEnterprise) {
      makeTable(rt, ['役職（大企業）', '55〜59歳', '60〜64歳', '増減'], W.roleHighlightsLargeEnterprise.map(function (r) {
        return [r.role, r.age55to59KYen.toFixed(1) + '千円', r.age60to64KYen.toFixed(1) + '千円', fmt(r.diffPct, 'signed') + '%'];
      }));
    }
    sourceLine(root.querySelector('.viz-src'), W.source, D);
    update();
  }

  /* ---------- グラフ② 希望 vs 行動 ---------- */
  function chartGap(D) {
    var G = D.charts.careerActionGap, root = document.getElementById('viz-gap');
    if (!root) return;
    var canvas = root.querySelector('canvas');
    var chart = null;
    var badges = root.querySelector('.viz-badges');

    function shortCat(c) { return c.replace(/（.*?）/g, ''); }

    function drawSummary() {
      if (chart) chart.destroy();
      var s = G.summary50s;
      chart = new Chart(canvas, {
        type: 'bar',
        data: {
          labels: s.map(function (r) { return shortCat(r.category); }),
          datasets: [
            { label: '希望している人の割合', data: s.map(function (r) { return r.desireRatePct; }), backgroundColor: COLOR.s2, borderRadius: 4, borderSkipped: 'start', barPercentage: 0.8, categoryPercentage: 0.7 },
            { label: '実際に動いている人の割合', data: s.map(function (r) { return r.actionRatePct; }), backgroundColor: COLOR.s3, borderRadius: 4, borderSkipped: 'start', barPercentage: 0.8, categoryPercentage: 0.7 }
          ]
        },
        options: baseOptions('50〜59歳の有業者に占める割合（%）', function (o) {
          o.indexAxis = 'y';
          o.interaction = { mode: 'index', intersect: false, axis: 'y' };
          var t = o.scales.y.title; o.scales.y.title = { display: false };
          o.scales.x = { grid: { color: COLOR.grid }, border: { display: false }, beginAtZero: true, ticks: { color: COLOR.ink, font: { family: FONT, size: 11 }, callback: function (v) { return v + '%'; } }, title: t };
          o.scales.y.grid = { display: false };
          o.plugins.tooltip.callbacks.label = function (c) {
            var r = s[c.dataIndex];
            var n = c.datasetIndex === 0 ? r.desireCount : r.actionCount;
            return ' ' + c.dataset.label + '：' + c.raw.toFixed(2) + '%（約' + fmt(n, 'man') + '万人）';
          };
        })
      });
      badges.hidden = false;
      badges.innerHTML = s.map(function (r) {
        return '<li><span class="b-cat">' + shortCat(r.category) + '</span><span class="b-val">希望者の <strong>' + r.inactionSharePct.toFixed(1) + '%</strong> が未行動</span></li>';
      }).join('');
      makeTable(root.querySelector('.viz-tbl'), ['区分（50〜59歳）', '希望率', '希望者数', '行動率', '行動者数', '希望者のうち未行動'], s.map(function (r) {
        return [r.category, r.desireRatePct.toFixed(2) + '%', '約' + fmt(r.desireCount, 'man') + '万人', r.actionRatePct.toFixed(2) + '%', '約' + fmt(r.actionCount, 'man') + '万人', r.inactionSharePct.toFixed(1) + '%'];
      }));
      root.querySelector('.viz-tbl-unit').textContent = '有業者（約' + fmt(s[0].totalWorkers, 'man') + '万人）に占める割合';
    }

    function drawTrend() {
      if (chart) chart.destroy();
      var t = G.trendByAge;
      chart = new Chart(canvas, {
        type: 'line',
        data: {
          labels: t.map(function (r) { return r.ageShort; }),
          datasets: [
            lineDataset('副業を希望している', t.map(function (r) { return r.sideJobDesirePct; }), COLOR.s2),
            lineDataset('副業に向けて動いている', t.map(function (r) { return r.sideJobActionPct; }), COLOR.s3),
            lineDataset('すでに副業をしている', t.map(function (r) { return r.actualSidejobRatePct; }), COLOR.s1)
          ]
        },
        options: baseOptions('有業者に占める割合（%）', function (o) {
          o.scales.y.beginAtZero = true;
          o.plugins.tooltip.callbacks.label = function (c) { return ' ' + c.dataset.label + '：' + c.raw.toFixed(2) + '%'; };
        })
      });
      badges.hidden = true;
      makeTable(root.querySelector('.viz-tbl'), ['年齢', '副業を希望', '副業に向けて行動', 'すでに副業', '転職を希望', '転職に向けて行動'], t.map(function (r) {
        return [r.ageGroup, r.sideJobDesirePct.toFixed(2) + '%', r.sideJobActionPct.toFixed(2) + '%', r.actualSidejobRatePct.toFixed(2) + '%', r.jobChangeDesirePct.toFixed(2) + '%', r.jobChangeActionPct.toFixed(2) + '%'];
      }));
      root.querySelector('.viz-tbl-unit').textContent = '有業者に占める割合';
    }

    tabs(root.querySelector('.viz-tabs'), function (t) { t === 'trend' ? drawTrend() : drawSummary(); });
    sourceLine(root.querySelector('.viz-src'), G.source, D);
    drawSummary();
  }

  /* ---------- グラフ③ 学び直し vs 社会活動 ---------- */
  function chartReskill(D) {
    var R = D.charts.reskillingVsSocialCapital, root = document.getElementById('viz-reskill');
    if (!root) return;
    var s = R.seriesByAge;
    new Chart(root.querySelector('canvas'), {
      type: 'line',
      data: {
        labels: s.map(function (r) { return r.ageShort; }),
        datasets: [
          lineDataset('学習・自己啓発（全体）', s.map(function (r) { return r.studyTotalPct; }), COLOR.s2),
          lineDataset('いまの仕事に役立てる学習', s.map(function (r) { return r.studyForCurrentJobPct; }), COLOR.s1),
          lineDataset('ボランティア・地域社会活動', s.map(function (r) { return r.volunteerTotalPct; }), COLOR.s3)
        ]
      },
      options: baseOptions('行動者率（%）', function (o) {
        o.scales.y.beginAtZero = true;
        o.plugins.band = { from: '50〜54', to: '55〜59', label: '50代' };
        o.plugins.tooltip.callbacks.label = function (c) { return ' ' + c.dataset.label + '：' + c.raw.toFixed(1) + '%'; };
      }),
      plugins: [bandPlugin]
    });
    makeTable(root.querySelector('.viz-tbl'), ['年齢', '学習・自己啓発（全体）', 'いまの仕事に役立てる学習', 'IT・パソコン等', 'ボランティア・地域社会活動'], s.map(function (r) {
      return [r.ageGroup, r.studyTotalPct.toFixed(1) + '%', r.studyForCurrentJobPct.toFixed(1) + '%', r.studyItPcPct.toFixed(1) + '%', r.volunteerTotalPct.toFixed(1) + '%'];
    }));
    sourceLine(root.querySelector('.viz-src'), R.source, D);
  }

  /* ---------- グラフ④ 就業率と非正規比率 ---------- */
  function chartLabor(D) {
    var L = D.charts.seniorLaborTrend, root = document.getElementById('viz-labor');
    if (!root) return;
    var keys = ['age50to54', 'age55to59', 'age60to64', 'age65plus'];
    var colors = [COLOR.s2, COLOR.s3, COLOR.s1, COLOR.gray];
    var chart = null;
    function draw(mode) {
      var s = mode === 'nonregular' ? L.nonregularRatioSeries : L.employmentRateSeries;
      var unit = mode === 'nonregular' ? '非正規の割合（%）' : '就業率（%）';
      if (chart) chart.destroy();
      chart = new Chart(root.querySelector('canvas'), {
        type: 'line',
        data: {
          labels: s.map(function (r) { return String(r.year); }),
          datasets: keys.map(function (k, i) { return lineDataset(L.seriesLabels[k], s.map(function (r) { return r[k]; }), colors[i], { dash: k === 'age65plus' ? [5, 4] : [], point: s.length > 10 ? 2.5 : 4 }); })
        },
        options: baseOptions(unit, function (o) {
          o.plugins.tooltip.callbacks.title = function (items) { return items[0].label + '年'; };
          o.plugins.tooltip.callbacks.label = function (c) { return ' ' + c.dataset.label + '：' + c.raw.toFixed(1) + '%'; };
        })
      });
      makeTable(root.querySelector('.viz-tbl'), ['年'].concat(keys.map(function (k) { return L.seriesLabels[k]; })), s.map(function (r) {
        return [r.year + '年'].concat(keys.map(function (k) { return r[k] == null ? null : r[k].toFixed(1) + '%'; }));
      }));
      root.querySelector('.viz-tbl-unit').textContent = mode === 'nonregular' ? '役員を除く雇用者に占める、非正規の職員・従業員の割合' : '人口に占める就業者の割合';
    }
    tabs(root.querySelector('.viz-tabs'), draw);
    sourceLine(root.querySelector('.viz-src'), L.source, D);
    draw('employment');
  }

  function fail() {
    var els = document.querySelectorAll('.viz-status');
    for (var i = 0; i < els.length; i++) { els[i].hidden = false; els[i].textContent = 'グラフを読み込めませんでした。時間をおいて、ページを再読み込みしてください。'; }
  }

  function init(D) {
    bindText(D);
    if (typeof Chart === 'undefined') { fail(); return; }
    Chart.defaults.font.family = FONT;
    [chartWage, chartLabor, chartGap, chartReskill].forEach(function (fn) {
      try { fn(D); } catch (e) { if (window.console) console.error(e); }
    });
  }

  fetch(SRC, { cache: 'no-cache' })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(init)
    .catch(function (e) { if (window.console) console.error(e); fail(); });
})();
