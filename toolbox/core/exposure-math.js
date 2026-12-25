/* ==========================================================================
   光影工具箱 · 曝光数学核心模块 (纯函数、无 DOM 依赖)
   未来可被景深、倒易律、延时摄影、EV、闪光灯指数等工具复用
   ========================================================================== */
(function (root) {
  'use strict';

  // 标准相机快门挡位（1/3 档）
  var SHUTTER_THIRD = [
    { label: '1/8000', seconds: 1 / 8000 },
    { label: '1/6400', seconds: 1 / 6400 },
    { label: '1/5000', seconds: 1 / 5000 },
    { label: '1/4000', seconds: 1 / 4000 },
    { label: '1/3200', seconds: 1 / 3200 },
    { label: '1/2500', seconds: 1 / 2500 },
    { label: '1/2000', seconds: 1 / 2000 },
    { label: '1/1600', seconds: 1 / 1600 },
    { label: '1/1250', seconds: 1 / 1250 },
    { label: '1/1000', seconds: 1 / 1000 },
    { label: '1/800', seconds: 1 / 800 },
    { label: '1/640', seconds: 1 / 640 },
    { label: '1/500', seconds: 1 / 500 },
    { label: '1/400', seconds: 1 / 400 },
    { label: '1/320', seconds: 1 / 320 },
    { label: '1/250', seconds: 1 / 250 },
    { label: '1/200', seconds: 1 / 200 },
    { label: '1/160', seconds: 1 / 160 },
    { label: '1/125', seconds: 1 / 125 },
    { label: '1/100', seconds: 1 / 100 },
    { label: '1/80', seconds: 1 / 80 },
    { label: '1/60', seconds: 1 / 60 },
    { label: '1/50', seconds: 1 / 50 },
    { label: '1/40', seconds: 1 / 40 },
    { label: '1/30', seconds: 1 / 30 },
    { label: '1/25', seconds: 1 / 25 },
    { label: '1/20', seconds: 1 / 20 },
    { label: '1/15', seconds: 1 / 15 },
    { label: '1/13', seconds: 1 / 13 },
    { label: '1/10', seconds: 1 / 10 },
    { label: '1/8', seconds: 1 / 8 },
    { label: '1/6', seconds: 1 / 6 },
    { label: '1/5', seconds: 1 / 5 },
    { label: '1/4', seconds: 1 / 4 },
    { label: '0.3"', seconds: 0.3 },
    { label: '0.4"', seconds: 0.4 },
    { label: '0.5"', seconds: 0.5 },
    { label: '0.6"', seconds: 0.6 },
    { label: '0.8"', seconds: 0.8 },
    { label: '1"', seconds: 1 },
    { label: '1.3"', seconds: 1.3 },
    { label: '1.6"', seconds: 1.6 },
    { label: '2"', seconds: 2 },
    { label: '2.5"', seconds: 2.5 },
    { label: '3.2"', seconds: 3.2 },
    { label: '4"', seconds: 4 },
    { label: '5"', seconds: 5 },
    { label: '6"', seconds: 6 },
    { label: '8"', seconds: 8 },
    { label: '10"', seconds: 10 },
    { label: '13"', seconds: 13 },
    { label: '15"', seconds: 15 },
    { label: '20"', seconds: 20 },
    { label: '25"', seconds: 25 },
    { label: '30"', seconds: 30 }
  ];

  // 标准相机快门挡位（1/2 档）
  var SHUTTER_HALF = [
    { label: '1/8000', seconds: 1 / 8000 },
    { label: '1/6000', seconds: 1 / 6000 },
    { label: '1/4000', seconds: 1 / 4000 },
    { label: '1/3000', seconds: 1 / 3000 },
    { label: '1/2000', seconds: 1 / 2000 },
    { label: '1/1500', seconds: 1 / 1500 },
    { label: '1/1000', seconds: 1 / 1000 },
    { label: '1/750', seconds: 1 / 750 },
    { label: '1/500', seconds: 1 / 500 },
    { label: '1/350', seconds: 1 / 350 },
    { label: '1/250', seconds: 1 / 250 },
    { label: '1/180', seconds: 1 / 180 },
    { label: '1/125', seconds: 1 / 125 },
    { label: '1/90', seconds: 1 / 90 },
    { label: '1/60', seconds: 1 / 60 },
    { label: '1/45', seconds: 1 / 45 },
    { label: '1/30', seconds: 1 / 30 },
    { label: '1/20', seconds: 1 / 20 },
    { label: '1/15', seconds: 1 / 15 },
    { label: '1/10', seconds: 1 / 10 },
    { label: '1/8', seconds: 1 / 8 },
    { label: '1/6', seconds: 1 / 6 },
    { label: '1/4', seconds: 1 / 4 },
    { label: '0.3"', seconds: 0.3 },
    { label: '0.5"', seconds: 0.5 },
    { label: '0.7"', seconds: 0.7 },
    { label: '1"', seconds: 1 },
    { label: '1.5"', seconds: 1.5 },
    { label: '2"', seconds: 2 },
    { label: '3"', seconds: 3 },
    { label: '4"', seconds: 4 },
    { label: '6"', seconds: 6 },
    { label: '8"', seconds: 8 },
    { label: '10"', seconds: 10 },
    { label: '15"', seconds: 15 },
    { label: '20"', seconds: 20 },
    { label: '30"', seconds: 30 }
  ];

  // 标准相机快门挡位（整档 1 EV）
  var SHUTTER_FULL = [
    { label: '1/8000', seconds: 1 / 8000 },
    { label: '1/4000', seconds: 1 / 4000 },
    { label: '1/2000', seconds: 1 / 2000 },
    { label: '1/1000', seconds: 1 / 1000 },
    { label: '1/500', seconds: 1 / 500 },
    { label: '1/250', seconds: 1 / 250 },
    { label: '1/125', seconds: 1 / 125 },
    { label: '1/60', seconds: 1 / 60 },
    { label: '1/30', seconds: 1 / 30 },
    { label: '1/15', seconds: 1 / 15 },
    { label: '1/8', seconds: 1 / 8 },
    { label: '1/4', seconds: 1 / 4 },
    { label: '0.5"', seconds: 0.5 },
    { label: '1"', seconds: 1 },
    { label: '2"', seconds: 2 },
    { label: '4"', seconds: 4 },
    { label: '8"', seconds: 8 },
    { label: '15"', seconds: 15 },
    { label: '30"', seconds: 30 }
  ];

  var APERTURES = [
    1.0, 1.1, 1.2, 1.4, 1.6, 1.8, 2.0, 2.2, 2.5, 2.8,
    3.2, 3.5, 4.0, 4.5, 5.0, 5.6, 6.3, 7.1, 8.0, 9.0,
    10, 11, 13, 14, 16, 18, 20, 22, 25, 29, 32
  ];

  var ISOS = [
    50, 64, 80, 100, 125, 160, 200, 250, 320, 400, 500, 640, 800,
    1000, 1250, 1600, 2000, 2500, 3200, 4000, 5000, 6400, 8000,
    10000, 12800, 16000, 20000, 25600
  ];

  // 常见 ND 滤镜目录（nominalStops 为常规口诀档位，nominalFactor 为厂商丝印倍数）
  var ND_CATALOG = [
    { id: 'ND2', label: 'ND2', nominalStops: 1, nominalFactor: 2, od: '0.3' },
    { id: 'ND4', label: 'ND4', nominalStops: 2, nominalFactor: 4, od: '0.6' },
    { id: 'ND8', label: 'ND8', nominalStops: 3, nominalFactor: 8, od: '0.9' },
    { id: 'ND16', label: 'ND16', nominalStops: 4, nominalFactor: 16, od: '1.2' },
    { id: 'ND32', label: 'ND32', nominalStops: 5, nominalFactor: 32, od: '1.5' },
    { id: 'ND64', label: 'ND64', nominalStops: 6, nominalFactor: 64, od: '1.8' },
    { id: 'ND128', label: 'ND128', nominalStops: 7, nominalFactor: 128, od: '2.1' },
    { id: 'ND256', label: 'ND256', nominalStops: 8, nominalFactor: 256, od: '2.4' },
    { id: 'ND512', label: 'ND512', nominalStops: 9, nominalFactor: 512, od: '2.7' },
    { id: 'ND1000', label: 'ND1000', nominalStops: 10, nominalFactor: 1000, od: '3.0' },
    { id: 'ND2000', label: 'ND2000', nominalStops: 11, nominalFactor: 2000, od: '3.3' },
    { id: 'ND4000', label: 'ND4000', nominalStops: 12, nominalFactor: 4000, od: '3.6' },
    { id: 'ND32000', label: 'ND32000', nominalStops: 15, nominalFactor: 32000, od: '4.5' }
  ];

  function getShutterScale(stepMode) {
    if (stepMode === 'full') return SHUTTER_FULL;
    if (stepMode === 'half') return SHUTTER_HALF;
    return SHUTTER_THIRD;
  }

  function getFilterStops(filter, useExactFactor) {
    if (typeof filter.customStops === 'number') return filter.customStops;
    if (useExactFactor) {
      return Math.log2(filter.nominalFactor);
    }
    return filter.nominalStops;
  }

  // 解析用户输入的快门速度字符串，例如 "1/125", "1/320s", "0.4", "2.5\"", "1m20s", "2:30"
  function parseShutterInput(raw) {
    if (!raw) return null;
    var s = String(raw).trim().toLowerCase()
      .replace(/[″”"'s秒]/g, function (m) {
        return (m === 's' || m === '秒') ? 's' : '';
      })
      .replace(/\s+/g, '');

    if (!s) return null;

    // mm:ss 或 hh:mm:ss
    if (/^\d+:\d+(\.\d+)?$/.test(s)) {
      var p2 = s.split(':').map(Number);
      var sec2 = p2[0] * 60 + p2[1];
      return sec2 > 0 ? sec2 : null;
    }
    if (/^\d+:\d+:\d+(\.\d+)?$/.test(s)) {
      var p3 = s.split(':').map(Number);
      var sec3 = p3[0] * 3600 + p3[1] * 60 + p3[2];
      return sec3 > 0 ? sec3 : null;
    }

    // 1h2m3s 或 2m30s 或 1分30秒
    var norm = s.replace(/小时|时/g, 'h').replace(/分钟|分/g, 'm');
    if (/^(\d+(\.\d+)?h)?(\d+(\.\d+)?m)?(\d+(\.\d+)?s)?$/.test(norm) && /[hms]/.test(norm)) {
      var h = norm.match(/(\d+(?:\.\d+)?)h/);
      var m = norm.match(/(\d+(?:\.\d+)?)m/);
      var sec = norm.match(/(\d+(?:\.\d+)?)s/);
      var total = (h ? Number(h[1]) * 3600 : 0) + (m ? Number(m[1]) * 60 : 0) + (sec ? Number(sec[1]) : 0);
      return total > 0 ? total : null;
    }

    // 分数形式 1/250
    if (/^\d+(\.\d+)?\/\d+(\.\d+)?$/.test(s.replace(/s$/g, ''))) {
      var parts = s.replace(/s$/g, '').split('/').map(Number);
      if (parts[0] > 0 && parts[1] > 0) {
        return parts[0] / parts[1];
      }
      return null;
    }

    // 纯数字（秒）
    var num = Number(s.replace(/s$/g, ''));
    if (isFinite(num) && num > 0) return num;
    return null;
  }

  // 查找对数距离最近的相机标准快门挡位
  function findNearestShutter(seconds, stepMode) {
    var scale = getShutterScale(stepMode);
    var logTarget = Math.log2(seconds);
    var best = scale[0];
    var bestDiff = Math.abs(Math.log2(best.seconds) - logTarget);

    for (var i = 1; i < scale.length; i++) {
      var diff = Math.abs(Math.log2(scale[i].seconds) - logTarget);
      if (diff < bestDiff) {
        bestDiff = diff;
        best = scale[i];
      }
    }

    // evDelta > 0 表示相机挡位比计算值更亮/更长曝光
    var evDelta = Math.log2(best.seconds / seconds);
    var outOfRange = seconds > scale[scale.length - 1].seconds * 1.05 || seconds < scale[0].seconds * 0.95;
    return {
      item: best,
      evDelta: evDelta,
      outOfRange: outOfRange,
      needsBulb: seconds > 30.5
    };
  }

  // 友好展示快门速度（短快门用 1/X，长曝光自动转 分/秒/小时）
  function formatShutter(seconds, options) {
    var opts = options || {};
    if (!isFinite(seconds) || seconds <= 0) return '—';

    if (seconds < 0.29) {
      var denom = 1 / seconds;
      var rounded = denom >= 100 ? Math.round(denom) : Math.round(denom * 10) / 10;
      if (Math.abs(rounded - Math.round(rounded)) < 0.05) rounded = Math.round(rounded);
      return '1/' + rounded + '"';
    }

    if (seconds < 10) {
      var s1 = Math.round(seconds * 10) / 10;
      return (Number.isInteger(s1) ? s1 : s1.toFixed(1)) + '"';
    }

    if (seconds < 60) {
      if (opts.precise) {
        return (Math.round(seconds * 10) / 10).toFixed(1) + '"';
      }
      return Math.round(seconds) + '"';
    }

    if (seconds < 3600) {
      var totalSec = Math.round(seconds);
      var mins = Math.floor(totalSec / 60);
      var rem = totalSec % 60;
      if (opts.compact) {
        return mins + ':' + String(rem).padStart(2, '0');
      }
      return mins + '分' + (rem > 0 ? String(rem).padStart(2, '0') + '秒' : '');
    }

    var totalS = Math.round(seconds);
    var hrs = Math.floor(totalS / 3600);
    var m = Math.floor((totalS % 3600) / 60);
    var r = totalS % 60;
    if (opts.compact) {
      return hrs + ':' + String(m).padStart(2, '0') + ':' + String(r).padStart(2, '0');
    }
    return hrs + '时' + String(m).padStart(2, '0') + '分' + (r > 0 ? String(r).padStart(2, '0') + '秒' : '');
  }

  function formatDurationClock(seconds) {
    var clamped = Math.max(0, seconds);
    if (clamped < 10) {
      return clamped.toFixed(1) + 's';
    }
    var total = Math.ceil(clamped);
    var hrs = Math.floor(total / 3600);
    var mins = Math.floor((total % 3600) / 60);
    var secs = total % 60;
    if (hrs > 0) {
      return hrs + ':' + String(mins).padStart(2, '0') + ':' + String(secs).padStart(2, '0');
    }
    return String(mins).padStart(2, '0') + ':' + String(secs).padStart(2, '0');
  }

  function formatFactor(factor) {
    if (factor < 10) return factor.toFixed(1).replace(/\.0$/, '');
    if (factor < 10000) return Math.round(factor).toLocaleString('en-US');
    return Math.round(factor).toLocaleString('en-US');
  }

  // 计算光圈与 ISO 变化带来的快门挡位补偿（正值 = 需要更长快门）
  // 标准相机光圈与 ISO 序列均按 1/3 档等比刻度排列，直接按档位索引差计算避免 f/11≈11.31、f/22≈22.63 等取整误差
  function calcCompensationStops(baseAperture, targetAperture, baseIso, targetIso) {
    var baIdx = APERTURES.findIndex(function (v) { return Math.abs(v - baseAperture) < 0.01; });
    var taIdx = APERTURES.findIndex(function (v) { return Math.abs(v - targetAperture) < 0.01; });
    var biIdx = ISOS.findIndex(function (v) { return Math.abs(v - baseIso) < 0.01; });
    var tiIdx = ISOS.findIndex(function (v) { return Math.abs(v - targetIso) < 0.01; });

    var apertureStops = (baIdx >= 0 && taIdx >= 0)
      ? (taIdx - baIdx) / 3
      : 2 * Math.log2(targetAperture / baseAperture);
    var isoStops = (biIdx >= 0 && tiIdx >= 0)
      ? (biIdx - tiIdx) / 3
      : Math.log2(baseIso / targetIso);

    return {
      apertureStops: apertureStops,
      isoStops: isoStops,
      totalStops: apertureStops + isoStops
    };
  }

  // 根据最终快门时间给出实用拍摄题材参考
  function getSceneSuggestion(seconds) {
    if (seconds < 1 / 500) {
      return {
        tag: '高速凝结',
        text: '可清晰定格飞溅水花、飞鸟、人物跳跃等高速动作；若想拍出慢门效果，请继续增加 ND 档位或收小光圈。'
      };
    }
    if (seconds < 1 / 30) {
      return {
        tag: '轻度动感',
        text: '适合常规手持或轻微动态模糊（如人群微动）。瀑布、溪流在此速度下仍会保留明显水花颗粒。'
      };
    }
    if (seconds < 0.4) {
      return {
        tag: '动感拉丝起点',
        text: '1/15"–1/4" 可拍出雨丝、追焦动感与轻微流云，建议上三脚架或开启防抖。'
      };
    }
    if (seconds < 3) {
      return {
        tag: '丝滑水流',
        text: '0.5"–2" 是溪流、瀑布与海浪退潮拉丝的黄金区间，既能呈现丝绸感又能保留水流纹理与层次。'
      };
    }
    if (seconds < 15) {
      return {
        tag: '雾化与车轨',
        text: '4"–15" 适合海面雾化、城市车轨、风中云层轻微流动。务必稳固三脚架并关闭镜头/机身防抖。'
      };
    }
    if (seconds <= 30.5) {
      return {
        tag: '慢门大片',
        text: '15"–30" 适合静谧镜面水面、大幅流云、淡化行走人群。建议开启 2 秒延时或快门线触发。'
      };
    }
    if (seconds < 180) {
      return {
        tag: 'B 门长曝',
        text: '已超过 30 秒，请切到 B 门 / T 门并使用下方倒计时器控制曝光。记得遮挡单反光学取景器目镜以防漏光。'
      };
    }
    return {
      tag: '超长曝光',
      text: '已达数分钟级别，可几乎清空人群、让云层与水面完全雾化。注意电池续航与长曝热噪控制。'
    };
  }

  // 常用传感器画幅规格（宽/高 mm、对角线裁切系数、默认弥散圆 CoC mm）
  var SENSORS = [
    { id: 'mf67', name: '中画幅 6×7 胶片', shortName: '6×7 中画幅', width: 70.0, height: 56.0, crop: 0.483, coc: 0.060, defaultMp: 100 },
    { id: 'mf4433', name: '数码中画幅 (44×33mm)', shortName: '44×33 中画幅', width: 43.8, height: 32.9, crop: 0.79, coc: 0.036, defaultMp: 100 },
    { id: 'ff', name: '全画幅 35mm (36×24mm)', shortName: '全画幅', width: 36.0, height: 24.0, crop: 1.0, coc: 0.029, defaultMp: 24 },
    { id: 'apsc', name: 'APS-C 索尼/尼康/富士 (1.5×)', shortName: 'APS-C (1.5×)', width: 23.5, height: 15.6, crop: 1.53, coc: 0.019, defaultMp: 26 },
    { id: 'apsc_c', name: 'APS-C 佳能 (1.6×)', shortName: 'APS-C 佳能', width: 22.3, height: 14.9, crop: 1.61, coc: 0.018, defaultMp: 24 },
    { id: 'm43', name: 'M43 画幅 (2.0×)', shortName: 'M43 (2×)', width: 17.3, height: 13.0, crop: 2.0, coc: 0.015, defaultMp: 20 },
    { id: 'one_inch', name: '1 英寸卡片机 (2.7×)', shortName: '1 英寸', width: 13.2, height: 8.8, crop: 2.73, coc: 0.011, defaultMp: 20 },
    { id: 'phone_13', name: '手机主摄 1/1.3" (~3.7×)', shortName: '手机 1/1.3"', width: 9.8, height: 7.3, crop: 3.55, coc: 0.008, defaultMp: 50 }
  ];

  function getSensor(id) {
    return SENSORS.find(function (s) { return s.id === id; }) || SENSORS[2];
  }

  root.ExposureMath = {
    SHUTTER_THIRD: SHUTTER_THIRD,
    SHUTTER_HALF: SHUTTER_HALF,
    SHUTTER_FULL: SHUTTER_FULL,
    APERTURES: APERTURES,
    ISOS: ISOS,
    ND_CATALOG: ND_CATALOG,
    SENSORS: SENSORS,
    getSensor: getSensor,
    getShutterScale: getShutterScale,
    getFilterStops: getFilterStops,
    parseShutterInput: parseShutterInput,
    findNearestShutter: findNearestShutter,
    formatShutter: formatShutter,
    formatDurationClock: formatDurationClock,
    formatFactor: formatFactor,
    calcCompensationStops: calcCompensationStops,
    getSceneSuggestion: getSceneSuggestion
  };
})(window);
