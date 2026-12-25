/* ==========================================================================
   光影工具箱 · 等效焦距 / 视角 / 等效光圈换算器
   ========================================================================== */
(function (root) {
  'use strict';

  var M = root.ExposureMath;
  var STORAGE_KEY = 'phototoolbox.equiv.state.v1';
  var QUICK_FOCALS = [14, 23, 28, 35, 50, 56, 85, 135, 200];

  function loadState() {
    var base = {
      sourceId: 'apsc',
      targetId: 'ff',
      focalMm: 35,
      aperture: 1.8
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

  function fovDeg(dimMm, focalMm) {
    return (2 * Math.atan(dimMm / (2 * focalMm)) * 180) / Math.PI;
  }

  function calcEquiv(st) {
    var src = M.getSensor(st.sourceId);
    var tgt = M.getSensor(st.targetId);
    var f = Math.max(4, Number(st.focalMm) || 35);
    var N = Math.max(0.7, Number(st.aperture) || 1.8);

    // 相对裁切倍率 = src.crop / tgt.crop
    var ratio = src.crop / tgt.crop;
    var equivTargetFocal = f * ratio;
    var equivTargetAperture = N * ratio;

    var equivFfFocal = f * src.crop;
    var equivFfAperture = N * src.crop;

    var diagSrc = Math.sqrt(src.width * src.width + src.height * src.height);
    var hFov = fovDeg(src.width, f);
    var vFov = fovDeg(src.height, f);
    var dFov = fovDeg(diagSrc, f);

    return {
      src: src,
      tgt: tgt,
      ratio: ratio,
      equivTargetFocal: equivTargetFocal,
      equivTargetAperture: equivTargetAperture,
      equivFfFocal: equivFfFocal,
      equivFfAperture: equivFfAperture,
      hFov: hFov,
      vFov: vFov,
      dFov: dFov
    };
  }

  function fmtFocal(v) {
    return (v >= 100 ? Math.round(v) : Math.round(v * 10) / 10) + ' mm';
  }

  function fmtAp(v) {
    return 'f/' + (v >= 10 ? v.toFixed(1) : v.toFixed(2).replace(/0$/, '').replace(/\.$/, ''));
  }

  function render(mount, ctx) {
    var state = loadState();

    mount.innerHTML =
      '<div class="page-header">' +
        '<div>' +
          '<div class="page-title-row">' +
            '<button type="button" class="back-home-btn" id="btnBackHome">← 返回主页</button>' +
            '<h1 class="page-title">等效焦距 / 视角 / 等效光圈换算</h1>' +
          '</div>' +
          '<p class="page-subtitle">在全画幅、中画幅、APS-C、M43、1 英寸与手机画幅之间一键换算等效焦距、视角与虚化等效光圈，并可视化对比取景框。</p>' +
        '</div>' +
      '</div>' +

      '<div class="tool-grid">' +
        '<div class="tool-col">' +
          '<section class="card">' +
            '<div class="card-header">' +
              '<div class="card-title-group">' +
                '<span class="step-tag">01</span>' +
                '<h2 class="card-title">选择画幅与镜头参数</h2>' +
              '</div>' +
              '<button type="button" class="btn btn-sm" id="btnSwapSensors">互换画幅 ⇄</button>' +
            '</div>' +

            '<div class="form-grid">' +
              '<div class="field-group">' +
                '<label for="eqSrcSel">当前使用画幅</label>' +
                '<select id="eqSrcSel" class="select-input">' +
                  M.SENSORS.map(function (s) {
                    return '<option value="' + s.id + '">' + s.name + '</option>';
                  }).join('') +
                '</select>' +
              '</div>' +
              '<div class="field-group">' +
                '<label for="eqTgtSel">换算目标画幅</label>' +
                '<select id="eqTgtSel" class="select-input">' +
                  M.SENSORS.map(function (s) {
                    return '<option value="' + s.id + '">' + s.name + '</option>';
                  }).join('') +
                '</select>' +
              '</div>' +
            '</div>' +

            '<div class="form-grid" style="margin-top:12px;">' +
              '<div class="field-group">' +
                '<label for="eqFocalInput">镜头实际焦距（mm）</label>' +
                '<input type="number" class="text-input num" id="eqFocalInput" min="4" max="800" step="1" />' +
              '</div>' +
              '<div class="field-group">' +
                '<label for="eqApSel">镜头实际光圈</label>' +
                '<select id="eqApSel" class="select-input num">' +
                  M.APERTURES.map(function (a) {
                    return '<option value="' + a + '">f/' + a + '</option>';
                  }).join('') +
                '</select>' +
              '</div>' +
            '</div>' +

            '<div class="range-wrap" style="margin-top:8px;">' +
              '<input type="range" class="dial-slider" id="eqFocalSlider" min="8" max="300" step="1" />' +
              '<div class="dial-ticks"><span>8mm</span><span>24mm</span><span>50mm</span><span>135mm</span><span>300mm</span></div>' +
            '</div>' +

            '<div class="chip-grid" id="eqFocalChips">' +
              QUICK_FOCALS.map(function (f) {
                return '<button type="button" class="chip-btn" data-focal="' + f + '">' + f + 'mm</button>';
              }).join('') +
            '</div>' +
          '</section>' +

          '<section class="card">' +
            '<div class="card-header">' +
              '<div class="card-title-group">' +
                '<span class="step-tag">02</span>' +
                '<h2 class="card-title">同焦距下视野框对比</h2>' +
              '</div>' +
              '<span class="card-meta" id="eqFrameMeta">相同物理焦距下的取景范围差异</span>' +
            '</div>' +
            '<div class="visual-stage" id="eqVisualStage" style="margin-top:0;"></div>' +
          '</section>' +
        '</div>' +

        '<div class="tool-col">' +
          '<section class="card result-hero-card">' +
            '<div class="hero-eyebrow">' +
              '<span id="eqHeroLabel">等效全画幅参数</span>' +
              '<span class="ev-chip ok" id="eqRatioChip">1.53× 裁切</span>' +
            '</div>' +
            '<div class="hero-speed" id="eqHeroVal">53.6 mm</div>' +
            '<div class="hero-secondary" id="eqHeroSub"></div>' +

            '<div class="metric-strip">' +
              '<div class="metric-cell">' +
                '<span class="metric-label">水平视角</span>' +
                '<span class="metric-val" id="eqHFov">—</span>' +
              '</div>' +
              '<div class="metric-cell">' +
                '<span class="metric-label">垂直视角</span>' +
                '<span class="metric-val" id="eqVFov">—</span>' +
              '</div>' +
              '<div class="metric-cell">' +
                '<span class="metric-label">对角视角</span>' +
                '<span class="metric-val" id="eqDFov">—</span>' +
              '</div>' +
            '</div>' +

            '<div class="scene-tip" id="eqAdviceBox"></div>' +

            '<div class="result-actions">' +
              '<button type="button" class="btn btn-primary" id="btnCopyEq">复制换算结果</button>' +
            '</div>' +
          '</section>' +
        '</div>' +
      '</div>' +

      '<section class="card" style="margin-top:18px;">' +
        '<div class="card-header">' +
          '<div class="card-title-group">' +
            '<span class="step-tag">REF</span>' +
            '<h2 class="card-title">全画幅及主流画幅横向对照表</h2>' +
          '</div>' +
          '<span class="card-meta">按当前镜头实际焦距与光圈横向对比各画幅等效表现</span>' +
        '</div>' +
        '<div id="eqTableWrap"></div>' +
      '</section>';

    var $ = function (id) { return mount.querySelector('#' + id); };
    var srcSel = $('eqSrcSel');
    var tgtSel = $('eqTgtSel');
    var focalInput = $('eqFocalInput');
    var focalSlider = $('eqFocalSlider');
    var apSel = $('eqApSel');

    function renderFrameSvg(res) {
      var maxW = Math.max(res.src.width, res.tgt.width);
      var maxH = Math.max(res.src.height, res.tgt.height);
      var scale = Math.min(280 / maxW, 160 / maxH);

      var sw = res.src.width * scale;
      var sh = res.src.height * scale;
      var tw = res.tgt.width * scale;
      var th = res.tgt.height * scale;
      var cx = 200;
      var cy = 100;

      // 先画大框，再画小框，保证内框清晰可见
      var srcArea = res.src.width * res.src.height;
      var tgtArea = res.tgt.width * res.tgt.height;
      var outer = srcArea >= tgtArea
        ? { w: sw, h: sh, name: res.src.shortName, color: 'var(--accent)', fill: 'var(--accent-soft)' }
        : { w: tw, h: th, name: res.tgt.shortName, color: 'var(--info)', fill: 'var(--info-soft)' };
      var inner = srcArea >= tgtArea
        ? { w: tw, h: th, name: res.tgt.shortName, color: 'var(--info)', fill: 'var(--info-soft)' }
        : { w: sw, h: sh, name: res.src.shortName, color: 'var(--accent)', fill: 'var(--accent-soft)' };

      $('eqVisualStage').innerHTML =
        '<svg viewBox="0 0 400 205" role="img" aria-label="画幅取景视野框对比">' +
          '<rect x="' + (cx - outer.w / 2).toFixed(1) + '" y="' + (cy - outer.h / 2).toFixed(1) + '" width="' + outer.w.toFixed(1) + '" height="' + outer.h.toFixed(1) + '" rx="4" fill="' + outer.fill + '" stroke="' + outer.color + '" stroke-width="2" />' +
          '<rect x="' + (cx - inner.w / 2).toFixed(1) + '" y="' + (cy - inner.h / 2).toFixed(1) + '" width="' + inner.w.toFixed(1) + '" height="' + inner.h.toFixed(1) + '" rx="4" fill="' + inner.fill + '" stroke="' + inner.color + '" stroke-width="2" stroke-dasharray="5 3" />' +
          '<text x="' + (cx - outer.w / 2 + 6).toFixed(1) + '" y="' + (cy - outer.h / 2 + 15).toFixed(1) + '" fill="' + outer.color + '" font-size="11" font-weight="600">' + outer.name + '</text>' +
          '<text x="' + cx + '" y="' + (cy + 4) + '" text-anchor="middle" fill="' + inner.color + '" font-size="11.5" font-weight="700">' + inner.name + '</text>' +
          '<text x="200" y="196" text-anchor="middle" fill="var(--text-muted)" font-size="10.5">橙框：当前画幅（' + res.src.width + '×' + res.src.height + 'mm） · 蓝框：目标画幅（' + res.tgt.width + '×' + res.tgt.height + 'mm）</text>' +
        '</svg>';
    }

    function renderTable(res) {
      var html = '<div class="table-wrap"><table class="ref-table"><thead><tr>' +
        '<th>画幅</th><th>传感器尺寸</th><th>裁切系数</th><th>装上 ' + state.focalMm + 'mm 等效全幅</th><th>等效虚化光圈</th><th>对角视角</th>' +
        '</tr></thead><tbody>';

      M.SENSORS.forEach(function (s) {
        var isSrc = s.id === state.sourceId;
        var diag = Math.sqrt(s.width * s.width + s.height * s.height);
        var eqF = state.focalMm * s.crop;
        var eqN = state.aperture * s.crop;
        var df = fovDeg(diag, state.focalMm);
        html +=
          '<tr class="' + (isSrc ? 'is-active' : '') + '">' +
            '<td>' + s.shortName + (isSrc ? '（当前）' : '') + '</td>' +
            '<td>' + s.width + ' × ' + s.height + ' mm</td>' +
            '<td>' + s.crop.toFixed(2) + '×</td>' +
            '<td class="' + (isSrc ? 'is-highlight' : '') + '">' + fmtFocal(eqF) + '</td>' +
            '<td>' + fmtAp(eqN) + '</td>' +
            '<td>' + df.toFixed(1) + '°</td>' +
          '</tr>';
      });

      html += '</tbody></table></div>';
      $('eqTableWrap').innerHTML = html;
    }

    function sync() {
      srcSel.value = state.sourceId;
      tgtSel.value = state.targetId;
      focalInput.value = String(state.focalMm);
      focalSlider.value = String(Math.min(300, Math.max(8, state.focalMm)));
      apSel.value = String(state.aperture);

      mount.querySelectorAll('#eqFocalChips button').forEach(function (b) {
        b.classList.toggle('active', Number(b.getAttribute('data-focal')) === Number(state.focalMm));
      });

      var res = calcEquiv(state);
      $('eqHeroLabel').textContent = '等效 ' + res.tgt.shortName + ' 焦距';
      $('eqRatioChip').textContent = res.ratio.toFixed(2) + '× 换算倍率';
      $('eqHeroVal').textContent = fmtFocal(res.equivTargetFocal);
      $('eqHeroSub').innerHTML =
        '<span>等效虚化光圈：<strong>' + fmtAp(res.equivTargetAperture) + '</strong></span>' +
        '<span>等效全画幅：<strong>' + fmtFocal(res.equivFfFocal) + ' · ' + fmtAp(res.equivFfAperture) + '</strong></span>';

      $('eqHFov').textContent = res.hFov.toFixed(1) + '°';
      $('eqVFov').textContent = res.vFov.toFixed(1) + '°';
      $('eqDFov').textContent = res.dFov.toFixed(1) + '°';

      $('eqAdviceBox').innerHTML =
        '<strong>曝光与虚化区分：</strong>等效光圈（' + fmtAp(res.equivTargetAperture) + '）用于对比不同画幅在相同视角下的<strong>背景虚化与总进光量</strong>；实际测光曝光时，快门与 ISO 依然按镜头标称光圈 <strong>f/' + state.aperture + '</strong> 计算。';

      renderFrameSvg(res);
      renderTable(res);
    }

    $('btnBackHome').addEventListener('click', function () { ctx.navigate('home'); });

    $('btnSwapSensors').addEventListener('click', function () {
      var tmp = state.sourceId;
      state.sourceId = state.targetId;
      state.targetId = tmp;
      saveState(state);
      sync();
    });

    srcSel.addEventListener('change', function () { state.sourceId = srcSel.value; saveState(state); sync(); });
    tgtSel.addEventListener('change', function () { state.targetId = tgtSel.value; saveState(state); sync(); });
    apSel.addEventListener('change', function () { state.aperture = Number(apSel.value); saveState(state); sync(); });

    focalInput.addEventListener('input', function () {
      var v = Number(focalInput.value);
      if (v >= 4) { state.focalMm = v; saveState(state); sync(); }
    });

    focalSlider.addEventListener('input', function () {
      state.focalMm = Number(focalSlider.value);
      saveState(state);
      sync();
    });

    $('eqFocalChips').addEventListener('click', function (ev) {
      var btn = ev.target.closest('button[data-focal]');
      if (!btn) return;
      state.focalMm = Number(btn.getAttribute('data-focal'));
      saveState(state);
      sync();
    });

    $('btnCopyEq').addEventListener('click', function () {
      var res = calcEquiv(state);
      var txt = [
        '等效焦距换算',
        res.src.shortName + ' ' + state.focalMm + 'mm f/' + state.aperture,
        '等效 ' + res.tgt.shortName + '：' + fmtFocal(res.equivTargetFocal) + ' ' + fmtAp(res.equivTargetAperture),
        '视角 H/V/D：' + res.hFov.toFixed(1) + '° / ' + res.vFov.toFixed(1) + '° / ' + res.dFov.toFixed(1) + '°'
      ].join(' | ');
      ctx.copy(txt, '已复制等效焦距换算结果');
    });

    sync();
  }

  root.PhotoToolbox.registerTool({
    id: 'equiv',
    name: '等效焦距与视角',
    shortDesc: '画幅裁切 · 等效光圈',
    category: '画幅器材',
    homeDesc: '一键对比全画幅、中画幅、APS-C、M43、1 英寸及手机画幅的等效焦距、水平/对角视角与虚化等效光圈。',
    highlights: '视野框图解 · 8 画幅对比表 · 互换画幅',
    icon: '⬚',
    group: 'ready',
    render: render
  });
})(window);
