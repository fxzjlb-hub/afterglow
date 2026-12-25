/* ==========================================================================
   光影工具箱 · ND 滤镜快门速度计算器
   支持：标准挡位拨盘、自定义输入、滤镜叠加、ND 标称/精确切换、
         光圈/ISO 联动换算、B 门高精度倒计时、对照表、常用组合收藏
   ========================================================================== */
(function (root) {
  'use strict';

  var M = root.ExposureMath;
  var STORAGE_KEY = 'phototoolbox.nd.state.v1';

  var QUICK_SHUTTERS = [
    '1/1000', '1/500', '1/250', '1/125', '1/60',
    '1/30', '1/15', '1/8', '1/4', '0.5"', '1"', '2"', '4"'
  ];

  var DEFAULT_FAVS = [
    { id: 'fav-nd8', name: '溪流 ND8', stack: [{ type: 'catalog', id: 'ND8' }] },
    { id: 'fav-nd64', name: '日落 ND64', stack: [{ type: 'catalog', id: 'ND64' }] },
    { id: 'fav-nd1000', name: '大白天 ND1000', stack: [{ type: 'catalog', id: 'ND1000' }] },
    { id: 'fav-cpl64', name: 'CPL + ND64', stack: [{ type: 'custom', label: 'CPL', customStops: 1.5 }, { type: 'catalog', id: 'ND64' }] }
  ];

  function loadState() {
    var base = {
      stepMode: 'third', // 'third' | 'half' | 'full'
      useExactFactor: false, // false: ND1000=10档; true: log2(1000)=9.966档
      baseSeconds: 1 / 125,
      customBaseText: '',
      stack: [{ type: 'catalog', id: 'ND1000' }],
      compOpen: false,
      baseAperture: 8.0,
      targetAperture: 8.0,
      baseIso: 100,
      targetIso: 100,
      cplStops: 1.5,
      vndStops: 5.0,
      useDelay3s: false,
      useSound: true,
      favorites: DEFAULT_FAVS.slice(),
      tableOpen: true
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
      if (!Array.isArray(base.stack)) base.stack = [{ type: 'catalog', id: 'ND1000' }];
      if (!Array.isArray(base.favorites)) base.favorites = DEFAULT_FAVS.slice();
      if (!(base.baseSeconds > 0)) base.baseSeconds = 1 / 125;
    } catch (e) {}
    return base;
  }

  function saveState(state) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {}
  }

  function resolveFilterInfo(entry, useExactFactor) {
    if (entry.type === 'catalog') {
      var cat = M.ND_CATALOG.find(function (c) { return c.id === entry.id; });
      if (!cat) return null;
      var stops = M.getFilterStops(cat, useExactFactor);
      return {
        label: cat.label,
        stops: stops,
        od: useExactFactor ? Math.log10(cat.nominalFactor).toFixed(2) : cat.od,
        factor: Math.pow(2, stops)
      };
    }
    var customStops = Number(entry.customStops) || 0;
    return {
      label: entry.label || ('ND+' + customStops.toFixed(1)),
      stops: customStops,
      od: (customStops * Math.log10(2)).toFixed(2),
      factor: Math.pow(2, customStops)
    };
  }

  function computeResult(state) {
    var totalFilterStops = 0;
    var resolvedStack = [];
    state.stack.forEach(function (entry, idx) {
      var info = resolveFilterInfo(entry, state.useExactFactor);
      if (info) {
        info.index = idx;
        resolvedStack.push(info);
        totalFilterStops += info.stops;
      }
    });

    var comp = M.calcCompensationStops(
      Number(state.baseAperture) || 8,
      Number(state.targetAperture) || 8,
      Number(state.baseIso) || 100,
      Number(state.targetIso) || 100
    );

    var netStops = totalFilterStops + comp.totalStops;
    var exactSeconds = state.baseSeconds * Math.pow(2, netStops);
    var nearest = M.findNearestShutter(exactSeconds, state.stepMode);
    var factor = Math.pow(2, totalFilterStops);
    var od = totalFilterStops * Math.log10(2);
    var transmissionPct = (100 / factor);

    return {
      resolvedStack: resolvedStack,
      totalFilterStops: totalFilterStops,
      comp: comp,
      netStops: netStops,
      factor: factor,
      od: od,
      transmissionPct: transmissionPct,
      exactSeconds: exactSeconds,
      nearest: nearest,
      scene: M.getSceneSuggestion(exactSeconds)
    };
  }

  function formatTransmission(pct) {
    if (pct >= 10) return pct.toFixed(1) + '%';
    if (pct >= 1) return pct.toFixed(2) + '%';
    if (pct >= 0.01) return pct.toFixed(3) + '%';
    return pct.toExponential(2) + '%';
  }

  function formatEvDelta(ev) {
    var rounded = Math.round(ev * 100) / 100;
    if (Math.abs(rounded) < 0.01) return '完全匹配';
    return (rounded > 0 ? '+' : '') + rounded.toFixed(2) + ' EV';
  }

  function formatStops(val) {
    if (!isFinite(val)) return '0';
    var r = Math.round(val * 100) / 100;
    return Number.isInteger(r) ? String(r) : r.toFixed(Math.abs(r * 10 - Math.round(r * 10)) < 0.01 ? 1 : 2);
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function renderSelectOptions(values, selectedVal, prefix) {
    return values.map(function (v) {
      var label = prefix ? (prefix + (v % 1 === 0 ? v : v)) : String(v);
      var sel = Math.abs(v - selectedVal) < 0.001 ? ' selected' : '';
      return '<option value="' + v + '"' + sel + '>' + label + '</option>';
    }).join('');
  }

  function render(mount, ctx) {
    var state = loadState();

    // 倒计时器运行态（独立于 UI 渲染，避免拖拽滑块时无故重置）
    var timer = {
      phase: 'idle', // 'idle' | 'delay' | 'running' | 'paused' | 'done'
      rafId: null,
      targetSeconds: 8,
      remainingMs: 8000,
      phaseDurationMs: 8000,
      lastTickTs: 0,
      lastBeepWholeSec: null,
      wakeLock: null
    };

    var CIRCUMFERENCE = 2 * Math.PI * 46;

    function releaseWakeLock() {
      if (timer.wakeLock && typeof timer.wakeLock.release === 'function') {
        timer.wakeLock.release().catch(function () {});
      }
      timer.wakeLock = null;
    }

    function requestWakeLock() {
      try {
        if ('wakeLock' in navigator && navigator.wakeLock.request) {
          navigator.wakeLock.request('screen').then(function (lock) {
            timer.wakeLock = lock;
            lock.addEventListener('release', function () {
              timer.wakeLock = null;
            });
          }).catch(function () {});
        }
      } catch (e) {}
    }

    function stopTimerLoop() {
      if (timer.rafId !== null) {
        cancelAnimationFrame(timer.rafId);
        timer.rafId = null;
      }
    }

    function syncTimerTargetFromResult() {
      var res = computeResult(state);
      var sec = Math.max(0.1, res.exactSeconds);
      if (timer.phase === 'idle' || timer.phase === 'done') {
        timer.targetSeconds = sec;
        timer.phaseDurationMs = sec * 1000;
        timer.remainingMs = sec * 1000;
      }
    }

    mount.innerHTML =
      '<div class="page-header">' +
        '<div>' +
          '<div class="page-title-row">' +
            '<button type="button" class="back-home-btn" id="btnBackHome">← 返回主页</button>' +
            '<h1 class="page-title">ND 滤镜快门速度计算器</h1>' +
          '</div>' +
          '<p class="page-subtitle">支持多片滤镜叠加、1/3 · 1/2 · 整档相机挡位匹配、光圈/ISO 联动换算与高精度 B 门倒计时。</p>' +
        '</div>' +
        '<div class="segmented" id="stepModeSwitch" title="选择相机快门步进精度">' +
          '<button type="button" data-step="third">1/3 档</button>' +
          '<button type="button" data-step="half">1/2 档</button>' +
          '<button type="button" data-step="full">整档</button>' +
        '</div>' +
      '</div>' +

      '<div class="nd-grid">' +
        // 左列：输入与控制
        '<div class="nd-left-col">' +

          // 步骤 1：基准快门
          '<section class="card">' +
            '<div class="card-header">' +
              '<div class="card-title-group">' +
                '<span class="step-tag">01</span>' +
                '<h2 class="card-title">未装滤镜时的基准快门</h2>' +
              '</div>' +
              '<span class="card-meta">无滤镜测光读数</span>' +
            '</div>' +

            '<div class="shutter-dial-row">' +
              '<button type="button" class="dial-step-btn" id="btnShutterFaster" title="快一档（向左）" aria-label="加快快门一档">−</button>' +
              '<div class="shutter-readout-box">' +
                '<span class="shutter-current-value" id="baseShutterDisplay">1/125"</span>' +
                '<span class="shutter-current-sub" id="baseShutterExact">0.0080 s</span>' +
              '</div>' +
              '<button type="button" class="dial-step-btn" id="btnShutterSlower" title="慢一档（向右）" aria-label="减慢快门一档">+</button>' +
            '</div>' +

            '<div class="range-wrap">' +
              '<input type="range" class="dial-slider" id="baseShutterSlider" min="0" max="54" step="1" aria-label="基准快门速度滑块" />' +
              '<div class="dial-ticks"><span>1/8000</span><span>1/500</span><span>1/30</span><span>1/2</span><span>4"</span><span>30"</span></div>' +
            '</div>' +

            '<div class="chip-grid" id="quickShutterChips"></div>' +

            '<div class="custom-input-row">' +
              '<label for="customBaseInput">自定义快门：</label>' +
              '<input type="text" class="text-input mono compact" id="customBaseInput" placeholder="1/320 · 0.4 · 15s" />' +
              '<button type="button" class="btn btn-sm" id="btnApplyCustomBase">应用</button>' +
              '<span class="card-meta">支持分数、小数秒或 1m20s</span>' +
            '</div>' +
          '</section>' +

          // 步骤 2：ND 滤镜选择与叠加
          '<section class="card">' +
            '<div class="card-header">' +
              '<div class="card-title-group">' +
                '<span class="step-tag">02</span>' +
                '<h2 class="card-title">选择或叠加 ND 滤镜</h2>' +
              '</div>' +
              '<div class="segmented" id="ndModeSwitch" title="ND1000 等商业命名采用 10 档还是 log2(1000)≈9.97 档">' +
                '<button type="button" data-exact="false">标称档位</button>' +
                '<button type="button" data-exact="true">光学标值</button>' +
              '</div>' +
            '</div>' +

            '<div class="filter-grid" id="ndCatalogGrid"></div>' +

            '<div class="filter-stack-bar" id="filterStackBar" aria-label="当前已叠加滤镜"></div>' +

            '<div class="inline-add-row">' +
              '<label>快速叠加 <strong>CPL 偏振镜</strong>：</label>' +
              '<input type="range" class="dial-slider" id="cplStopsInput" min="1" max="2" step="0.1" style="width:104px;" />' +
              '<span class="mono" id="cplStopsLabel">1.5 档</span>' +
              '<button type="button" class="btn btn-sm" id="btnAddCpl">+ 叠加 CPL</button>' +
            '</div>' +

            '<div class="inline-add-row">' +
              '<label>自定义 / <strong>可变 ND (VND)</strong>：</label>' +
              '<input type="range" class="dial-slider" id="vndStopsInput" min="0.5" max="16" step="0.5" style="width:104px;" />' +
              '<span class="mono" id="vndStopsLabel">5.0 档</span>' +
              '<button type="button" class="btn btn-sm" id="btnAddVnd">+ 叠加档数</button>' +
              '<button type="button" class="btn btn-ghost btn-sm" id="btnClearStack" style="margin-left:auto;">清空滤镜</button>' +
            '</div>' +

            '<div class="preset-row" id="favoritesRow"></div>' +
          '</section>' +

          // 步骤 3（可选折叠）：联动光圈 / ISO 换算
          '<section class="card" id="compCard">' +
            '<button type="button" class="collapse-toggle" id="btnToggleComp">' +
              '<div class="card-title-group">' +
                '<span class="step-tag">03</span>' +
                '<h2 class="card-title">联动光圈 / ISO 换算（可选）</h2>' +
                '<span class="ev-chip info" id="compBadge" style="display:none;">0 EV</span>' +
              '</div>' +
              '<span class="collapse-arrow">▸</span>' +
            '</button>' +
            '<div class="collapse-body">' +
              '<div class="comp-grid">' +
                '<div class="comp-box">' +
                  '<div class="comp-box-title">测光基准参数（取景/对焦）</div>' +
                  '<div class="field-pair">' +
                    '<div class="field-group">' +
                      '<label for="baseApertureSel">基准光圈</label>' +
                      '<select id="baseApertureSel" class="select-input mono">' + renderSelectOptions(M.APERTURES, state.baseAperture, 'f/') + '</select>' +
                    '</div>' +
                    '<div class="field-group">' +
                      '<label for="baseIsoSel">基准 ISO</label>' +
                      '<select id="baseIsoSel" class="select-input mono">' + renderSelectOptions(M.ISOS, state.baseIso, '') + '</select>' +
                    '</div>' +
                  '</div>' +
                '</div>' +
                '<div class="comp-box">' +
                  '<div class="comp-box-title">实拍目标参数（装镜后）</div>' +
                  '<div class="field-pair">' +
                    '<div class="field-group">' +
                      '<label for="targetApertureSel">目标光圈</label>' +
                      '<select id="targetApertureSel" class="select-input mono">' + renderSelectOptions(M.APERTURES, state.targetAperture, 'f/') + '</select>' +
                    '</div>' +
                    '<div class="field-group">' +
                      '<label for="targetIsoSel">目标 ISO</label>' +
                      '<select id="targetIsoSel" class="select-input mono">' + renderSelectOptions(M.ISOS, state.targetIso, '') + '</select>' +
                    '</div>' +
                  '</div>' +
                '</div>' +
              '</div>' +
              '<div class="comp-summary">' +
                '<span id="compDetailText">光圈与 ISO 未变化，仅按 ND 档位换算。</span>' +
                '<button type="button" class="btn btn-sm" id="btnResetComp">重置为相同</button>' +
              '</div>' +
            '</div>' +
          '</section>' +

        '</div>' +

        // 右列：结果主卡 + B 门倒计时
        '<div class="nd-right-col">' +

          '<section class="card result-hero-card">' +
            '<div class="hero-eyebrow">' +
              '<span>建议快门速度</span>' +
              '<span class="ev-chip ok" id="resultModeChip">相机挡位</span>' +
            '</div>' +
            '<div class="hero-speed" id="heroSpeedValue">8"</div>' +
            '<div class="hero-secondary" id="heroSecondary"></div>' +

            '<div class="metric-strip">' +
              '<div class="metric-cell">' +
                '<span class="metric-label" id="metricStopsLabel">总减光档数</span>' +
                '<span class="metric-val" id="metricStops">10 档</span>' +
              '</div>' +
              '<div class="metric-cell">' +
                '<span class="metric-label">等效倍数 / OD</span>' +
                '<span class="metric-val" id="metricFactor">ND1024 / 3.01</span>' +
              '</div>' +
              '<div class="metric-cell">' +
                '<span class="metric-label">透光率</span>' +
                '<span class="metric-val" id="metricTrans">0.098%</span>' +
              '</div>' +
            '</div>' +

            '<div class="scene-tip" id="sceneTipBox"></div>' +

            '<div class="result-actions">' +
              '<button type="button" class="btn btn-primary" id="btnJumpTimer">按此时间开始倒计时</button>' +
              '<button type="button" class="btn" id="btnCopySummary">复制参数</button>' +
              '<button type="button" class="btn" id="btnSaveFav">收藏当前组合</button>' +
            '</div>' +

            '<div class="ruler-box">' +
              '<div class="ruler-labels">' +
                '<span>曝光跨度标尺（1/8000" → 30分）</span>' +
                '<span id="rulerDeltaLabel">+10 档</span>' +
              '</div>' +
              '<div class="ruler-track">' +
                '<div class="ruler-span" id="rulerSpan"></div>' +
                '<div class="ruler-marker" id="rulerBaseMark" title="基准快门"></div>' +
                '<div class="ruler-marker" id="rulerTargetMark" title="目标快门"></div>' +
              '</div>' +
              '<div class="ruler-legend">' +
                '<span>1/8000</span><span>1/250</span><span>1/8</span><span>4"</span><span>2分</span><span>30分</span>' +
              '</div>' +
            '</div>' +
          '</section>' +

          // B 门倒计时器
          '<section class="card" id="timerCard">' +
            '<div class="card-header">' +
              '<div class="card-title-group">' +
                '<span class="step-tag">TIMER</span>' +
                '<h2 class="card-title">B 门曝光倒计时器</h2>' +
              '</div>' +
              '<span class="card-meta" id="timerTargetMeta">目标 8.2s</span>' +
            '</div>' +

            '<div class="timer-layout">' +
              '<div class="timer-ring-wrap">' +
                '<svg viewBox="0 0 112 112" aria-hidden="true">' +
                  '<circle class="ring-track" cx="56" cy="56" r="46"></circle>' +
                  '<circle class="ring-progress" id="timerRing" cx="56" cy="56" r="46" stroke-dasharray="' + CIRCUMFERENCE.toFixed(2) + '" stroke-dashoffset="0"></circle>' +
                '</svg>' +
                '<div class="timer-center">' +
                  '<span class="timer-phase" id="timerPhaseLabel">就绪</span>' +
                  '<span class="timer-digits" id="timerDigits">8.2s</span>' +
                '</div>' +
              '</div>' +

              '<div class="timer-side">' +
                '<div class="timer-options">' +
                  '<label class="check-label">' +
                    '<input type="checkbox" id="chkDelay3s" />' +
                    '<span>3 秒准备延时</span>' +
                  '</label>' +
                  '<label class="check-label">' +
                    '<input type="checkbox" id="chkSound" />' +
                    '<span>Web Audio 提示音</span>' +
                  '</label>' +
                '</div>' +
                '<div class="timer-controls">' +
                  '<button type="button" class="btn btn-primary" id="btnTimerStart">开始曝光</button>' +
                  '<button type="button" class="btn" id="btnTimerPause" disabled>暂停</button>' +
                  '<button type="button" class="btn" id="btnTimerReset">重置</button>' +
                '</div>' +
                '<div class="timer-note" id="timerNote">采用单调时间戳计步，切后台不漂移；支持自动申请屏幕常亮（Wake Lock）。</div>' +
              '</div>' +
            '</div>' +
          '</section>' +

        '</div>' +
      '</div>' +

      // 下方快捷对照表
      '<section class="card" style="margin-top:18px;" id="tableCard">' +
        '<div class="card-header">' +
          '<div class="card-title-group">' +
            '<span class="step-tag">REF</span>' +
            '<h2 class="card-title">常用快门 × ND 档位速查表</h2>' +
          '</div>' +
          '<button type="button" class="btn btn-sm" id="btnToggleTable">收起表格</button>' +
        '</div>' +
        '<div id="refTableContainer"></div>' +
      '</section>';

    // DOM 引用
    var $ = function (id) { return mount.querySelector('#' + id); };
    var stepModeSwitch = $('stepModeSwitch');
    var ndModeSwitch = $('ndModeSwitch');
    var baseShutterSlider = $('baseShutterSlider');
    var baseShutterDisplay = $('baseShutterDisplay');
    var baseShutterExact = $('baseShutterExact');
    var quickShutterChips = $('quickShutterChips');
    var customBaseInput = $('customBaseInput');
    var ndCatalogGrid = $('ndCatalogGrid');
    var filterStackBar = $('filterStackBar');
    var cplStopsInput = $('cplStopsInput');
    var cplStopsLabel = $('cplStopsLabel');
    var vndStopsInput = $('vndStopsInput');
    var vndStopsLabel = $('vndStopsLabel');
    var favoritesRow = $('favoritesRow');
    var compCard = $('compCard');
    var compBadge = $('compBadge');
    var compDetailText = $('compDetailText');
    var baseApertureSel = $('baseApertureSel');
    var targetApertureSel = $('targetApertureSel');
    var baseIsoSel = $('baseIsoSel');
    var targetIsoSel = $('targetIsoSel');
    var heroSpeedValue = $('heroSpeedValue');
    var heroSecondary = $('heroSecondary');
    var resultModeChip = $('resultModeChip');
    var metricStopsLabel = $('metricStopsLabel');
    var metricStops = $('metricStops');
    var metricFactor = $('metricFactor');
    var metricTrans = $('metricTrans');
    var sceneTipBox = $('sceneTipBox');
    var rulerSpan = $('rulerSpan');
    var rulerBaseMark = $('rulerBaseMark');
    var rulerTargetMark = $('rulerTargetMark');
    var rulerDeltaLabel = $('rulerDeltaLabel');
    var timerRing = $('timerRing');
    var timerPhaseLabel = $('timerPhaseLabel');
    var timerDigits = $('timerDigits');
    var timerTargetMeta = $('timerTargetMeta');
    var btnTimerStart = $('btnTimerStart');
    var btnTimerPause = $('btnTimerPause');
    var btnTimerReset = $('btnTimerReset');
    var chkDelay3s = $('chkDelay3s');
    var chkSound = $('chkSound');
    var refTableContainer = $('refTableContainer');
    var btnToggleTable = $('btnToggleTable');

    function updateTimerUI() {
      var remainSec = timer.remainingMs / 1000;
      timerDigits.textContent = M.formatDurationClock(remainSec);
      timerTargetMeta.textContent = '目标 ' + M.formatShutter(timer.targetSeconds, { precise: true, compact: true });

      var progress = timer.phaseDurationMs > 0
        ? Math.max(0, Math.min(1, 1 - timer.remainingMs / timer.phaseDurationMs))
        : 0;
      timerRing.setAttribute('stroke-dashoffset', String(CIRCUMFERENCE * progress));

      timerRing.classList.remove('delay-phase', 'done-phase');
      if (timer.phase === 'delay') {
        timerPhaseLabel.textContent = '准备延时';
        timerRing.classList.add('delay-phase');
        btnTimerStart.disabled = true;
        btnTimerPause.disabled = false;
        btnTimerStart.textContent = '倒计时中';
      } else if (timer.phase === 'running') {
        timerPhaseLabel.textContent = '曝光中';
        btnTimerStart.disabled = true;
        btnTimerPause.disabled = false;
        btnTimerStart.textContent = '曝光中';
      } else if (timer.phase === 'paused') {
        timerPhaseLabel.textContent = '已暂停';
        btnTimerStart.disabled = false;
        btnTimerPause.disabled = true;
        btnTimerStart.textContent = '继续曝光';
      } else if (timer.phase === 'done') {
        timerPhaseLabel.textContent = '完成!';
        timerRing.classList.add('done-phase');
        timerRing.setAttribute('stroke-dashoffset', String(CIRCUMFERENCE));
        btnTimerStart.disabled = false;
        btnTimerPause.disabled = true;
        btnTimerStart.textContent = '重新开始';
      } else {
        timerPhaseLabel.textContent = '就绪';
        btnTimerStart.disabled = false;
        btnTimerPause.disabled = true;
        btnTimerStart.textContent = '开始曝光';
      }
    }

    function tickTimer(now) {
      if (timer.phase !== 'delay' && timer.phase !== 'running') return;
      var dt = Math.max(0, now - timer.lastTickTs);
      timer.lastTickTs = now;
      timer.remainingMs = Math.max(0, timer.remainingMs - dt);

      // 末尾 3 秒蜂鸣提醒
      if (state.useSound) {
        var whole = Math.ceil(timer.remainingMs / 1000);
        if (whole >= 1 && whole <= 3 && whole !== timer.lastBeepWholeSec && timer.phaseDurationMs >= 3000) {
          timer.lastBeepWholeSec = whole;
          ctx.playTone(timer.phase === 'delay' ? 520 : 740, 80, 0.06);
        }
      }

      if (timer.remainingMs <= 0) {
        if (timer.phase === 'delay') {
          // 延时结束，切入正式曝光
          timer.phase = 'running';
          timer.phaseDurationMs = timer.targetSeconds * 1000;
          timer.remainingMs = timer.targetSeconds * 1000;
          timer.lastBeepWholeSec = null;
          if (state.useSound) ctx.playTone(988, 180, 0.1);
          updateTimerUI();
          timer.rafId = requestAnimationFrame(tickTimer);
          return;
        }
        // 曝光完成
        timer.phase = 'done';
        stopTimerLoop();
        releaseWakeLock();
        if (state.useSound) ctx.playChime();
        ctx.toast('曝光倒计时已完成，请松开快门 / 关闭 B 门');
        updateTimerUI();
        return;
      }

      updateTimerUI();
      timer.rafId = requestAnimationFrame(tickTimer);
    }

    function startTimer() {
      var res = computeResult(state);
      if (timer.phase === 'paused') {
        timer.phase = 'running';
        timer.lastTickTs = performance.now();
        requestWakeLock();
        updateTimerUI();
        timer.rafId = requestAnimationFrame(tickTimer);
        return;
      }

      timer.targetSeconds = Math.max(0.1, res.exactSeconds);
      timer.lastBeepWholeSec = null;
      if (state.useDelay3s) {
        timer.phase = 'delay';
        timer.phaseDurationMs = 3000;
        timer.remainingMs = 3000;
        if (state.useSound) ctx.playTone(440, 90, 0.06);
      } else {
        timer.phase = 'running';
        timer.phaseDurationMs = timer.targetSeconds * 1000;
        timer.remainingMs = timer.targetSeconds * 1000;
        if (state.useSound) ctx.playTone(880, 120, 0.08);
      }
      timer.lastTickTs = performance.now();
      requestWakeLock();
      stopTimerLoop();
      updateTimerUI();
      timer.rafId = requestAnimationFrame(tickTimer);
    }

    function pauseTimer() {
      if (timer.phase === 'running' || timer.phase === 'delay') {
        timer.phase = 'paused';
        stopTimerLoop();
        releaseWakeLock();
        updateTimerUI();
      }
    }

    function resetTimer() {
      stopTimerLoop();
      releaseWakeLock();
      timer.phase = 'idle';
      timer.lastBeepWholeSec = null;
      syncTimerTargetFromResult();
      updateTimerUI();
    }

    function renderQuickShutters() {
      var scale = M.getShutterScale(state.stepMode);
      var nearestBase = M.findNearestShutter(state.baseSeconds, state.stepMode).item;
      quickShutterChips.innerHTML = QUICK_SHUTTERS.map(function (lbl) {
        var found = M.SHUTTER_THIRD.find(function (s) { return s.label === lbl; });
        var active = found && Math.abs(Math.log2(found.seconds / nearestBase.seconds)) < 0.05;
        return '<button type="button" class="chip-btn' + (active ? ' active' : '') + '" data-qshutter="' + lbl + '">' + lbl + '</button>';
      }).join('');

      quickShutterChips.querySelectorAll('button').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var lbl = btn.getAttribute('data-qshutter');
          var sec = M.parseShutterInput(lbl);
          if (sec) {
            state.baseSeconds = sec;
            saveState(state);
            syncAll();
          }
        });
      });

      baseShutterSlider.max = String(scale.length - 1);
      var nearestIdx = scale.findIndex(function (s) { return s.label === nearestBase.label; });
      if (nearestIdx >= 0) baseShutterSlider.value = String(nearestIdx);
    }

    function renderCatalog() {
      var counts = {};
      state.stack.forEach(function (e) {
        if (e.type === 'catalog') counts[e.id] = (counts[e.id] || 0) + 1;
      });

      ndCatalogGrid.innerHTML = M.ND_CATALOG.map(function (cat) {
        var count = counts[cat.id] || 0;
        var stops = M.getFilterStops(cat, state.useExactFactor);
        var odText = state.useExactFactor ? Math.log10(cat.nominalFactor).toFixed(2) : cat.od;
        return (
          '<button type="button" class="filter-btn' + (count > 0 ? ' selected' : '') + '" data-nd-id="' + cat.id + '" title="点击叠加一片 ' + cat.label + '">' +
            '<div class="filter-btn-top">' +
              '<span class="filter-name">' + cat.label + '</span>' +
              (count > 0 ? '<span class="filter-count">×' + count + '</span>' : '') +
            '</div>' +
            '<span class="filter-sub">' + formatStops(stops) + ' 档 · OD ' + odText + '</span>' +
          '</button>'
        );
      }).join('');

      ndCatalogGrid.querySelectorAll('button').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var id = btn.getAttribute('data-nd-id');
          state.stack.push({ type: 'catalog', id: id });
          saveState(state);
          syncAll();
        });
      });
    }

    function renderStackBar(res) {
      if (res.resolvedStack.length === 0) {
        filterStackBar.innerHTML = '<span class="stack-empty">当前未叠加任何滤镜（0 档减光，等同裸镜拍摄）。</span>';
        return;
      }
      filterStackBar.innerHTML =
        '<span class="preset-label">当前叠加：</span>' +
        res.resolvedStack.map(function (item) {
          return (
            '<span class="stack-pill">' +
              '<span>' + item.label + ' (' + formatStops(item.stops) + '档)</span>' +
              '<button type="button" data-rm-idx="' + item.index + '" title="移除此片" aria-label="移除 ' + item.label + '">×</button>' +
            '</span>'
          );
        }).join('');

      filterStackBar.querySelectorAll('button[data-rm-idx]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var idx = Number(btn.getAttribute('data-rm-idx'));
          state.stack.splice(idx, 1);
          saveState(state);
          syncAll();
        });
      });
    }

    function renderFavorites() {
      var html = '<span class="preset-label">常用组合：</span>';
      html += state.favorites.map(function (fav, idx) {
        var isDefault = fav.id && fav.id.indexOf('fav-') === 0;
        return (
          '<span class="fav-chip" data-fav-idx="' + idx + '" title="点击载入组合">' +
            '<span>' + escapeHtml(fav.name) + '</span>' +
            (!isDefault ? '<button type="button" class="fav-chip-del" data-del-fav="' + idx + '" title="删除收藏">×</button>' : '') +
          '</span>'
        );
      }).join('');
      favoritesRow.innerHTML = html;

      favoritesRow.querySelectorAll('.fav-chip').forEach(function (chip) {
        chip.addEventListener('click', function (ev) {
          if (ev.target && ev.target.hasAttribute('data-del-fav')) return;
          var idx = Number(chip.getAttribute('data-fav-idx'));
          var fav = state.favorites[idx];
          if (!fav) return;
          state.stack = fav.stack.map(function (s) { return Object.assign({}, s); });
          saveState(state);
          ctx.toast('已载入组合：' + fav.name);
          syncAll();
        });
      });

      favoritesRow.querySelectorAll('[data-del-fav]').forEach(function (btn) {
        btn.addEventListener('click', function (ev) {
          ev.stopPropagation();
          var idx = Number(btn.getAttribute('data-del-fav'));
          state.favorites.splice(idx, 1);
          saveState(state);
          renderFavorites();
        });
      });
    }

    function renderRefTable(res) {
      if (!state.tableOpen) {
        refTableContainer.innerHTML = '';
        btnToggleTable.textContent = '展开表格';
        return;
      }
      btnToggleTable.textContent = '收起表格';

      var cols = [
        { label: 'ND4 (2档)', stops: 2 },
        { label: 'ND8 (3档)', stops: 3 },
        { label: 'ND16 (4档)', stops: 4 },
        { label: 'ND64 (6档)', stops: 6 },
        { label: 'ND1000 (10档)', stops: 10 },
        { label: 'ND32000 (15档)', stops: 15 }
      ];

      var hasCustomCol = res.totalFilterStops > 0 && !cols.some(function (c) {
        return Math.abs(c.stops - res.totalFilterStops) < 0.05;
      });
      if (hasCustomCol) {
        cols.push({ label: '当前叠加 (' + formatStops(res.totalFilterStops) + '档)', stops: res.totalFilterStops, isCurrent: true });
      }

      var rows = ['1/2000', '1/1000', '1/500', '1/250', '1/125', '1/60', '1/30', '1/15', '1/8', '1/4', '0.5"', '1"'];
      var nearestBaseLabel = M.findNearestShutter(state.baseSeconds, 'third').item.label;

      var html = '<div class="table-wrap"><table class="ref-table"><thead><tr><th>基准快门</th>';
      cols.forEach(function (c) {
        html += '<th>' + c.label + '</th>';
      });
      html += '</tr></thead><tbody>';

      rows.forEach(function (rowLbl) {
        var baseSec = M.parseShutterInput(rowLbl);
        var isActiveRow = rowLbl === nearestBaseLabel;
        html += '<tr class="' + (isActiveRow ? 'is-active' : '') + '"><td>' + rowLbl + '</td>';
        cols.forEach(function (c) {
          var t = baseSec * Math.pow(2, c.stops);
          var isHL = isActiveRow && (c.isCurrent || (!hasCustomCol && Math.abs(c.stops - res.totalFilterStops) < 0.05));
          html += '<td class="' + (isHL ? 'is-highlight' : '') + '">' + M.formatShutter(t, { compact: true }) + '</td>';
        });
        html += '</tr>';
      });

      html += '</tbody></table></div>';
      refTableContainer.innerHTML = html;
    }

    function syncAll() {
      // 步进按钮状态
      stepModeSwitch.querySelectorAll('button').forEach(function (b) {
        b.classList.toggle('active', b.getAttribute('data-step') === state.stepMode);
      });
      ndModeSwitch.querySelectorAll('button').forEach(function (b) {
        b.classList.toggle('active', (b.getAttribute('data-exact') === 'true') === state.useExactFactor);
      });

      // 基准快门显示
      baseShutterDisplay.textContent = M.formatShutter(state.baseSeconds);
      baseShutterExact.textContent = state.baseSeconds < 0.1
        ? (state.baseSeconds * 1000).toFixed(2) + ' ms'
        : state.baseSeconds.toFixed(state.baseSeconds < 1 ? 3 : 2) + ' s';

      renderQuickShutters();
      renderCatalog();

      cplStopsInput.value = String(state.cplStops);
      cplStopsLabel.textContent = Number(state.cplStops).toFixed(1) + ' 档';
      vndStopsInput.value = String(state.vndStops);
      vndStopsLabel.textContent = Number(state.vndStops).toFixed(1) + ' 档';
      chkDelay3s.checked = !!state.useDelay3s;
      chkSound.checked = !!state.useSound;

      var res = computeResult(state);
      renderStackBar(res);
      renderFavorites();

      // 光圈/ISO 折叠卡片
      compCard.classList.toggle('collapse-open', !!state.compOpen);
      var hasComp = Math.abs(res.comp.totalStops) > 0.01;
      compBadge.style.display = hasComp ? 'inline-flex' : 'none';
      compBadge.textContent = (res.comp.totalStops > 0 ? '+' : '') + formatStops(res.comp.totalStops) + ' EV';
      if (hasComp) {
        compDetailText.textContent =
          '光圈 ' + (res.comp.apertureStops >= 0 ? '+' : '') + formatStops(res.comp.apertureStops) + ' 档' +
          ' · ISO ' + (res.comp.isoStops >= 0 ? '+' : '') + formatStops(res.comp.isoStops) + ' 档' +
          ' ⇒ 合计 ' + (res.comp.totalStops >= 0 ? '+' : '') + formatStops(res.comp.totalStops) + ' 档';
      } else {
        compDetailText.textContent = '光圈与 ISO 未变化，仅按 ND 档位换算。';
      }

      // 主结果区
      var useBulbHero = res.nearest.needsBulb;
      heroSpeedValue.textContent = useBulbHero
        ? M.formatShutter(res.exactSeconds)
        : res.nearest.item.label;

      if (useBulbHero) {
        resultModeChip.className = 'ev-chip warn';
        resultModeChip.textContent = 'B 门 / T 门 (>30")';
        heroSecondary.innerHTML =
          '<span>精确秒数：<strong>' + res.exactSeconds.toFixed(res.exactSeconds >= 100 ? 0 : 1) + ' s</strong></span>' +
          '<span>时钟格式：<strong>' + M.formatShutter(res.exactSeconds, { compact: true }) + '</strong></span>';
      } else {
        var dev = formatEvDelta(res.nearest.evDelta);
        resultModeChip.className = Math.abs(res.nearest.evDelta) <= 0.12 ? 'ev-chip ok' : 'ev-chip info';
        resultModeChip.textContent = state.stepMode === 'third' ? '1/3 档相机挡位' : (state.stepMode === 'half' ? '1/2 档相机挡位' : '整档相机挡位');
        heroSecondary.innerHTML =
          '<span>精确计算：<strong>' + M.formatShutter(res.exactSeconds, { precise: true }) + '</strong></span>' +
          '<span>挡位偏差：<strong>' + dev + '</strong></span>';
      }

      metricStopsLabel.textContent = hasComp ? '总减光（含联动）' : '总减光档数';
      metricStops.textContent = formatStops(res.netStops) + ' 档';
      metricFactor.textContent = 'ND' + M.formatFactor(res.factor) + ' / ' + res.od.toFixed(2);
      metricTrans.textContent = formatTransmission(res.transmissionPct);

      sceneTipBox.innerHTML = '<strong>' + res.scene.tag + '：</strong>' + res.scene.text;

      // 曝光标尺映射（1/8000s -> 1800s 对数尺度）
      var logMin = Math.log2(1 / 8000);
      var logMax = Math.log2(1800);
      var toPct = function (sec) {
        var raw = (Math.log2(Math.max(1e-6, sec)) - logMin) / (logMax - logMin) * 100;
        return Math.max(0, Math.min(100, raw));
      };
      var pBase = toPct(state.baseSeconds);
      var pTarget = toPct(res.exactSeconds);
      rulerBaseMark.style.left = pBase + '%';
      rulerTargetMark.style.left = pTarget + '%';
      rulerSpan.style.left = Math.min(pBase, pTarget) + '%';
      rulerSpan.style.width = Math.max(0.6, Math.abs(pTarget - pBase)) + '%';
      rulerDeltaLabel.textContent = (res.netStops >= 0 ? '+' : '') + formatStops(res.netStops) + ' 档';

      // 同步倒计时目标（若未在倒计时中）
      syncTimerTargetFromResult();
      updateTimerUI();

      // 速查表
      renderRefTable(res);
    }

    // ---------- 事件绑定 ----------
    $('btnBackHome').addEventListener('click', function () {
      ctx.navigate('home');
    });

    stepModeSwitch.addEventListener('click', function (ev) {
      var btn = ev.target.closest('button[data-step]');
      if (!btn) return;
      state.stepMode = btn.getAttribute('data-step');
      saveState(state);
      syncAll();
    });

    ndModeSwitch.addEventListener('click', function (ev) {
      var btn = ev.target.closest('button[data-exact]');
      if (!btn) return;
      state.useExactFactor = btn.getAttribute('data-exact') === 'true';
      saveState(state);
      syncAll();
    });

    baseShutterSlider.addEventListener('input', function () {
      var scale = M.getShutterScale(state.stepMode);
      var idx = Number(baseShutterSlider.value);
      if (scale[idx]) {
        state.baseSeconds = scale[idx].seconds;
        saveState(state);
        syncAll();
      }
    });

    $('btnShutterFaster').addEventListener('click', function () {
      var scale = M.getShutterScale(state.stepMode);
      var nearest = M.findNearestShutter(state.baseSeconds, state.stepMode).item;
      var idx = scale.findIndex(function (s) { return s.label === nearest.label; });
      if (idx > 0) {
        state.baseSeconds = scale[idx - 1].seconds;
        saveState(state);
        syncAll();
      }
    });

    $('btnShutterSlower').addEventListener('click', function () {
      var scale = M.getShutterScale(state.stepMode);
      var nearest = M.findNearestShutter(state.baseSeconds, state.stepMode).item;
      var idx = scale.findIndex(function (s) { return s.label === nearest.label; });
      if (idx >= 0 && idx < scale.length - 1) {
        state.baseSeconds = scale[idx + 1].seconds;
        saveState(state);
        syncAll();
      }
    });

    function applyCustomBase() {
      var parsed = M.parseShutterInput(customBaseInput.value);
      if (!parsed) {
        ctx.toast('无法识别快门格式，示例：1/320、0.4、15s、1m20s');
        return;
      }
      state.baseSeconds = parsed;
      saveState(state);
      ctx.toast('已设置基准快门：' + M.formatShutter(parsed, { precise: true }));
      syncAll();
    }

    $('btnApplyCustomBase').addEventListener('click', applyCustomBase);
    customBaseInput.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') applyCustomBase();
    });

    cplStopsInput.addEventListener('input', function () {
      state.cplStops = Number(cplStopsInput.value);
      cplStopsLabel.textContent = state.cplStops.toFixed(1) + ' 档';
      saveState(state);
    });

    $('btnAddCpl').addEventListener('click', function () {
      state.stack.push({ type: 'custom', label: 'CPL', customStops: Number(state.cplStops) });
      saveState(state);
      syncAll();
    });

    vndStopsInput.addEventListener('input', function () {
      state.vndStops = Number(vndStopsInput.value);
      vndStopsLabel.textContent = state.vndStops.toFixed(1) + ' 档';
      saveState(state);
    });

    $('btnAddVnd').addEventListener('click', function () {
      var st = Number(state.vndStops);
      state.stack.push({ type: 'custom', label: 'VND ' + formatStops(st) + '档', customStops: st });
      saveState(state);
      syncAll();
    });

    $('btnClearStack').addEventListener('click', function () {
      state.stack = [];
      saveState(state);
      syncAll();
    });

    $('btnToggleComp').addEventListener('click', function () {
      state.compOpen = !state.compOpen;
      saveState(state);
      compCard.classList.toggle('collapse-open', state.compOpen);
    });

    [baseApertureSel, targetApertureSel, baseIsoSel, targetIsoSel].forEach(function (sel) {
      sel.addEventListener('change', function () {
        state.baseAperture = Number(baseApertureSel.value);
        state.targetAperture = Number(targetApertureSel.value);
        state.baseIso = Number(baseIsoSel.value);
        state.targetIso = Number(targetIsoSel.value);
        saveState(state);
        syncAll();
      });
    });

    $('btnResetComp').addEventListener('click', function () {
      state.targetAperture = state.baseAperture;
      state.targetIso = state.baseIso;
      targetApertureSel.value = String(state.targetAperture);
      targetIsoSel.value = String(state.targetIso);
      saveState(state);
      syncAll();
    });

    $('btnCopySummary').addEventListener('click', function () {
      var res = computeResult(state);
      var stackText = res.resolvedStack.length
        ? res.resolvedStack.map(function (s) { return s.label; }).join(' + ')
        : '无滤镜';
      var out = [
        'ND 快门换算',
        '基准：' + M.formatShutter(state.baseSeconds, { precise: true }) + ' (f/' + state.baseAperture + ' · ISO ' + state.baseIso + ')',
        '滤镜：' + stackText + ' (' + formatStops(res.totalFilterStops) + ' 档)',
        (Math.abs(res.comp.totalStops) > 0.01
          ? '实拍参数：f/' + state.targetAperture + ' · ISO ' + state.targetIso + ' (' + (res.comp.totalStops > 0 ? '+' : '') + formatStops(res.comp.totalStops) + ' EV)'
          : null),
        '建议快门：' + (res.nearest.needsBulb ? M.formatShutter(res.exactSeconds) + ' [B门]' : res.nearest.item.label + ' (精确 ' + M.formatShutter(res.exactSeconds, { precise: true }) + ')')
      ].filter(Boolean).join(' | ');
      ctx.copy(out, '已复制曝光参数摘要');
    });

    $('btnSaveFav').addEventListener('click', function () {
      if (state.stack.length === 0) {
        ctx.toast('请先至少叠加一片滤镜再收藏');
        return;
      }
      var res = computeResult(state);
      var autoName = res.resolvedStack.map(function (s) { return s.label; }).join('+');
      var name = prompt('给当前滤镜组合起个名字：', autoName);
      if (!name || !name.trim()) return;
      state.favorites.push({
        id: 'user-' + Date.now(),
        name: name.trim(),
        stack: state.stack.map(function (s) { return Object.assign({}, s); })
      });
      saveState(state);
      renderFavorites();
      ctx.toast('已收藏：' + name.trim());
    });

    $('btnJumpTimer').addEventListener('click', function () {
      resetTimer();
      $('timerCard').scrollIntoView({ behavior: 'smooth', block: 'center' });
      startTimer();
    });

    chkDelay3s.addEventListener('change', function () {
      state.useDelay3s = chkDelay3s.checked;
      saveState(state);
    });

    chkSound.addEventListener('change', function () {
      state.useSound = chkSound.checked;
      saveState(state);
    });

    btnTimerStart.addEventListener('click', startTimer);
    btnTimerPause.addEventListener('click', pauseTimer);
    btnTimerReset.addEventListener('click', resetTimer);

    btnToggleTable.addEventListener('click', function () {
      state.tableOpen = !state.tableOpen;
      saveState(state);
      renderRefTable(computeResult(state));
    });

    // 初始化渲染
    syncAll();

    // 切换工具时释放定时器与常亮锁
    return function cleanup() {
      stopTimerLoop();
      releaseWakeLock();
    };
  }

  root.PhotoToolbox.registerTool({
    id: 'nd',
    name: 'ND 快门计算',
    shortDesc: '减光叠加 · B 门计时',
    category: '慢门曝光',
    homeDesc: '计算单张或多片 ND / CPL 滤镜叠加后的曝光时间，支持光圈与 ISO 联动换算及高精度 B 门倒计时。',
    highlights: 'ND2–ND32000 · B 门计时 · 速查表',
    icon: '⏱',
    group: 'ready',
    render: render
  });
})(window);
