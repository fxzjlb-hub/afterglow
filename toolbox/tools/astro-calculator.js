/* ==========================================================================
   光影工具箱 · 星空曝光 500 法则 / NPF 计算器
   ========================================================================== */
(function (root) {
  'use strict';

  var M = root.ExposureMath;
  var STORAGE_KEY = 'phototoolbox.astro.state.v1';
  var ASTRO_FOCALS = [14, 16, 20, 24, 28, 35, 50, 85];
  var ASTRO_APERTURES = [1.2, 1.4, 1.8, 2.0, 2.4, 2.8, 3.5, 4.0, 5.6];

  function loadState() {
    var base = {
      sensorId: 'ff',
      megapixels: 24,
      focalMm: 20,
      aperture: 1.8,
      declinationDeg: 0,
      tolerance: 1, // 1 = 严格星点(k=1), 2 = 实用略宽(k=2)
      trailArcDeg: 30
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

  function calcAstro(st) {
    var sensor = M.getSensor(st.sensorId);
    var mp = Math.max(4, Number(st.megapixels) || sensor.defaultMp || 24);
    var f = Math.max(8, Number(st.focalMm) || 20);
    var N = Math.max(0.95, Number(st.aperture) || 1.8);
    var decDeg = Math.min(80, Math.max(0, Number(st.declinationDeg) || 0));
    var decRad = (decDeg * Math.PI) / 180;
    var k = Number(st.tolerance) === 2 ? 2 : 1;

    // 像元间距 p (µm) = sqrt((W * H) / (MP * 1e6)) * 1000
    var pitchUm = Math.sqrt((sensor.width * sensor.height) / (mp * 1e6)) * 1000;

    // NPF 精确公式
    var npfStrict = (16.856 * N + 0.0997 * f + 13.713 * pitchUm) / (f * Math.cos(decRad));
    var npfTarget = npfStrict * k;

    var equivF = f * sensor.crop;
    var rule500 = 500 / equivF;
    var rule300 = 300 / equivF;
    var nearest = M.findNearestShutter(npfTarget, 'third');

    // 星轨叠拍：地球自转约 15°/小时（360° / 23.9345h ≈ 15.041°/h）
    var trailArc = Math.max(5, Number(st.trailArcDeg) || 30);
    var trailHours = trailArc / 15.041;
    var trailSingleSec = Math.min(30, Math.max(10, Math.round(rule500)));
    var trailFrames = Math.ceil((trailHours * 3600) / (trailSingleSec + 1));

    return {
      sensor: sensor,
      pitchUm: pitchUm,
      equivF: equivF,
      npfStrict: npfStrict,
      npfTarget: npfTarget,
      rule500: rule500,
      rule300: rule300,
      nearest: nearest,
      trailHours: trailHours,
      trailSingleSec: trailSingleSec,
      trailFrames: trailFrames
    };
  }

  function render(mount, ctx) {
    var state = loadState();

    mount.innerHTML =
      '<div class="page-header">' +
        '<div>' +
          '<div class="page-title-row">' +
            '<button type="button" class="back-home-btn" id="btnBackHome">← 返回主页</button>' +
            '<h1 class="page-title">星空曝光 500 法则 / NPF 计算器</h1>' +
          '</div>' +
          '<p class="page-subtitle">结合画幅、有效像素（像元尺寸）、焦距、光圈与天体赤纬，给出不拖线的 NPF 精准快门与星轨叠拍参考。</p>' +
        '</div>' +
        '<div class="segmented" id="astroTolSwitch">' +
          '<button type="button" data-tol="1">严格星点 (NPF×1)</button>' +
          '<button type="button" data-tol="2">实用略宽 (NPF×2)</button>' +
        '</div>' +
      '</div>' +

      '<div class="tool-grid">' +
        '<div class="tool-col">' +
          '<section class="card">' +
            '<div class="card-header">' +
              '<div class="card-title-group">' +
                '<span class="step-tag">01</span>' +
                '<h2 class="card-title">机身与镜头参数</h2>' +
              '</div>' +
              '<span class="card-meta" id="astroPitchMeta">像元间距 5.95 µm</span>' +
            '</div>' +

            '<div class="form-grid">' +
              '<div class="field-group">' +
                '<label for="astroSensorSel">传感器画幅</label>' +
                '<select id="astroSensorSel" class="select-input">' +
                  M.SENSORS.map(function (s) {
                    return '<option value="' + s.id + '">' + s.name + '</option>';
                  }).join('') +
                '</select>' +
              '</div>' +
              '<div class="field-group">' +
                '<label for="astroMpInput">有效像素（万 / MP）</label>' +
                '<input type="number" class="text-input num" id="astroMpInput" min="6" max="150" step="1" />' +
              '</div>' +
            '</div>' +

            '<div class="form-grid" style="margin-top:12px;">' +
              '<div class="field-group">' +
                '<label for="astroApertureSel">拍摄光圈</label>' +
                '<select id="astroApertureSel" class="select-input num">' +
                  ASTRO_APERTURES.map(function (a) {
                    return '<option value="' + a + '">f/' + a + '</option>';
                  }).join('') +
                '</select>' +
              '</div>' +
              '<div class="field-group">' +
                '<label for="astroDecSlider"><span>天体赤纬角 δ</span><span class="field-val-badge num" id="astroDecVal">0°（银心/赤道）</span></label>' +
                '<div class="range-wrap" style="padding-top:10px;">' +
                  '<input type="range" class="dial-slider" id="astroDecSlider" min="0" max="75" step="5" />' +
                '</div>' +
              '</div>' +
            '</div>' +

            '<div class="field-group" style="margin-top:12px;">' +
              '<label for="astroFocalSlider"><span>镜头实际焦距</span><span class="field-val-badge num" id="astroFocalVal">20 mm</span></label>' +
              '<div class="range-wrap">' +
                '<input type="range" class="dial-slider" id="astroFocalSlider" min="10" max="135" step="1" />' +
                '<div class="dial-ticks"><span>10mm</span><span>20mm</span><span>35mm</span><span>85mm</span><span>135mm</span></div>' +
              '</div>' +
            '</div>' +
            '<div class="chip-grid" id="astroFocalChips">' +
              ASTRO_FOCALS.map(function (f) {
                return '<button type="button" class="chip-btn" data-focal="' + f + '">' + f + 'mm</button>';
              }).join('') +
            '</div>' +
          '</section>' +

          '<section class="card">' +
            '<div class="card-header">' +
              '<div class="card-title-group">' +
                '<span class="step-tag">02</span>' +
                '<h2 class="card-title">星轨叠拍时长估算</h2>' +
              '</div>' +
              '<span class="card-meta">地球自转 ≈ 15° / 小时</span>' +
            '</div>' +
            '<div class="field-group">' +
              '<label for="astroTrailSlider"><span>目标星轨圆弧角度</span><span class="field-val-badge num" id="astroTrailVal">30°</span></label>' +
              '<div class="range-wrap">' +
                '<input type="range" class="dial-slider" id="astroTrailSlider" min="10" max="90" step="5" />' +
                '<div class="dial-ticks"><span>10°（微弧）</span><span>30°（常用）</span><span>60°（长弧）</span><span>90°（四分之一圆）</span></div>' +
              '</div>' +
            '</div>' +
            '<div class="metric-strip-2" style="margin-top:8px;margin-bottom:0;">' +
              '<div class="metric-cell">' +
                '<span class="metric-label">需要连续拍摄时长</span>' +
                '<span class="metric-val" id="astroTrailHours">2.0 小时</span>' +
              '</div>' +
              '<div class="metric-cell">' +
                '<span class="metric-label">建议叠拍张数（单张约 <span id="astroTrailSingle">25</span>s）</span>' +
                '<span class="metric-val" id="astroTrailFrames">277 张</span>' +
              '</div>' +
            '</div>' +
          '</section>' +
        '</div>' +

        '<div class="tool-col">' +
          '<section class="card result-hero-card">' +
            '<div class="hero-eyebrow">' +
              '<span>NPF 推荐最长单张快门</span>' +
              '<span class="ev-chip ok" id="astroModeChip">严格星点</span>' +
            '</div>' +
            '<div class="hero-speed" id="astroHeroVal">5.7"</div>' +
            '<div class="hero-secondary" id="astroHeroSub"></div>' +

            '<div class="metric-strip">' +
              '<div class="metric-cell">' +
                '<span class="metric-label">传统 500 法则</span>' +
                '<span class="metric-val" id="astroRule500">25.0"</span>' +
              '</div>' +
              '<div class="metric-cell">' +
                '<span class="metric-label">保守 300 法则</span>' +
                '<span class="metric-val" id="astroRule300">15.0"</span>' +
              '</div>' +
              '<div class="metric-cell">' +
                '<span class="metric-label">等效全幅焦距</span>' +
                '<span class="metric-val" id="astroEquivVal">20 mm</span>' +
              '</div>' +
            '</div>' +

            '<div class="scene-tip" id="astroAdviceBox"></div>' +

            '<div class="result-actions">' +
              '<button type="button" class="btn btn-primary" id="btnCopyAstro">复制星空曝光参数</button>' +
            '</div>' +
          '</section>' +
        '</div>' +
      '</div>';

    var $ = function (id) { return mount.querySelector('#' + id); };
    var sensorSel = $('astroSensorSel');
    var mpInput = $('astroMpInput');
    var apertureSel = $('astroApertureSel');
    var decSlider = $('astroDecSlider');
    var focalSlider = $('astroFocalSlider');
    var trailSlider = $('astroTrailSlider');

    function sync() {
      sensorSel.value = state.sensorId;
      mpInput.value = String(state.megapixels);
      apertureSel.value = String(state.aperture);
      decSlider.value = String(state.declinationDeg);
      focalSlider.value = String(state.focalMm);
      trailSlider.value = String(state.trailArcDeg);

      mount.querySelectorAll('#astroTolSwitch button').forEach(function (b) {
        b.classList.toggle('active', Number(b.getAttribute('data-tol')) === Number(state.tolerance));
      });
      mount.querySelectorAll('#astroFocalChips button').forEach(function (b) {
        b.classList.toggle('active', Number(b.getAttribute('data-focal')) === Number(state.focalMm));
      });

      var decNote = state.declinationDeg === 0 ? '（银心 / 最严苛）' : (state.declinationDeg >= 60 ? '（北天极附近）' : '');
      $('astroDecVal').textContent = state.declinationDeg + '°' + decNote;
      $('astroFocalVal').textContent = state.focalMm + ' mm';
      $('astroTrailVal').textContent = state.trailArcDeg + '°';

      var res = calcAstro(state);
      $('astroPitchMeta').textContent = '估算像元间距 ' + res.pitchUm.toFixed(2) + ' µm';
      $('astroHeroVal').textContent = res.npfTarget.toFixed(1) + '"';
      $('astroModeChip').textContent = state.tolerance === 2 ? '实用略宽 (NPF×2)' : '严格星点 (NPF×1)';
      $('astroModeChip').className = 'ev-chip ' + (state.tolerance === 2 ? 'info' : 'ok');

      $('astroHeroSub').innerHTML =
        '<span>建议机身挡位：<strong>' + (res.nearest.needsBulb ? M.formatShutter(res.npfTarget) : res.nearest.item.label) + '</strong></span>' +
        '<span>严格 NPF：<strong>' + res.npfStrict.toFixed(1) + ' s</strong></span>';

      $('astroRule500').textContent = res.rule500.toFixed(1) + '"';
      $('astroRule300').textContent = res.rule300.toFixed(1) + '"';
      $('astroEquivVal').textContent = Math.round(res.equivF) + ' mm';

      $('astroTrailHours').textContent = res.trailHours.toFixed(1) + ' 小时';
      $('astroTrailSingle').textContent = String(res.trailSingleSec);
      $('astroTrailFrames').textContent = res.trailFrames + ' 张';

      var tip;
      if (state.megapixels >= 40) {
        tip = '<strong>高像素机身提醒：</strong>' + state.megapixels + 'MP 传感器像元仅 ' + res.pitchUm.toFixed(2) + ' µm，传统 500 法则（' + res.rule500.toFixed(1) + '"）放大看会有明显拖线；请优先参考 NPF 结果并适当提高 ISO（如 ISO 3200–6400）或多张堆栈降噪。';
      } else if (res.npfTarget < 5) {
        tip = '<strong>中长焦拍星提醒：</strong>当前焦距下无赤道仪允许曝光不足 5 秒，单张进光量偏少，建议使用赤道仪跟踪或拍摄 20–40 张进行后期星空堆栈。';
      } else {
        tip = '<strong>拍星实用建议：</strong>手动对焦至亮星并放大 10× 调至星点最小，关闭镜头/机身防抖与长曝光降噪，配合 2 秒延时快门避免三脚架微震。';
      }
      $('astroAdviceBox').innerHTML = tip;
    }

    $('btnBackHome').addEventListener('click', function () { ctx.navigate('home'); });

    $('astroTolSwitch').addEventListener('click', function (ev) {
      var btn = ev.target.closest('button[data-tol]');
      if (!btn) return;
      state.tolerance = Number(btn.getAttribute('data-tol'));
      saveState(state);
      sync();
    });

    sensorSel.addEventListener('change', function () {
      state.sensorId = sensorSel.value;
      var s = M.getSensor(state.sensorId);
      state.megapixels = s.defaultMp;
      saveState(state);
      sync();
    });

    mpInput.addEventListener('input', function () {
      var v = Number(mpInput.value);
      if (v >= 4) { state.megapixels = v; saveState(state); sync(); }
    });

    apertureSel.addEventListener('change', function () {
      state.aperture = Number(apertureSel.value);
      saveState(state);
      sync();
    });

    decSlider.addEventListener('input', function () {
      state.declinationDeg = Number(decSlider.value);
      saveState(state);
      sync();
    });

    focalSlider.addEventListener('input', function () {
      state.focalMm = Number(focalSlider.value);
      saveState(state);
      sync();
    });

    $('astroFocalChips').addEventListener('click', function (ev) {
      var btn = ev.target.closest('button[data-focal]');
      if (!btn) return;
      state.focalMm = Number(btn.getAttribute('data-focal'));
      saveState(state);
      sync();
    });

    trailSlider.addEventListener('input', function () {
      state.trailArcDeg = Number(trailSlider.value);
      saveState(state);
      sync();
    });

    $('btnCopyAstro').addEventListener('click', function () {
      var res = calcAstro(state);
      var txt = [
        '星空曝光 NPF',
        res.sensor.shortName + ' ' + state.megapixels + 'MP · ' + state.focalMm + 'mm f/' + state.aperture + ' · 赤纬 ' + state.declinationDeg + '°',
        'NPF 推荐：' + res.npfTarget.toFixed(1) + '"（500法则 ' + res.rule500.toFixed(1) + '"）',
        '星轨 ' + state.trailArcDeg + '° 需约 ' + res.trailHours.toFixed(1) + ' 小时 / ' + res.trailFrames + ' 张'
      ].join(' | ');
      ctx.copy(txt, '已复制星空曝光参数');
    });

    sync();
  }

  root.PhotoToolbox.registerTool({
    id: 'astro',
    name: '星空 NPF / 500 法则',
    shortDesc: '防拖线快门 · 星轨叠拍',
    category: '星空摄影',
    homeDesc: '基于画幅、像素密度、光圈与天体赤纬计算精准 NPF 不拖线快门，对比 500 / 300 法则并估算星轨叠拍张数。',
    highlights: 'NPF 精准算法 · 500 法则 · 星轨估算',
    icon: '✦',
    group: 'ready',
    render: render
  });
})(window);
