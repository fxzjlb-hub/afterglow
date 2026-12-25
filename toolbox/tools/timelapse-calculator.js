/* ==========================================================================
   光影工具箱 · 延时摄影参数计算器（Time-lapse）
   ========================================================================== */
(function (root) {
  'use strict';

  var STORAGE_KEY = 'phototoolbox.timelapse.state.v1';

  var PRESETS = [
    { name: '城市车流', intervalSec: 1, eventMin: 20, clipSec: 20, fps: 30, tip: '1 秒间隔，建议快门 0.5 秒（180° 法则）获得流畅车轨动感。' },
    { name: '流云漫移', intervalSec: 3, eventMin: 45, clipSec: 30, fps: 30, tip: '2–4 秒间隔最适合积云与天光变化。' },
    { name: '日落蓝调', intervalSec: 5, eventMin: 60, clipSec: 24, fps: 30, tip: '日落前后光线跨度大，建议开启光圈优先或圣杯延时测光。' },
    { name: '银河星空', intervalSec: 20, eventMin: 180, clipSec: 22, fps: 24, tip: '间隔需大于单张曝光时间 2–3 秒，留出机身写入缓冲时间。' },
    { name: '花开/植物', intervalSec: 120, eventMin: 1440, clipSec: 24, fps: 30, tip: '超长周期拍摄请使用外接供电并固定环境光。' }
  ];

  function loadState() {
    var base = {
      mode: 'interval', // 'interval' | 'clip' | 'event'
      intervalSec: 3,
      eventMin: 45,
      clipSec: 30,
      fps: 30,
      fileMb: 35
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

  function formatMinutes(min) {
    if (!isFinite(min) || min <= 0) return '0 分钟';
    if (min < 1) return Math.round(min * 60) + ' 秒';
    if (min < 60) {
      var m = Math.floor(min);
      var s = Math.round((min - m) * 60);
      return m + ' 分' + (s > 0 ? ' ' + s + ' 秒' : '');
    }
    var hrs = Math.floor(min / 60);
    var remM = Math.round(min % 60);
    return hrs + ' 小时' + (remM > 0 ? ' ' + remM + ' 分' : '');
  }

  function formatSecondsNice(sec) {
    if (!isFinite(sec) || sec <= 0) return '0 秒';
    if (sec < 60) return (sec < 10 ? sec.toFixed(1).replace(/\.0$/, '') : Math.round(sec)) + ' 秒';
    var m = Math.floor(sec / 60);
    var s = Math.round(sec % 60);
    return m + ' 分' + (s > 0 ? ' ' + s + ' 秒' : '');
  }

  function compute(st) {
    var fps = Math.max(1, Number(st.fps) || 30);
    var fileMb = Math.max(1, Number(st.fileMb) || 35);
    var intervalSec = Math.max(0.5, Number(st.intervalSec) || 3);
    var eventMin = Math.max(1, Number(st.eventMin) || 45);
    var clipSec = Math.max(1, Number(st.clipSec) || 30);

    var totalFrames;
    if (st.mode === 'interval') {
      totalFrames = Math.max(1, Math.round(clipSec * fps));
      intervalSec = (eventMin * 60) / totalFrames;
    } else if (st.mode === 'clip') {
      totalFrames = Math.max(1, Math.floor((eventMin * 60) / intervalSec));
      clipSec = totalFrames / fps;
    } else {
      totalFrames = Math.max(1, Math.round(clipSec * fps));
      eventMin = (totalFrames * intervalSec) / 60;
    }

    var totalGb = (totalFrames * fileMb) / 1024;
    var speedFactor = intervalSec * fps;
    // 180° 快门法则：快门约等于间隔的 1/2，同时给机身写入保留至少 0.8s 缓冲
    var idealShutter = Math.min(intervalSec * 0.5, Math.max(0.05, intervalSec - 0.8));

    return {
      intervalSec: intervalSec,
      eventMin: eventMin,
      clipSec: clipSec,
      fps: fps,
      totalFrames: totalFrames,
      totalGb: totalGb,
      speedFactor: speedFactor,
      idealShutter: idealShutter
    };
  }

  function render(mount, ctx) {
    var state = loadState();

    mount.innerHTML =
      '<div class="page-header">' +
        '<div>' +
          '<div class="page-title-row">' +
            '<button type="button" class="back-home-btn" id="btnBackHome">← 返回主页</button>' +
            '<h1 class="page-title">延时摄影参数计算器（Time-lapse）</h1>' +
          '</div>' +
          '<p class="page-subtitle">在拍摄间隔、拍摄总时长与成片时长之间灵活反推，同步估算总张数、存储卡空间与 180° 安全快门。</p>' +
        '</div>' +
        '<div class="segmented" id="tlModeSwitch">' +
          '<button type="button" data-mode="interval">算拍摄间隔</button>' +
          '<button type="button" data-mode="clip">算成片时长</button>' +
          '<button type="button" data-mode="event">算拍摄时长</button>' +
        '</div>' +
      '</div>' +

      '<div class="tool-grid">' +
        '<div class="tool-col">' +
          '<section class="card">' +
            '<div class="card-header">' +
              '<div class="card-title-group">' +
                '<span class="step-tag">01</span>' +
                '<h2 class="card-title">拍摄与成片参数</h2>' +
              '</div>' +
              '<span class="card-meta" id="tlModeHint">已知拍摄时长与成片时长，反推间隔</span>' +
            '</div>' +

            '<div class="form-grid">' +
              '<div class="field-group" id="fgEvent">' +
                '<label for="tlEventInput">拍摄总时长（分钟）</label>' +
                '<input type="number" class="text-input num" id="tlEventInput" min="1" step="1" />' +
              '</div>' +
              '<div class="field-group" id="fgClip">' +
                '<label for="tlClipInput">目标成片时长（秒）</label>' +
                '<input type="number" class="text-input num" id="tlClipInput" min="1" step="1" />' +
              '</div>' +
              '<div class="field-group" id="fgInterval">' +
                '<label for="tlIntervalInput">拍摄间隔（秒 / 张）</label>' +
                '<input type="number" class="text-input num" id="tlIntervalInput" min="0.5" step="0.5" />' +
              '</div>' +
              '<div class="field-group">' +
                '<label for="tlFpsSel">成片帧率（FPS）</label>' +
                '<select id="tlFpsSel" class="select-input num">' +
                  [24, 25, 30, 50, 60].map(function (f) {
                    return '<option value="' + f + '">' + f + ' fps</option>';
                  }).join('') +
                '</select>' +
              '</div>' +
            '</div>' +

            '<div class="field-group" style="margin-top:14px;">' +
              '<label for="tlFileMbInput"><span>单张照片体积（估算存储空间）</span><span class="field-val-badge num" id="tlFileMbVal">35 MB</span></label>' +
              '<div class="range-wrap">' +
                '<input type="range" class="dial-slider" id="tlFileMbInput" min="5" max="120" step="1" />' +
                '<div class="dial-ticks"><span>5 MB (JPG)</span><span>35 MB (24MP RAW)</span><span>70 MB (45MP RAW)</span><span>120 MB</span></div>' +
              '</div>' +
            '</div>' +
          '</section>' +

          '<section class="card">' +
            '<div class="card-header">' +
              '<div class="card-title-group">' +
                '<span class="step-tag">02</span>' +
                '<h2 class="card-title">常见题材快捷预设</h2>' +
              '</div>' +
              '<span class="card-meta">点击一键载入</span>' +
            '</div>' +
            '<div class="chip-grid" id="tlPresetChips">' +
              PRESETS.map(function (p, idx) {
                return '<button type="button" class="chip-btn" data-preset="' + idx + '">' + p.name + '（' + p.intervalSec + 's）</button>';
              }).join('') +
            '</div>' +
            '<p class="field-hint" id="tlPresetTip" style="margin:10px 0 0;">选择预设可快速获得经验间隔与拍摄建议。</p>' +
          '</section>' +
        '</div>' +

        '<div class="tool-col">' +
          '<section class="card result-hero-card">' +
            '<div class="hero-eyebrow">' +
              '<span id="tlHeroLabel">建议拍摄间隔</span>' +
              '<span class="ev-chip ok" id="tlSpeedChip">90× 加速</span>' +
            '</div>' +
            '<div class="hero-speed" id="tlHeroValue">3 秒</div>' +
            '<div class="hero-secondary" id="tlHeroSub"></div>' +

            '<div class="metric-strip">' +
              '<div class="metric-cell">' +
                '<span class="metric-label">总拍摄张数</span>' +
                '<span class="metric-val" id="tlFramesVal">900 张</span>' +
              '</div>' +
              '<div class="metric-cell">' +
                '<span class="metric-label">预计存储空间</span>' +
                '<span class="metric-val" id="tlStorageVal">30.8 GB</span>' +
              '</div>' +
              '<div class="metric-cell">' +
                '<span class="metric-label">180° 建议快门</span>' +
                '<span class="metric-val" id="tlShutterVal">1.5"</span>' +
              '</div>' +
            '</div>' +

            '<div class="scene-tip" id="tlAdviceBox"></div>' +

            '<div class="result-actions">' +
              '<button type="button" class="btn btn-primary" id="btnCopyTl">复制拍摄计划</button>' +
              '<button type="button" class="btn" id="btnJumpNd">去算配套 ND 滤镜 →</button>' +
            '</div>' +
          '</section>' +
        '</div>' +
      '</div>';

    var $ = function (id) { return mount.querySelector('#' + id); };
    var eventInput = $('tlEventInput');
    var clipInput = $('tlClipInput');
    var intervalInput = $('tlIntervalInput');
    var fpsSel = $('tlFpsSel');
    var fileMbInput = $('tlFileMbInput');

    function sync() {
      mount.querySelectorAll('#tlModeSwitch button').forEach(function (b) {
        b.classList.toggle('active', b.getAttribute('data-mode') === state.mode);
      });

      $('fgInterval').style.display = state.mode === 'interval' ? 'none' : 'flex';
      $('fgClip').style.display = state.mode === 'clip' ? 'none' : 'flex';
      $('fgEvent').style.display = state.mode === 'event' ? 'none' : 'flex';

      $('tlModeHint').textContent = state.mode === 'interval'
        ? '已知拍摄时长与成片时长，反推间隔'
        : (state.mode === 'clip' ? '已知拍摄时长与间隔，反推成片时长' : '已知间隔与成片时长，反推需要拍多久');

      eventInput.value = String(state.eventMin);
      clipInput.value = String(state.clipSec);
      intervalInput.value = String(state.intervalSec);
      fpsSel.value = String(state.fps);
      fileMbInput.value = String(state.fileMb);
      $('tlFileMbVal').textContent = state.fileMb + ' MB';

      var res = compute(state);

      if (state.mode === 'interval') {
        $('tlHeroLabel').textContent = '建议拍摄间隔';
        $('tlHeroValue').textContent = formatSecondsNice(res.intervalSec);
      } else if (state.mode === 'clip') {
        $('tlHeroLabel').textContent = '预计成片时长';
        $('tlHeroValue').textContent = formatSecondsNice(res.clipSec);
      } else {
        $('tlHeroLabel').textContent = '预计拍摄总时长';
        $('tlHeroValue').textContent = formatMinutes(res.eventMin);
      }

      $('tlSpeedChip').textContent = Math.round(res.speedFactor) + '× 加速';
      $('tlHeroSub').innerHTML =
        '<span>拍摄：<strong>' + formatMinutes(res.eventMin) + '</strong></span>' +
        '<span>间隔：<strong>' + formatSecondsNice(res.intervalSec) + '</strong></span>' +
        '<span>成片：<strong>' + formatSecondsNice(res.clipSec) + ' @ ' + res.fps + 'fps</strong></span>';

      $('tlFramesVal').textContent = res.totalFrames.toLocaleString('en-US') + ' 张';
      $('tlStorageVal').textContent = res.totalGb < 1
        ? Math.round(res.totalGb * 1024) + ' MB'
        : res.totalGb.toFixed(1) + ' GB';
      $('tlShutterVal').textContent = root.ExposureMath.formatShutter(res.idealShutter, { precise: true });

      var advice;
      if (res.intervalSec < 1.2) {
        advice = '<strong>高频连拍提醒：</strong>间隔低于 1.2 秒，请关闭机身「长曝光降噪」并使用高速 V60/V90 或 CFexpress 存储卡，避免写入缓存阻塞导致漏拍。';
      } else if (res.totalFrames > 1500) {
        advice = '<strong>续航与存储提醒：</strong>总计需拍摄 ' + res.totalFrames + ' 张（约 ' + res.totalGb.toFixed(1) + ' GB），建议准备满电电池或充电宝 PD 供电，并开启飞行模式省电。';
      } else {
        advice = '<strong>流畅动感建议：</strong>遵循 180° 快门法则，将快门控制在约 ' + root.ExposureMath.formatShutter(res.idealShutter, { precise: true }) + ' 左右（白天可搭配 ND 滤镜），成片画面过渡最自然。';
      }
      $('tlAdviceBox').innerHTML = advice;
    }

    $('btnBackHome').addEventListener('click', function () { ctx.navigate('home'); });

    $('tlModeSwitch').addEventListener('click', function (ev) {
      var btn = ev.target.closest('button[data-mode]');
      if (!btn) return;
      state.mode = btn.getAttribute('data-mode');
      saveState(state);
      sync();
    });

    eventInput.addEventListener('input', function () {
      var v = Number(eventInput.value);
      if (v > 0) { state.eventMin = v; saveState(state); sync(); }
    });
    clipInput.addEventListener('input', function () {
      var v = Number(clipInput.value);
      if (v > 0) { state.clipSec = v; saveState(state); sync(); }
    });
    intervalInput.addEventListener('input', function () {
      var v = Number(intervalInput.value);
      if (v > 0) { state.intervalSec = v; saveState(state); sync(); }
    });
    fpsSel.addEventListener('change', function () {
      state.fps = Number(fpsSel.value);
      saveState(state);
      sync();
    });
    fileMbInput.addEventListener('input', function () {
      state.fileMb = Number(fileMbInput.value);
      saveState(state);
      sync();
    });

    $('tlPresetChips').addEventListener('click', function (ev) {
      var btn = ev.target.closest('button[data-preset]');
      if (!btn) return;
      var p = PRESETS[Number(btn.getAttribute('data-preset'))];
      if (!p) return;
      state.intervalSec = p.intervalSec;
      state.eventMin = p.eventMin;
      state.clipSec = p.clipSec;
      state.fps = p.fps;
      saveState(state);
      $('tlPresetTip').textContent = p.name + '：' + p.tip;
      ctx.toast('已载入「' + p.name + '」延时预设');
      sync();
    });

    $('btnCopyTl').addEventListener('click', function () {
      var res = compute(state);
      var txt = [
        '延时摄影计划',
        '间隔 ' + formatSecondsNice(res.intervalSec),
        '总时长 ' + formatMinutes(res.eventMin),
        '成片 ' + formatSecondsNice(res.clipSec) + ' (' + res.fps + 'fps)',
        '总张数 ' + res.totalFrames + ' 张 / 约 ' + res.totalGb.toFixed(1) + ' GB',
        '180°建议快门 ' + root.ExposureMath.formatShutter(res.idealShutter, { precise: true })
      ].join(' | ');
      ctx.copy(txt, '已复制延时拍摄计划');
    });

    $('btnJumpNd').addEventListener('click', function () {
      ctx.navigate('nd');
    });

    sync();
  }

  root.PhotoToolbox.registerTool({
    id: 'timelapse',
    name: '延时摄影计算',
    shortDesc: '间隔 · 张数 · 存储估算',
    category: '延时视频',
    homeDesc: '自由反推拍摄间隔、成片时长与总耗时，自动给出总拍摄张数、存储卡容量需求及 180° 动态模糊安全快门。',
    highlights: '双向反推 · 180° 快门 · 存储估算',
    icon: '◷',
    group: 'ready',
    render: render
  });
})(window);
