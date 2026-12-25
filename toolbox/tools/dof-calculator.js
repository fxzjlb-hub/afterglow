/* ==========================================================================
   光影工具箱 · 景深与超焦距计算器（DOF）
   ========================================================================== */
(function (root) {
  'use strict';

  var M = root.ExposureMath;
  var STORAGE_KEY = 'phototoolbox.dof.state.v1';
  var QUICK_FOCALS = [16, 24, 35, 50, 85, 135, 200];

  function loadState() {
    var base = {
      sensorId: 'ff',
      focalMm: 35,
      aperture: 2.8,
      distanceM: 3.0,
      unit: 'm' // 'm' | 'cm'
    };
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return base;
      var parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        Object.keys(base).forEach(function (k) {
          if (parsed[k] !== undefined) base[k] = parsed[k];
        });
      }
    } catch (e) {}
    return base;
  }

  function saveState(st) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(st)); } catch (e) {}
  }

  function calcDof(sensorId, focalMm, aperture, distanceM) {
    var sensor = M.getSensor(sensorId);
    var c = sensor.coc; // mm
    var f = Math.max(1, Number(focalMm) || 35);
    var N = Math.max(0.7, Number(aperture) || 2.8);
    var s = Math.max(f / 1000 + 0.05, Number(distanceM) || 3.0) * 1000; // mm

    // 超焦距 H = f^2 / (N * c) + f (mm)
    var H = (f * f) / (N * c) + f;
    // 最近清晰点 Dn = s * (H - f) / (H + s - 2f)
    var nearMm = (s * (H - f)) / (H + s - 2 * f);
    // 最远清晰点 Df = s * (H - f) / (H - s) (当 s >= H 时为无穷远)
    var isInf = s >= H - 0.001;
    var farMm = isInf ? Infinity : (s * (H - f)) / (H - s);

    var frontMm = Math.max(0, s - nearMm);
    var backMm = isInf ? Infinity : Math.max(0, farMm - s);
    var totalMm = isInf ? Infinity : Math.max(0, farMm - nearMm);

    var frontPct = isInf ? 0 : (totalMm > 0 ? (frontMm / totalMm) * 100 : 50);
    var backPct = isInf ? 100 : (100 - frontPct);

    return {
      sensor: sensor,
      hyperfocalM: H / 1000,
      nearM: nearMm / 1000,
      farM: isInf ? Infinity : farMm / 1000,
      frontM: frontMm / 1000,
      backM: isInf ? Infinity : backMm / 1000,
      totalM: isInf ? Infinity : totalMm / 1000,
      isInf: isInf,
      frontPct: frontPct,
      backPct: backPct,
      hyperfocalNearM: (H / 2) / 1000
    };
  }

  function formatDist(meters) {
    if (!isFinite(meters)) return '∞ (无穷远)';
    if (meters < 0.01) return (meters * 1000).toFixed(1) + ' mm';
    if (meters < 1) return (meters * 100).toFixed(1) + ' cm';
    if (meters < 10) return meters.toFixed(2) + ' m';
    if (meters < 100) return meters.toFixed(1) + ' m';
    return Math.round(meters) + ' m';
  }

  function getDofAdvice(res, distanceM) {
    if (res.isInf) {
      return {
        tag: '已进入泛焦状态',
        text: '当前对焦距离已达到或超过超焦距（' + formatDist(res.hyperfocalM) + '），从 ' + formatDist(res.nearM) + ' 到无穷远均可保持清晰，非常适合风光大场景与街头盲拍。'
      };
    }
    if (res.totalM < 0.08) {
      return {
        tag: '极浅景深提醒',
        text: '清晰范围不足 8 cm，人物轻微前后晃动或余弦误差就可能脱焦。建议开启眼部追焦、连拍或适当收缩 1–2 档光圈。'
      };
    }
    if (res.totalM < 0.6) {
      return {
        tag: '人像虚化区间',
        text: '前景深 ' + formatDist(res.frontM) + '、后景深 ' + formatDist(res.backM) + '，可兼顾主体清晰与柔和背景虚化。拍摄双人合照时建议再收小 1 档光圈。'
      };
    }
    if (distanceM < res.hyperfocalM && distanceM > res.hyperfocalM * 0.65) {
      return {
        tag: '接近超焦距',
        text: '再向远处推进至 ' + formatDist(res.hyperfocalM) + ' 即可让远景延伸至无穷远，同时最近清晰点可覆盖至 ' + formatDist(res.hyperfocalNearM) + '。'
      };
    }
    return {
      tag: '中等清晰景深',
      text: '清晰范围覆盖 ' + formatDist(res.nearM) + ' 至 ' + formatDist(res.farM) + '，适合环境人像、建筑与日常纪实。'
    };
  }

  function render(mount, ctx) {
    var state = loadState();

    mount.innerHTML =
      '<div class="page-header">' +
        '<div>' +
          '<div class="page-title-row">' +
            '<button type="button" class="back-home-btn" id="btnBackHome">← 返回主页</button>' +
            '<h1 class="page-title">景深与超焦距计算器（DOF）</h1>' +
          '</div>' +
          '<p class="page-subtitle">根据画幅、焦距、光圈与对焦距离，实时计算前后景深边界、超焦距并可视化展示清晰范围。</p>' +
        '</div>' +
        '<div class="segmented" id="dofUnitSwitch">' +
          '<button type="button" data-unit="m">米 (m)</button>' +
          '<button type="button" data-unit="cm">厘米 (cm)</button>' +
        '</div>' +
      '</div>' +

      '<div class="tool-grid">' +
        '<div class="tool-col">' +
          '<section class="card">' +
            '<div class="card-header">' +
              '<div class="card-title-group">' +
                '<span class="step-tag">01</span>' +
                '<h2 class="card-title">画幅与镜头参数</h2>' +
              '</div>' +
              '<span class="card-meta" id="dofCocMeta">弥散圆 CoC 0.029 mm</span>' +
            '</div>' +

            '<div class="form-grid">' +
              '<div class="field-group">' +
                '<label for="dofSensorSel">传感器画幅</label>' +
                '<select id="dofSensorSel" class="select-input">' +
                  M.SENSORS.map(function (s) {
                    return '<option value="' + s.id + '">' + s.name + '</option>';
                  }).join('') +
                '</select>' +
              '</div>' +
              '<div class="field-group">' +
                '<label for="dofApertureSel">拍摄光圈</label>' +
                '<select id="dofApertureSel" class="select-input num">' +
                  M.APERTURES.map(function (a) {
                    return '<option value="' + a + '">f/' + a + '</option>';
                  }).join('') +
                '</select>' +
              '</div>' +
            '</div>' +

            '<div class="field-group" style="margin-top:14px;">' +
              '<label for="dofFocalSlider"><span>镜头实际焦距</span><span class="field-val-badge num" id="dofFocalVal">35 mm</span></label>' +
              '<div class="range-wrap">' +
                '<input type="range" class="dial-slider" id="dofFocalSlider" min="10" max="400" step="1" />' +
                '<div class="dial-ticks"><span>10mm</span><span>35mm</span><span>85mm</span><span>200mm</span><span>400mm</span></div>' +
              '</div>' +
            '</div>' +
            '<div class="chip-grid" id="dofFocalChips">' +
              QUICK_FOCALS.map(function (f) {
                return '<button type="button" class="chip-btn" data-focal="' + f + '">' + f + 'mm</button>';
              }).join('') +
            '</div>' +
          '</section>' +

          '<section class="card">' +
            '<div class="card-header">' +
              '<div class="card-title-group">' +
                '<span class="step-tag">02</span>' +
                '<h2 class="card-title">对焦距离</h2>' +
              '</div>' +
              '<button type="button" class="btn btn-sm" id="btnSetHyperfocal">一键设为超焦距</button>' +
            '</div>' +

            '<div class="form-grid">' +
              '<div class="field-group">' +
                '<label for="dofDistInput"><span>输入对焦距离</span><span class="field-val-badge" id="dofUnitLabel">米 (m)</span></label>' +
                '<input type="number" class="text-input num" id="dofDistInput" min="0.1" step="0.1" />' +
              '</div>' +
              '<div class="field-group">' +
                '<label for="dofDistSlider"><span>快速微调</span><span class="field-val-badge num" id="dofDistVal">3.00 m</span></label>' +
                '<div class="range-wrap" style="padding-top:10px;">' +
                  '<input type="range" class="dial-slider" id="dofDistSlider" min="0.3" max="50" step="0.1" />' +
                '</div>' +
              '</div>' +
            '</div>' +

            '<div class="chip-grid" id="dofDistChips">' +
              [0.5, 1, 2, 3, 5, 10, 20, 50].map(function (d) {
                return '<button type="button" class="chip-btn" data-dist="' + d + '">' + (d < 1 ? (d * 100) + 'cm' : d + 'm') + '</button>';
              }).join('') +
            '</div>' +
          '</section>' +
        '</div>' +

        '<div class="tool-col">' +
          '<section class="card result-hero-card">' +
            '<div class="hero-eyebrow">' +
              '<span>总清晰景深范围</span>' +
              '<span class="ev-chip ok" id="dofStatusChip">常规景深</span>' +
            '</div>' +
            '<div class="hero-speed" id="dofHeroTotal">1.35 m</div>' +
            '<div class="hero-secondary" id="dofHeroRange"></div>' +

            '<div class="metric-strip">' +
              '<div class="metric-cell">' +
                '<span class="metric-label">最近清晰点</span>' +
                '<span class="metric-val" id="dofNearVal">—</span>' +
              '</div>' +
              '<div class="metric-cell">' +
                '<span class="metric-label">最远清晰点</span>' +
                '<span class="metric-val" id="dofFarVal">—</span>' +
              '</div>' +
              '<div class="metric-cell">' +
                '<span class="metric-label">超焦距 H</span>' +
                '<span class="metric-val" id="dofHyperVal">—</span>' +
              '</div>' +
            '</div>' +

            '<div class="metric-strip-2">' +
              '<div class="metric-cell">' +
                '<span class="metric-label">前景深（对焦点前）</span>' +
                '<span class="metric-val" id="dofFrontVal">—</span>' +
              '</div>' +
              '<div class="metric-cell">' +
                '<span class="metric-label">后景深（对焦点后）</span>' +
                '<span class="metric-val" id="dofBackVal">—</span>' +
              '</div>' +
            '</div>' +

            '<div class="scene-tip" id="dofAdviceBox"></div>' +

            '<div class="result-actions">' +
              '<button type="button" class="btn btn-primary" id="btnCopyDof">复制景深参数</button>' +
            '</div>' +

            '<div class="visual-stage" id="dofVisualStage" aria-label="景深距离可视化图"></div>' +
          '</section>' +
        '</div>' +
      '</div>';

    var $ = function (id) { return mount.querySelector('#' + id); };
    var sensorSel = $('dofSensorSel');
    var apertureSel = $('dofApertureSel');
    var focalSlider = $('dofFocalSlider');
    var focalVal = $('dofFocalVal');
    var distInput = $('dofDistInput');
    var distSlider = $('dofDistSlider');
    var distVal = $('dofDistVal');
    var unitLabel = $('dofUnitLabel');
    var cocMeta = $('dofCocMeta');

    function renderVisualSvg(res, distM) {
      var maxScale = res.isInf
        ? Math.max(distM * 2, res.hyperfocalM * 1.6, 5)
        : Math.max(res.farM * 1.25, res.hyperfocalM * 1.15, distM * 1.8, 2);

      var toX = function (m) {
        if (!isFinite(m)) return 366;
        return 34 + Math.min(1, Math.max(0, m / maxScale)) * 332;
      };

      var xNear = toX(res.nearM);
      var xFocus = toX(distM);
      var xFar = toX(res.farM);
      var xHyper = toX(res.hyperfocalM);

      $('dofVisualStage').innerHTML =
        '<svg viewBox="0 0 400 112" role="img" aria-label="景深可视化标尺">' +
          '<line x1="34" y1="56" x2="366" y2="56" stroke="var(--border-strong)" stroke-width="4" stroke-linecap="round" />' +
          '<rect x="' + xNear.toFixed(1) + '" y="46" width="' + Math.max(4, xFar - xNear).toFixed(1) + '" height="20" rx="5" fill="var(--accent-soft)" stroke="var(--accent)" stroke-width="1.5" />' +
          '<circle cx="20" cy="56" r="8" fill="var(--surface-2)" stroke="var(--text-secondary)" stroke-width="1.6" />' +
          '<circle cx="20" cy="56" r="2.5" fill="var(--accent)" />' +
          '<text x="20" y="84" text-anchor="middle" fill="var(--text-muted)" font-size="10">相机</text>' +
          '<line x1="' + xFocus.toFixed(1) + '" y1="30" x2="' + xFocus.toFixed(1) + '" y2="76" stroke="var(--text)" stroke-width="2" />' +
          '<circle cx="' + xFocus.toFixed(1) + '" cy="56" r="4.5" fill="var(--accent)" />' +
          '<text x="' + xFocus.toFixed(1) + '" y="22" text-anchor="middle" fill="var(--text)" font-size="10.5" font-weight="600">对焦点 ' + formatDist(distM) + '</text>' +
          (xHyper <= 366 ? (
            '<line x1="' + xHyper.toFixed(1) + '" y1="70" x2="' + xHyper.toFixed(1) + '" y2="86" stroke="var(--info)" stroke-width="1.5" stroke-dasharray="3 2" />' +
            '<text x="' + Math.min(358, Math.max(54, xHyper)).toFixed(1) + '" y="99" text-anchor="middle" fill="var(--info)" font-size="10">超焦距 ' + formatDist(res.hyperfocalM) + '</text>'
          ) : '') +
          '<text x="' + Math.max(46, Math.min(xNear, xFocus - 28)).toFixed(1) + '" y="40" text-anchor="middle" fill="var(--text-secondary)" font-size="9.5">' + formatDist(res.nearM) + '</text>' +
          '<text x="' + Math.min(362, Math.max(xFar, xFocus + 28)).toFixed(1) + '" y="40" text-anchor="middle" fill="var(--text-secondary)" font-size="9.5">' + (res.isInf ? '∞' : formatDist(res.farM)) + '</text>' +
        '</svg>';
    }

    function sync() {
      sensorSel.value = state.sensorId;
      apertureSel.value = String(state.aperture);
      focalSlider.value = String(state.focalMm);
      focalVal.textContent = state.focalMm + ' mm';

      mount.querySelectorAll('#dofUnitSwitch button').forEach(function (b) {
        b.classList.toggle('active', b.getAttribute('data-unit') === state.unit);
      });
      mount.querySelectorAll('#dofFocalChips button').forEach(function (b) {
        b.classList.toggle('active', Number(b.getAttribute('data-focal')) === Number(state.focalMm));
      });
      mount.querySelectorAll('#dofDistChips button').forEach(function (b) {
        b.classList.toggle('active', Math.abs(Number(b.getAttribute('data-dist')) - Number(state.distanceM)) < 0.01);
      });

      unitLabel.textContent = state.unit === 'cm' ? '厘米 (cm)' : '米 (m)';
      distInput.value = state.unit === 'cm'
        ? String(Math.round(state.distanceM * 100))
        : String(Math.round(state.distanceM * 100) / 100);
      distSlider.value = String(Math.min(50, Math.max(0.3, state.distanceM)));
      distVal.textContent = formatDist(state.distanceM);

      var res = calcDof(state.sensorId, state.focalMm, state.aperture, state.distanceM);
      cocMeta.textContent = '弥散圆 CoC ' + res.sensor.coc.toFixed(3) + ' mm';

      $('dofHeroTotal').textContent = res.isInf ? '∞ (泛焦)' : formatDist(res.totalM);
      $('dofStatusChip').className = 'ev-chip ' + (res.isInf ? 'ok' : (res.totalM < 0.15 ? 'warn' : 'info'));
      $('dofStatusChip').textContent = res.isInf ? '无穷远泛焦' : (res.totalM < 0.15 ? '极浅景深' : '常规景深');
      $('dofHeroRange').innerHTML =
        '<span>清晰区间：<strong>' + formatDist(res.nearM) + ' → ' + formatDist(res.farM) + '</strong></span>' +
        '<span>对焦超焦距起清点：<strong>' + formatDist(res.hyperfocalNearM) + '</strong></span>';

      $('dofNearVal').textContent = formatDist(res.nearM);
      $('dofFarVal').textContent = res.isInf ? '∞' : formatDist(res.farM);
      $('dofHyperVal').textContent = formatDist(res.hyperfocalM);
      $('dofFrontVal').textContent = formatDist(res.frontM) + (res.isInf ? '' : ' (' + Math.round(res.frontPct) + '%)');
      $('dofBackVal').textContent = res.isInf ? '∞ (无穷远)' : formatDist(res.backM) + ' (' + Math.round(res.backPct) + '%)';

      var advice = getDofAdvice(res, state.distanceM);
      $('dofAdviceBox').innerHTML = '<strong>' + advice.tag + '：</strong>' + advice.text;

      renderVisualSvg(res, state.distanceM);
    }

    $('btnBackHome').addEventListener('click', function () { ctx.navigate('home'); });

    $('dofUnitSwitch').addEventListener('click', function (ev) {
      var btn = ev.target.closest('button[data-unit]');
      if (!btn) return;
      state.unit = btn.getAttribute('data-unit');
      saveState(state);
      sync();
    });

    sensorSel.addEventListener('change', function () {
      state.sensorId = sensorSel.value;
      saveState(state);
      sync();
    });

    apertureSel.addEventListener('change', function () {
      state.aperture = Number(apertureSel.value);
      saveState(state);
      sync();
    });

    focalSlider.addEventListener('input', function () {
      state.focalMm = Number(focalSlider.value);
      saveState(state);
      sync();
    });

    $('dofFocalChips').addEventListener('click', function (ev) {
      var btn = ev.target.closest('button[data-focal]');
      if (!btn) return;
      state.focalMm = Number(btn.getAttribute('data-focal'));
      saveState(state);
      sync();
    });

    distInput.addEventListener('input', function () {
      var v = Number(distInput.value);
      if (v > 0) {
        state.distanceM = state.unit === 'cm' ? v / 100 : v;
        saveState(state);
        sync();
      }
    });

    distSlider.addEventListener('input', function () {
      state.distanceM = Number(distSlider.value);
      saveState(state);
      sync();
    });

    $('dofDistChips').addEventListener('click', function (ev) {
      var btn = ev.target.closest('button[data-dist]');
      if (!btn) return;
      state.distanceM = Number(btn.getAttribute('data-dist'));
      saveState(state);
      sync();
    });

    $('btnSetHyperfocal').addEventListener('click', function () {
      var res = calcDof(state.sensorId, state.focalMm, state.aperture, state.distanceM);
      state.distanceM = Math.ceil(res.hyperfocalM * 100) / 100;
      saveState(state);
      ctx.toast('已将对焦距离设为超焦距：' + formatDist(state.distanceM));
      sync();
    });

    $('btnCopyDof').addEventListener('click', function () {
      var res = calcDof(state.sensorId, state.focalMm, state.aperture, state.distanceM);
      var txt = [
        '景深计算',
        res.sensor.shortName + ' · ' + state.focalMm + 'mm · f/' + state.aperture + ' · 对焦 ' + formatDist(state.distanceM),
        '景深：' + (res.isInf ? '∞' : formatDist(res.totalM)) + ' (' + formatDist(res.nearM) + ' ~ ' + formatDist(res.farM) + ')',
        '超焦距：' + formatDist(res.hyperfocalM)
      ].join(' | ');
      ctx.copy(txt, '已复制景深与超焦距参数');
    });

    sync();
  }

  root.PhotoToolbox.registerTool({
    id: 'dof',
    name: '景深与超焦距',
    shortDesc: '景深范围 · 超焦距图解',
    category: '光学构图',
    homeDesc: '选择传感器画幅、焦距、光圈与对焦距离，精确计算前后景深、超焦距，并以可视化标尺直观展示清晰区域。',
    highlights: '8 种画幅 · 一键超焦距 · 可视化标尺',
    icon: '◎',
    group: 'ready',
    render: render
  });
})(window);
