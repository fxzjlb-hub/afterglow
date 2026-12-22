/**
 * 朝霞 / 晚霞（火烧云）概率评分与详细报文引擎
 * 基于大气光学与气象数值启发式模型：
 *  1) 高/中云重叠“幕布”评分（权重 42%）
 *  2) 太阳方位角光路（0 / 60 / 150 / 250 km）低空通透度（权重 36%）
 *  3) 大气显色与通透度：湿度 / 能见度 / 气溶胶 AOD（权重 14%）
 *  4) 降水压制与雨后初晴趋势（权重 8%）
 *
 * 注：输出为基于气象光学条件的出现概率评估（0–98%），非严格历史气候频率。
 */
(function (root) {
  'use strict';

  const CONFIG =
    typeof module !== 'undefined' && module.exports
      ? require('./config.js')
      : root.AfterglowConfig;
  const SUN =
    typeof module !== 'undefined' && module.exports
      ? require('./suncalc.js')
      : root.AfterglowSun;

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function isNum(val) {
    return typeof val === 'number' && Number.isFinite(val);
  }

  function round(val, digits) {
    if (!isNum(val)) return null;
    const p = Math.pow(10, digits || 0);
    return Math.round(val * p) / p;
  }

  function getLevel(score) {
    for (let i = 0; i < CONFIG.levels.length; i++) {
      if (score >= CONFIG.levels[i].min) return CONFIG.levels[i];
    }
    return CONFIG.levels[CONFIG.levels.length - 1];
  }

  function formatLocalHHMM(date, utcOffsetSeconds) {
    if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '—';
    const shifted = new Date(date.getTime() + utcOffsetSeconds * 1000);
    const hh = String(shifted.getUTCHours()).padStart(2, '0');
    const mm = String(shifted.getUTCMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  }

  /**
   * 将 "YYYY-MM-DDTHH:MM" 解析为当日小时浮点值（如 16:53 -> 16.883）
   */
  function parseEventIsoTime(isoStr) {
    if (!isoStr || typeof isoStr !== 'string') return null;
    const match = isoStr.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/);
    if (!match) return null;
    return {
      dateStr: match[1],
      hhmm: `${match[2]}:${match[3]}`,
      hourFloat: Number(match[2]) + Number(match[3]) / 60,
    };
  }

  /**
   * 在逐小时序列中按 "YYYY-MM-DD" + 浮点小时线性插值
   */
  function interpolateHourly(hourly, fieldName, dateStr, hourFloat) {
    if (!hourly || !Array.isArray(hourly.time) || !Array.isArray(hourly[fieldName])) {
      return null;
    }
    const baseHour = clamp(Math.floor(hourFloat), 0, 23);
    const frac = clamp(hourFloat - baseHour, 0, 1);

    const key0 = `${dateStr}T${String(baseHour).padStart(2, '0')}:00`;
    const idx0 = hourly.time.indexOf(key0);
    if (idx0 === -1) return null;

    const v0 = hourly[fieldName][idx0];
    const v1 = idx0 + 1 < hourly[fieldName].length ? hourly[fieldName][idx0 + 1] : v0;

    if (isNum(v0) && isNum(v1)) {
      return v0 * (1 - frac) + v1 * frac;
    }
    return isNum(v0) ? v0 : isNum(v1) ? v1 : null;
  }

  /**
   * 取指定时刻向前/向后 offsetHours 小时的值（用于判断雨后初晴趋势）
   */
  function sampleOffsetHourly(hourly, fieldName, dateStr, hourFloat, offsetHours) {
    if (!hourly || !Array.isArray(hourly.time) || !Array.isArray(hourly[fieldName])) {
      return null;
    }
    const targetHour = Math.round(hourFloat);
    const key = `${dateStr}T${String(clamp(targetHour, 0, 23)).padStart(2, '0')}:00`;
    const baseIdx = hourly.time.indexOf(key);
    if (baseIdx === -1) return null;
    const idx = clamp(baseIdx + offsetHours, 0, hourly[fieldName].length - 1);
    const v = hourly[fieldName][idx];
    return isNum(v) ? v : null;
  }

  /**
   * 分段线性插值曲线
   */
  function piecewiseLinear(x, points) {
    if (x <= points[0][0]) return points[0][1];
    for (let i = 1; i < points.length; i++) {
      const [x0, y0] = points[i - 1];
      const [x1, y1] = points[i];
      if (x <= x1) {
        const t = (x - x0) / (x1 - x0);
        return y0 + (y1 - y0) * t;
      }
    }
    return points[points.length - 1][1];
  }

  /**
   * 1) 高中云“幕布”评分（0–100）
   */
  function scoreCanvas(midCloud, highCloud, totalCloud) {
    const mid = clamp(isNum(midCloud) ? midCloud : 0, 0, 100);
    const high = clamp(isNum(highCloud) ? highCloud : 0, 0, 100);
    const overlap = 1 - (1 - mid / 100) * (1 - high / 100);
    const overlapPct = overlap * 100;

    // 最佳高中云重叠覆盖在 35%–62%；完全无云缺少反光幕布，得分压低
    let base = piecewiseLinear(overlapPct, [
      [0, 14],
      [8, 32],
      [18, 62],
      [32, 86],
      [44, 96],
      [56, 98],
      [72, 76],
      [88, 48],
      [100, 26],
    ]);

    // 卷云/高云冰晶在日落后仍能长时间受光，给予轻量加权
    let cirrusBonus = 0;
    if (high >= 15 && mid <= 70) {
      cirrusBonus = Math.min(10, (high / 100) * 14);
    }

    // 总云量接近全晴或接近全阴时微调
    const total = isNum(totalCloud) ? totalCloud : overlapPct;
    if (total > 95 && mid > 80) base -= 8;

    return {
      score: clamp(base + cirrusBonus, 5, 100),
      overlapPct: round(overlapPct, 1),
      cirrusBonus: round(cirrusBonus, 1),
    };
  }

  /**
   * 2) 光路遮挡评分（0–100）
   */
  function scoreLightPath(rayPoints) {
    // 权重：150km 最关键（光线斜穿点），250km 次之，60km 与本地负责近地遮挡
    const weightMap = {
      0: 0.16,
      60: 0.2,
      150: 0.34,
      250: 0.3,
    };

    let weightedBlock = 0;
    let totalWeight = 0;

    const evaluated = rayPoints.map((pt) => {
      const low = clamp(isNum(pt.lowCloud) ? pt.lowCloud : 0, 0, 100);
      const mid = clamp(isNum(pt.midCloud) ? pt.midCloud : 0, 0, 100);
      const high = clamp(isNum(pt.highCloud) ? pt.highCloud : 0, 0, 100);
      const total = clamp(isNum(pt.totalCloud) ? pt.totalCloud : Math.max(low, mid, high), 0, 100);
      const pp = clamp(isNum(pt.precipProb) ? pt.precipProb : 0, 0, 100);

      // 低云是主要杀手，中云厚时也阻挡低仰角阳光，远端降水几乎必挡光
      let blockage = low * 0.72 + mid * 0.22 + (total > 92 ? 12 : 0) + (pp > 50 ? (pp - 50) * 0.45 : 0);
      // 本地高/中云本身是幕布，不应被自己重罚，只看本地低云
      if (pt.distanceKm === 0) {
        blockage = low * 0.85 + (pp > 55 ? (pp - 55) * 0.4 : 0);
      }
      blockage = clamp(blockage, 0, 100);

      const w = weightMap[pt.distanceKm] || 0.2;
      weightedBlock += blockage * w;
      totalWeight += w;

      return {
        ...pt,
        lowCloud: round(low, 0),
        midCloud: round(mid, 0),
        highCloud: round(high, 0),
        totalCloud: round(total, 0),
        precipProb: round(pp, 0),
        blockage: round(blockage, 0),
        weight: w,
      };
    });

    const avgBlock = totalWeight > 0 ? weightedBlock / totalWeight : 0;
    const score = clamp(
      piecewiseLinear(avgBlock, [
        [0, 100],
        [18, 92],
        [35, 76],
        [55, 50],
        [75, 24],
        [95, 8],
      ]),
      4,
      100
    );

    return {
      score,
      avgBlockage: round(avgBlock, 1),
      points: evaluated,
    };
  }

  /**
   * 3) 大气通透度与显色评分（0–100）
   */
  function scoreClarity(humidity, visibilityMeters, aod, dust) {
    // 湿度：适中偏干利于通透显色，>85% 易起雾泛白
    const humScore = isNum(humidity)
      ? piecewiseLinear(humidity, [
          [10, 88],
          [35, 96],
          [58, 90],
          [75, 68],
          [88, 42],
          [100, 22],
        ])
      : 72;

    // 能见度（米）
    const visKm = isNum(visibilityMeters) ? visibilityMeters / 1000 : null;
    const visScore = isNum(visKm)
      ? piecewiseLinear(visKm, [
          [0.5, 12],
          [2, 28],
          [5, 54],
          [10, 82],
          [18, 96],
          [30, 100],
        ])
      : 75;

    // 气溶胶光学厚度（AOD 550nm）：轻微气溶胶强化红橙米氏散射，过重变灰霾
    let aodScore = 76;
    let aodNote = '气溶胶数据暂缺';
    if (isNum(aod)) {
      aodScore = piecewiseLinear(aod, [
        [0.02, 76],
        [0.12, 94],
        [0.26, 98],
        [0.42, 78],
        [0.65, 48],
        [1.0, 20],
        [1.5, 8],
      ]);
      if (aod < 0.08) aodNote = '空气极净，偏金黄清澈';
      else if (aod <= 0.34) aodNote = '气溶胶适中，利好红橙显色';
      else if (aod <= 0.6) aodNote = '轻度浑浊，色彩可能略偏暗';
      else aodNote = '气溶胶偏高，易出现灰霾遮光';
    }

    // 沙尘惩罚
    let dustPenalty = 0;
    if (isNum(dust) && dust > 80) {
      dustPenalty = clamp((dust - 80) / 10, 0, 18);
    }

    const score = clamp(
      humScore * 0.34 + visScore * 0.36 + aodScore * 0.3 - dustPenalty,
      8,
      100
    );

    return {
      score,
      humScore: round(humScore, 0),
      visScore: round(visScore, 0),
      aodScore: round(aodScore, 0),
      dustPenalty: round(dustPenalty, 0),
      aodNote,
    };
  }

  /**
   * 4) 降水与天气转变趋势评分（0–100）
   */
  function scorePrecipitationTrend(precipMm, precipProb, prevPrecipProb, prevLowCloud, localLowCloud) {
    const p = clamp(isNum(precipMm) ? precipMm : 0, 0, 50);
    const pp = clamp(isNum(precipProb) ? precipProb : 0, 0, 100);

    let score = piecewiseLinear(pp, [
      [0, 92],
      [15, 85],
      [35, 65],
      [60, 38],
      [85, 16],
      [100, 6],
    ]);

    if (p > 0.1) score -= clamp(p * 18, 10, 50);

    let trendNote = '天气过程平稳';
    let clearingBonus = 0;

    // 雨后初晴 / 低云散开：摄影界经典火烧云触发信号
    if (isNum(prevPrecipProb) && prevPrecipProb - pp >= 25 && pp <= 35) {
      clearingBonus += 16;
      trendNote = '降水正在撤离，具备雨后初晴出霞条件';
    } else if (isNum(prevLowCloud) && isNum(localLowCloud) && prevLowCloud - localLowCloud >= 20 && localLowCloud <= 45) {
      clearingBonus += 10;
      trendNote = '低云趋于散开，透光窗口正在改善';
    } else if (p > 0.2 || pp >= 65) {
      trendNote = '降水概率偏高，云层易封闭光线';
    }

    return {
      score: clamp(score + clearingBonus, 4, 100),
      clearingBonus,
      trendNote,
    };
  }

  /**
   * 生成简明扼要的一句话物理原因说明
   */
  function buildSummary(kindLabel, score, metrics, canvas, path, precipTrend) {
    const dirWord = kindLabel === '朝霞' ? '东方' : '西方';
    if (metrics.precipitation > 0.3 || metrics.precipProb >= 75) {
      return `${dirWord}及本地降水概率偏高（${round(metrics.precipProb, 0)}%），光线难以穿透云底。`;
    }
    if (metrics.lowCloud >= 75) {
      return `本地低云较厚（${round(metrics.lowCloud, 0)}%），易遮挡贴近地平线的低角度霞光。`;
    }
    if (path.avgBlockage >= 68) {
      return `${dirWord}光路方向低中云阻挡较重（遮挡度 ${round(path.avgBlockage, 0)}%），透光受限。`;
    }
    if (score >= 75) {
      if (precipTrend.clearingBonus >= 12) {
        return `雨后初晴且高中云幕布适中（${round(canvas.overlapPct, 0)}%），${dirWord}光路通透，极易出火烧云。`;
      }
      return `高中云比例理想（${round(canvas.overlapPct, 0)}%），${dirWord}低空通透度高，有望出现绚丽${kindLabel}。`;
    }
    if (score >= 55) {
      if (canvas.overlapPct < 20) {
        return `天空较通透，但云层偏少（高中云 ${round(canvas.overlapPct, 0)}%），更偏向柔和金黄余晖。`;
      }
      return `具备一定云层反光条件，${dirWord}光路局部有云，可见柔和${kindLabel}。`;
    }
    if (canvas.overlapPct < 12 && path.avgBlockage < 30) {
      return `接近万里无云的晴天，缺少云层“幕布”，通常仅有地平线附近淡淡渐变。`;
    }
    if (metrics.visibilityKm !== null && metrics.visibilityKm < 4) {
      return `能见度偏低（${round(metrics.visibilityKm, 1)} km），水汽或霾易冲淡${kindLabel}饱和度。`;
    }
    return `云层结构或${dirWord}光路配合一般，出现明显${kindLabel}的概率不高。`;
  }

  /**
   * 计算单个日出/日落事件的完整评分与详细报文
   */
  function evaluateEvent(rawPayload, dayIndex, kind) {
    const isRise = kind === 'sunrise';
    const kindLabel = isRise ? '朝霞' : '晚霞';
    const localWeather = rawPayload.weatherList[0];
    const utcOffset = rawPayload.city.utcOffsetSeconds || 0;

    const eventIso = isRise
      ? localWeather.daily.sunrise[dayIndex]
      : localWeather.daily.sunset[dayIndex];
    const parsed = parseEventIsoTime(eventIso);
    if (!parsed) return null;

    const { dateStr, hhmm, hourFloat } = parsed;
    const sunTimes = SUN.getTimesForDateString(
      dateStr,
      rawPayload.city.latitude,
      rawPayload.city.longitude,
      utcOffset
    );
    const bearingDeg = round(isRise ? sunTimes.sunriseBearing : sunTimes.sunsetBearing, 1);
    const compass = SUN.bearingToCompass(bearingDeg);

    // 黄金时刻与蓝调时刻窗口
    const windows = isRise
      ? {
          blueHour: `${formatLocalHHMM(sunTimes.dawn, utcOffset)} – ${formatLocalHHMM(sunTimes.blueHourMorningEnd, utcOffset)}`,
          eventTime: hhmm,
          goldenHour: `${hhmm} – ${formatLocalHHMM(sunTimes.goldenHourMorningEnd, utcOffset)}`,
        }
      : {
          goldenHour: `${formatLocalHHMM(sunTimes.goldenHourEveningStart, utcOffset)} – ${hhmm}`,
          eventTime: hhmm,
          blueHour: `${formatLocalHHMM(sunTimes.blueHourEveningStart, utcOffset)} – ${formatLocalHHMM(sunTimes.dusk, utcOffset)}`,
        };

    const h = localWeather.hourly;
    const aH = rawPayload.airData ? rawPayload.airData.hourly : null;

    const totalCloud = interpolateHourly(h, 'cloud_cover', dateStr, hourFloat);
    const lowCloud = interpolateHourly(h, 'cloud_cover_low', dateStr, hourFloat);
    const midCloud = interpolateHourly(h, 'cloud_cover_mid', dateStr, hourFloat);
    const highCloud = interpolateHourly(h, 'cloud_cover_high', dateStr, hourFloat);
    const humidity = interpolateHourly(h, 'relative_humidity_2m', dateStr, hourFloat);
    const visibilityM = interpolateHourly(h, 'visibility', dateStr, hourFloat);
    const precipitation = interpolateHourly(h, 'precipitation', dateStr, hourFloat);
    const precipProb = interpolateHourly(h, 'precipitation_probability', dateStr, hourFloat);
    const temperature = interpolateHourly(h, 'temperature_2m', dateStr, hourFloat);
    const windSpeed = interpolateHourly(h, 'wind_speed_10m', dateStr, hourFloat);
    const windDirection = interpolateHourly(h, 'wind_direction_10m', dateStr, hourFloat);
    const pressure = interpolateHourly(h, 'surface_pressure', dateStr, hourFloat);
    const weatherCode = sampleOffsetHourly(h, 'weather_code', dateStr, hourFloat, 0);

    const aod = aH ? interpolateHourly(aH, 'aerosol_optical_depth', dateStr, hourFloat) : null;
    const dust = aH ? interpolateHourly(aH, 'dust', dateStr, hourFloat) : null;
    const pm25 = aH ? interpolateHourly(aH, 'pm2_5', dateStr, hourFloat) : null;
    const pm10 = aH ? interpolateHourly(aH, 'pm10', dateStr, hourFloat) : null;

    const prevPrecipProb = sampleOffsetHourly(h, 'precipitation_probability', dateStr, hourFloat, -3);
    const prevLowCloud = sampleOffsetHourly(h, 'cloud_cover_low', dateStr, hourFloat, -3);

    // 提取光路 4 个采样点（0/60/150/250 km）
    const rayInputs = [];
    rawPayload.points.forEach((pt, idx) => {
      if (pt.kind === 'local' || pt.kind === kind) {
        const w = rawPayload.weatherList[idx] || localWeather;
        const wh = w.hourly;
        rayInputs.push({
          label: pt.label,
          distanceKm: pt.distanceKm,
          latitude: pt.latitude,
          longitude: pt.longitude,
          lowCloud: interpolateHourly(wh, 'cloud_cover_low', dateStr, hourFloat),
          midCloud: interpolateHourly(wh, 'cloud_cover_mid', dateStr, hourFloat),
          highCloud: interpolateHourly(wh, 'cloud_cover_high', dateStr, hourFloat),
          totalCloud: interpolateHourly(wh, 'cloud_cover', dateStr, hourFloat),
          precipProb: interpolateHourly(wh, 'precipitation_probability', dateStr, hourFloat),
        });
      }
    });

    const canvas = scoreCanvas(midCloud, highCloud, totalCloud);
    const path = scoreLightPath(rayInputs);
    const clarity = scoreClarity(humidity, visibilityM, aod, dust);
    const precipTrend = scorePrecipitationTrend(
      precipitation,
      precipProb,
      prevPrecipProb,
      prevLowCloud,
      lowCloud
    );

    // 加权汇总
    const rawTotal =
      canvas.score * 0.42 +
      path.score * 0.36 +
      clarity.score * 0.14 +
      precipTrend.score * 0.08;

    // 物理硬约束修正：光路被低云封死、强降水或完全缺乏云层幕布时收敛得分
    let gateMultiplier = 1;
    const gateReasons = [];
    if (canvas.overlapPct < 5) {
      gateMultiplier *= 0.56;
      gateReasons.push('接近晴空无云，缺乏霞光幕布');
    } else if (canvas.overlapPct < 12) {
      gateMultiplier *= 0.74;
      gateReasons.push('高中云偏少，偏清淡余晖');
    }
    if (isNum(lowCloud) && lowCloud >= 82) {
      gateMultiplier *= 0.58;
      gateReasons.push('本地厚低云遮挡');
    } else if (isNum(lowCloud) && lowCloud >= 68) {
      gateMultiplier *= 0.78;
      gateReasons.push('本地低云偏多');
    }
    if (path.avgBlockage >= 80) {
      gateMultiplier *= 0.55;
      gateReasons.push('光路远端封堵');
    } else if (path.avgBlockage >= 65) {
      gateMultiplier *= 0.78;
      gateReasons.push('光路局部遮挡');
    }
    if ((isNum(precipitation) && precipitation > 0.5) || (isNum(precipProb) && precipProb >= 80)) {
      gateMultiplier *= 0.55;
      gateReasons.push('降水过程显著');
    }

    const probability = Math.round(clamp(rawTotal * gateMultiplier, 3, 98));
    const level = getLevel(probability);

    const metrics = {
      temperature: round(temperature, 1),
      humidity: round(humidity, 0),
      visibilityKm: isNum(visibilityM) ? round(visibilityM / 1000, 1) : null,
      totalCloud: round(totalCloud, 0),
      highCloud: round(highCloud, 0),
      midCloud: round(midCloud, 0),
      lowCloud: round(lowCloud, 0),
      overlapUpperCloud: canvas.overlapPct,
      precipitation: round(precipitation, 2),
      precipProb: round(precipProb, 0),
      windSpeed: round(windSpeed, 1),
      windDirection: round(windDirection, 0),
      windCompass: isNum(windDirection) ? SUN.bearingToCompass(windDirection) : '—',
      pressure: round(pressure, 0),
      aod: round(aod, 2),
      dust: round(dust, 0),
      pm25: round(pm25, 1),
      pm10: round(pm10, 1),
      weatherCode: isNum(weatherCode) ? Math.round(weatherCode) : null,
      weatherText:
        isNum(weatherCode) && CONFIG.weatherCodes[Math.round(weatherCode)]
          ? CONFIG.weatherCodes[Math.round(weatherCode)]
          : '—',
    };

    const summary = buildSummary(kindLabel, probability, metrics, canvas, path, precipTrend);

    const breakdown = {
      canvas: { label: '高中云幕布', weight: 0.42, score: round(canvas.score, 0), contribution: round(canvas.score * 0.42, 1), note: `有效幕布 ${canvas.overlapPct}%` + (canvas.cirrusBonus > 0 ? `（卷云 +${canvas.cirrusBonus}）` : '') },
      path: { label: '光路通透度', weight: 0.36, score: round(path.score, 0), contribution: round(path.score * 0.36, 1), note: `加权遮挡 ${path.avgBlockage}%` },
      clarity: { label: '大气显色度', weight: 0.14, score: round(clarity.score, 0), contribution: round(clarity.score * 0.14, 1), note: clarity.aodNote },
      trend: { label: '降水与趋势', weight: 0.08, score: round(precipTrend.score, 0), contribution: round(precipTrend.score * 0.08, 1), note: precipTrend.trendNote },
      rawTotal: round(rawTotal, 1),
      gateMultiplier: round(gateMultiplier, 2),
      gateReasons,
      finalProbability: probability,
    };

    return {
      kind,
      kindLabel,
      dateStr,
      eventTime: hhmm,
      windows,
      azimuth: { bearingDeg, compass },
      probability,
      level,
      summary,
      metrics,
      rayPath: path.points,
      avgBlockage: path.avgBlockage,
      breakdown,
    };
  }

  /**
   * 计算单日 24 小时平均云量（%），用于得到云/晴占比
   */
  function computeDailyCloudPct(hourly, dateStr) {
    if (!hourly || !Array.isArray(hourly.time) || !Array.isArray(hourly.cloud_cover)) {
      return null;
    }
    let sum = 0;
    let count = 0;
    for (let i = 0; i < hourly.time.length; i++) {
      if (hourly.time[i] && hourly.time[i].startsWith(dateStr)) {
        const v = hourly.cloud_cover[i];
        if (isNum(v)) {
          sum += v;
          count++;
        }
      }
    }
    return count > 0 ? Math.round(clamp(sum / count, 0, 100)) : null;
  }

  /**
   * 评估全部预报日（未来 10 日天气 + 朝霞晚霞评分 + 日出日落/月出月落）
   */
  function evaluateForecast(rawPayload) {
    const localWeather = rawPayload.weatherList[0];
    const daily = localWeather.daily;
    const hourly = localWeather.hourly;
    const dates = Array.isArray(daily.time) ? daily.time : [];
    const utcOffset = rawPayload.city.utcOffsetSeconds || 0;
    const lat = rawPayload.city.latitude;
    const lng = rawPayload.city.longitude;
    const days = [];

    for (let i = 0; i < dates.length; i++) {
      const dateStr = dates[i];
      const sunrise = evaluateEvent(rawPayload, i, 'sunrise');
      const sunset = evaluateEvent(rawPayload, i, 'sunset');
      if (!sunrise && !sunset) continue;

      const bestScore = Math.max(
        sunrise ? sunrise.probability : 0,
        sunset ? sunset.probability : 0
      );
      const code = daily.weather_code ? daily.weather_code[i] : null;
      const cloudPct = computeDailyCloudPct(hourly, dateStr);
      const clearPct = isNum(cloudPct) ? 100 - cloudPct : null;

      // 计算当日月出、月落与月相照度
      const moonTimes = SUN.getMoonTimesForDateString(dateStr, lat, lng, utcOffset);
      const [y, m, d] = dateStr.split('-').map(Number);
      const eveningUtcMs = Date.UTC(y, m - 1, d, 21, 0, 0) - utcOffset * 1000;
      const moonIllum = SUN.getMoonIllumination(new Date(eveningUtcMs));
      const moonriseTime = moonTimes.rise
        ? formatLocalHHMM(moonTimes.rise, utcOffset)
        : moonTimes.alwaysUp
          ? '全天在空'
          : '无月升';
      const moonsetTime = moonTimes.set
        ? formatLocalHHMM(moonTimes.set, utcOffset)
        : moonTimes.alwaysDown
          ? '全天未升'
          : '无月落';

      days.push({
        index: i,
        dateStr,
        tempMin: isNum(daily.temperature_2m_min && daily.temperature_2m_min[i])
          ? round(daily.temperature_2m_min[i], 0)
          : null,
        tempMax: isNum(daily.temperature_2m_max && daily.temperature_2m_max[i])
          ? round(daily.temperature_2m_max[i], 0)
          : null,
        cloudPct,
        clearPct,
        precipSumMm: isNum(daily.precipitation_sum && daily.precipitation_sum[i])
          ? round(daily.precipitation_sum[i], 1)
          : 0,
        precipProbMax: isNum(
          daily.precipitation_probability_max && daily.precipitation_probability_max[i]
        )
          ? round(daily.precipitation_probability_max[i], 0)
          : null,
        weatherCode: code,
        weatherText: CONFIG.weatherCodes[code] || '—',
        sunriseTime: sunrise ? sunrise.eventTime : '—',
        sunsetTime: sunset ? sunset.eventTime : '—',
        moonriseTime,
        moonsetTime,
        moonPhaseName: moonIllum.phaseName,
        moonIlluminationPct: moonIllum.illuminationPct,
        bestScore,
        bestLevel: getLevel(bestScore),
        sunrise,
        sunset,
      });
    }

    return {
      city: rawPayload.city,
      source: rawPayload.source || {
        ...CONFIG.sources['open-meteo'],
        estimatedCloudLayers: false,
        singlePointOnly: false,
      },
      fetchedAt: rawPayload.fetchedAt,
      fromCache: Boolean(rawPayload.fromCache),
      airAvailable: Boolean(rawPayload.airAvailable),
      days,
    };
  }

  /**
   * 生成便于阅读、复制与排查的精简气象报文文本 / JSON 对象
   */
  function buildBulletinObject(city, day, eventData, source) {
    return {
      station: `${city.name} (${city.latitude}, ${city.longitude})`,
      data_source: source ? source.name : CONFIG.sources['open-meteo'].name,
      timezone: city.timezone,
      elevation_m: isNum(city.elevation) ? round(city.elevation, 0) : null,
      event: `${day.dateStr} ${eventData.eventTime} ${eventData.kindLabel}`,
      solar_azimuth: `${eventData.azimuth.bearingDeg}° (${eventData.azimuth.compass})`,
      probability_pct: eventData.probability,
      grade: eventData.level.label,
      windows: eventData.windows,
      local_metrics: eventData.metrics,
      ray_path_km: eventData.rayPath.map((p) => ({
        dist_km: p.distanceKm,
        lat: p.latitude,
        lon: p.longitude,
        low_pct: p.lowCloud,
        mid_pct: p.midCloud,
        high_pct: p.highCloud,
        precip_prob_pct: p.precipProb,
        blockage_pct: p.blockage,
      })),
      scoring_breakdown: eventData.breakdown,
      summary: eventData.summary,
    };
  }

  const AfterglowScoring = {
    evaluateForecast,
    evaluateEvent,
    buildBulletinObject,
    getLevel,
    formatLocalHHMM,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = AfterglowScoring;
  } else {
    root.AfterglowScoring = AfterglowScoring;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
