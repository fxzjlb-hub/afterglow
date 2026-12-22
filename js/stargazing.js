/**
 * 拍星适宜度预测引擎（Stargazing Predictor）
 * 综合评估：
 *  1) 夜间云量（权重 40%）
 *  2) 降水风险（权重 15%）
 *  3) 光污染 Bortle 等级（权重 20%）
 *  4) 月光干扰（月相照度 + 月升/月落夜间在空时长，权重 13%）
 *  5) 视宁度 Seeing（250/300 hPa 高空急流 + 850 hPa/地面风切变，权重 7%）
 *  6) 大气透明度（能见度 / 湿度 / AOD，权重 5%）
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
  const SCORING =
    typeof module !== 'undefined' && module.exports
      ? require('./scoring.js')
      : root.AfterglowScoring;

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function isNum(v) {
    return typeof v === 'number' && Number.isFinite(v);
  }

  function round(v, d) {
    if (!isNum(v)) return null;
    const p = Math.pow(10, d || 0);
    return Math.round(v * p) / p;
  }

  function avg(arr) {
    const valid = arr.filter(isNum);
    if (valid.length === 0) return null;
    return valid.reduce((a, b) => a + b, 0) / valid.length;
  }

  function maxVal(arr) {
    const valid = arr.filter(isNum);
    if (valid.length === 0) return null;
    return Math.max(...valid);
  }

  function getStargazingLevel(score) {
    for (let i = 0; i < CONFIG.stargazingLevels.length; i++) {
      if (score >= CONFIG.stargazingLevels[i].min) return CONFIG.stargazingLevels[i];
    }
    return CONFIG.stargazingLevels[CONFIG.stargazingLevels.length - 1];
  }

  function getBortleMeta(bortleClass) {
    const cls = clamp(Math.round(bortleClass || 5), 1, 9);
    return CONFIG.bortleScale[cls - 1];
  }

  /**
   * 评估视宁度（1-5 级，5 级最佳；输出估算角秒）
   * 依据 250/300 hPa 急流风速（km/h -> m/s）与低空风切变
   */
  function evaluateSeeing(jet250Kmh, jet300Kmh, wind850Kmh, wind10Kmh) {
    const jetKmh = isNum(jet250Kmh) && isNum(jet300Kmh)
      ? Math.max(jet250Kmh, jet300Kmh)
      : isNum(jet250Kmh)
        ? jet250Kmh
        : isNum(jet300Kmh)
          ? jet300Kmh
          : null;

    if (isNum(jetKmh)) {
      const jetMs = jetKmh / 3.6;
      const shearMs = isNum(wind850Kmh) && isNum(wind10Kmh)
        ? Math.abs(wind850Kmh - wind10Kmh) / 3.6
        : 0;
      const effJet = jetMs + shearMs * 0.35;

      let rating = 3;
      let arcsec = '1.8″';
      let label = '中等';
      let score = 68;
      if (effJet <= 15) {
        rating = 5;
        arcsec = '< 1.0″';
        label = '极佳';
        score = 96;
      } else if (effJet <= 23) {
        rating = 4;
        arcsec = '1.0–1.5″';
        label = '良好';
        score = 82;
      } else if (effJet <= 33) {
        rating = 3;
        arcsec = '1.5–2.2″';
        label = '中等';
        score = 64;
      } else if (effJet <= 45) {
        rating = 2;
        arcsec = '2.2–3.2″';
        label = '偏弱';
        score = 42;
      } else {
        rating = 1;
        arcsec = '> 3.2″';
        label = '较差';
        score = 22;
      }
      return {
        rating,
        label,
        arcsec,
        score,
        jetMs: round(jetMs, 1),
        sourceNote: `急流 ${round(jetMs, 1)} m/s`,
      };
    }

    // 备用源无高空风时按地面风速估算
    const surfMs = isNum(wind10Kmh) ? wind10Kmh / 3.6 : 4;
    const rating = surfMs < 3 ? 4 : surfMs < 7 ? 3 : 2;
    return {
      rating,
      label: rating >= 4 ? '良好(估)' : rating === 3 ? '中等(估)' : '偏弱(估)',
      arcsec: rating >= 4 ? '~1.4″' : rating === 3 ? '~2.0″' : '> 2.8″',
      score: rating >= 4 ? 76 : rating === 3 ? 60 : 40,
      jetMs: null,
      sourceNote: `近地风 ${round(surfMs, 1)} m/s`,
    };
  }

  /**
   * 评估夜间透明度（1-5 级）
   */
  function evaluateTransparency(visMeters, humidity, aod) {
    const visKm = isNum(visMeters) ? visMeters / 1000 : 12;
    const hum = isNum(humidity) ? humidity : 55;
    let score = 75;

    if (visKm >= 20) score = 95;
    else if (visKm >= 12) score = 82;
    else if (visKm >= 6) score = 60;
    else if (visKm >= 3) score = 36;
    else score = 16;

    if (hum > 82) score -= (hum - 82) * 1.4;
    if (isNum(aod)) {
      if (aod <= 0.15) score += 6;
      else if (aod > 0.45) score -= (aod - 0.45) * 35;
    }
    score = clamp(Math.round(score), 10, 100);
    const label = score >= 80 ? '通透' : score >= 60 ? '良好' : score >= 40 ? '一般' : '浑浊';
    return { score, label, visKm: round(visKm, 1), humidity: round(hum, 0), aod: round(aod, 2) };
  }

  /**
   * 评估指定夜晚（dateStr 当晚 20:00 ~ 次日 05:00）的拍星适宜度
   */
  function evaluateNight(rawPayload, dayIndex, bortleInfo) {
    const localWeather = rawPayload.weatherList[0];
    const h = localWeather.hourly;
    const aH = rawPayload.airData ? rawPayload.airData.hourly : null;
    const dates = localWeather.daily.time;
    const dateStr = dates[dayIndex];
    const nextDateStr = dates[dayIndex + 1] || null;
    const utcOffset = rawPayload.city.utcOffsetSeconds || 0;
    const lat = rawPayload.city.latitude;
    const lng = rawPayload.city.longitude;

    // 采集当晚 20:00~23:00 及次日 00:00~05:00 的逐小时索引
    const nightKeys = [];
    for (let hr = 20; hr <= 23; hr++) {
      nightKeys.push(`${dateStr}T${String(hr).padStart(2, '0')}:00`);
    }
    if (nextDateStr) {
      for (let hr = 0; hr <= 5; hr++) {
        nightKeys.push(`${nextDateStr}T${String(hr).padStart(2, '0')}:00`);
      }
    }

    const indices = nightKeys
      .map((k) => h.time.indexOf(k))
      .filter((i) => i >= 0);

    const pick = (obj, field) =>
      obj && Array.isArray(obj[field]) ? indices.map((i) => obj[field][i]) : [];

    const avgCloud = avg(pick(h, 'cloud_cover'));
    const maxPrecipProb = maxVal(pick(h, 'precipitation_probability'));
    const totalPrecip = pick(h, 'precipitation').filter(isNum).reduce((a, b) => a + b, 0);
    const avgHumidity = avg(pick(h, 'relative_humidity_2m'));
    const avgVis = avg(pick(h, 'visibility'));
    const avgTemp = avg(pick(h, 'temperature_2m'));
    const avgWind10 = avg(pick(h, 'wind_speed_10m'));
    const avgWind850 = avg(pick(h, 'wind_speed_850hPa'));
    const avgWind300 = avg(pick(h, 'wind_speed_300hPa'));
    const avgWind250 = avg(pick(h, 'wind_speed_250hPa'));
    const avgAod = aH ? avg(pick(aH, 'aerosol_optical_depth')) : null;

    // 天文黑夜与月相 / 月升月落
    const sunToday = SUN.getTimesForDateString(dateStr, lat, lng, utcOffset);
    const sunNext = nextDateStr
      ? SUN.getTimesForDateString(nextDateStr, lat, lng, utcOffset)
      : sunToday;
    const astroDarkStart = sunToday.astronomicalDusk || sunToday.dusk || sunToday.sunset;
    const astroDarkEnd = sunNext.astronomicalDawn || sunNext.dawn || sunNext.sunrise;

    const [y, m, d] = dateStr.split('-').map(Number);
    const midnightUtcMs = Date.UTC(y, m - 1, d, 23, 0, 0) - utcOffset * 1000;
    const moonIllum = SUN.getMoonIllumination(new Date(midnightUtcMs));
    const moonToday = SUN.getMoonTimesForDateString(dateStr, lat, lng, utcOffset);
    const moonNext = nextDateStr
      ? SUN.getMoonTimesForDateString(nextDateStr, lat, lng, utcOffset)
      : null;

    // 逐小时采样夜间（20:00–05:00）月亮在地平线以上的比例，精确衡量月光实际干扰
    let moonUpCount = 0;
    let bestWindowHours = [];
    for (let k = 0; k < nightKeys.length; k++) {
      const [dPart, tPart] = nightKeys[k].split('T');
      const [yy, mm, dd] = dPart.split('-').map(Number);
      const hh = Number(tPart.slice(0, 2));
      const slotUtcMs = Date.UTC(yy, mm - 1, dd, hh, 30, 0) - utcOffset * 1000;
      const mPos = SUN.getMoonPosition(new Date(slotUtcMs), lat, lng);
      const isMoonUp = mPos.altitudeDeg > 2;
      if (isMoonUp) moonUpCount++;

      const idx = h.time.indexOf(nightKeys[k]);
      const cVal = idx >= 0 && isNum(h.cloud_cover[idx]) ? h.cloud_cover[idx] : 50;
      const pVal = idx >= 0 && isNum(h.precipitation_probability[idx]) ? h.precipitation_probability[idx] : 0;
      const moonPenalty = isMoonUp ? moonIllum.fraction * 40 : 0;
      const hourScore = 100 - cVal * 0.85 - pVal * 0.4 - moonPenalty;
      bestWindowHours.push({ label: `${String(hh).padStart(2, '0')}:00`, hourScore, isMoonUp, cloud: cVal });
    }

    const moonUpRatio = nightKeys.length > 0 ? moonUpCount / nightKeys.length : 0.5;

    // 计算最佳连续 2 小时拍摄窗口
    let bestStartIdx = 0;
    let bestPairScore = -999;
    for (let i = 0; i < bestWindowHours.length - 1; i++) {
      const ps = (bestWindowHours[i].hourScore + bestWindowHours[i + 1].hourScore) / 2;
      if (ps > bestPairScore) {
        bestPairScore = ps;
        bestStartIdx = i;
      }
    }
    const bestWindowText =
      bestWindowHours.length >= 2
        ? `${bestWindowHours[bestStartIdx].label} – ${bestWindowHours[Math.min(bestStartIdx + 2, bestWindowHours.length - 1)].label}`
        : '—';

    // 各子项得分
    const cloudVal = isNum(avgCloud) ? avgCloud : 50;
    const cloudScore = clamp(100 - cloudVal * 1.12, 0, 100);

    const ppVal = isNum(maxPrecipProb) ? maxPrecipProb : 0;
    let rainScore = clamp(100 - ppVal * 1.15 - totalPrecip * 22, 0, 100);

    const bortleCls = bortleInfo && isNum(bortleInfo.cls) ? bortleInfo.cls : 6;
    const bortleMeta = getBortleMeta(bortleCls);
    const bortleScoreMap = [100, 96, 90, 82, 70, 56, 42, 28, 16];
    const bortleScore = bortleScoreMap[bortleMeta.cls - 1];

    // 月光干扰评分：新月或月亮不在天上时接近满分
    const moonScore = clamp(Math.round(100 - moonIllum.fraction * moonUpRatio * 88), 10, 100);

    const seeing = evaluateSeeing(avgWind250, avgWind300, avgWind850, avgWind10);
    const transparency = evaluateTransparency(avgVis, avgHumidity, avgAod);

    let rawTotal =
      cloudScore * 0.4 +
      rainScore * 0.15 +
      bortleScore * 0.2 +
      moonScore * 0.13 +
      seeing.score * 0.07 +
      transparency.score * 0.05;

    // 物理硬约束：厚云或明显降雨直接压制
    let gate = 1;
    if (cloudVal >= 85) gate *= 0.32;
    else if (cloudVal >= 68) gate *= 0.62;
    if (totalPrecip >= 0.8 || ppVal >= 75) gate *= 0.45;

    const score = Math.round(clamp(rawTotal * gate, 2, 98));
    const level = getStargazingLevel(score);

    // 一句话拍星建议
    let summary = '';
    if (ppVal >= 70) {
      summary = `夜间降水概率高（${round(ppVal, 0)}%），云层遮蔽星空，不建议外出拍星。`;
    } else if (totalPrecip >= 0.5) {
      summary = `夜间预计有降水（累计 ${round(totalPrecip, 1)} mm），云层较厚，不建议外出拍星。`;
    } else if (cloudVal >= 70) {
      summary = `夜间平均云量达 ${round(cloudVal, 0)}%，天空大部被遮挡，难以拍到星点。`;
    } else if (score >= 76) {
      summary = `云量低（${round(cloudVal, 0)}%）、视宁度${seeing.label}，${bortleMeta.label}环境下极适宜星空与银河拍摄。`;
    } else if (bortleMeta.cls >= 8 && cloudVal < 35) {
      summary = `今夜晴朗少云，但当地光污染偏重（Bortle ${bortleMeta.cls}），建议驱车前往周边暗夜区或拍亮星/行星。`;
    } else if (moonIllum.illuminationPct >= 75 && moonUpRatio >= 0.6) {
      summary = `云况尚可，但${moonIllum.phaseName}（照度 ${moonIllum.illuminationPct}%）月光较强，更适合拍星轨、月景或行星。`;
    } else {
      summary = `夜间云量约 ${round(cloudVal, 0)}%，视宁度${seeing.label}，可在 ${bestWindowText} 窗口尝试观星拍摄。`;
    }

    const moonriseStr = moonToday.rise
      ? SCORING.formatLocalHHMM(moonToday.rise, utcOffset)
      : moonToday.alwaysUp
        ? '全天在空'
        : '无月升';
    const moonsetDate =
      moonToday.set && (!moonToday.rise || moonToday.set > moonToday.rise)
        ? moonToday.set
        : moonNext && moonNext.set
          ? moonNext.set
          : moonToday.set;
    const moonsetStr = moonsetDate
      ? SCORING.formatLocalHHMM(moonsetDate, utcOffset)
      : moonToday.alwaysDown
        ? '全天未升'
        : '—';

    const localDaily = localWeather.daily || {};
    const tempMin =
      Array.isArray(localDaily.temperature_2m_min) && isNum(localDaily.temperature_2m_min[dayIndex])
        ? round(localDaily.temperature_2m_min[dayIndex], 0)
        : null;
    const tempMax =
      Array.isArray(localDaily.temperature_2m_max) && isNum(localDaily.temperature_2m_max[dayIndex])
        ? round(localDaily.temperature_2m_max[dayIndex], 0)
        : null;
    const precipSumMm =
      Array.isArray(localDaily.precipitation_sum) && isNum(localDaily.precipitation_sum[dayIndex])
        ? round(localDaily.precipitation_sum[dayIndex], 1)
        : round(totalPrecip, 1);

    return {
      index: dayIndex,
      dateStr,
      score,
      level,
      summary,
      tempMin,
      tempMax,
      astroDarkWindow: `${SCORING.formatLocalHHMM(astroDarkStart, utcOffset)} – ${SCORING.formatLocalHHMM(astroDarkEnd, utcOffset)}`,
      bestWindow: bestWindowText,
      bortle: {
        ...bortleMeta,
        source: bortleInfo && bortleInfo.source ? bortleInfo.source : '默认估算',
      },
      clouds: {
        avgPct: round(cloudVal, 0),
        clearPct: round(100 - cloudVal, 0),
        maxPrecipProb: round(ppVal, 0),
        totalPrecipMm: round(totalPrecip, 1),
        precipSumMm,
      },
      moon: {
        phaseName: moonIllum.phaseName,
        illuminationPct: moonIllum.illuminationPct,
        moonrise: moonriseStr,
        moonset: moonsetStr,
        upRatioPct: Math.round(moonUpRatio * 100),
      },
      seeing,
      transparency,
      tempNight: round(avgTemp, 1),
    };
  }

  /**
   * 评估未来 10 晚拍星预报（按可用预报天数生成，最多 10 晚）
   */
  function evaluateStargazing(rawPayload, bortleInfo) {
    const dates = rawPayload.weatherList[0].daily.time || [];
    const count = Math.min(10, dates.length);
    const nights = [];
    for (let i = 0; i < count; i++) {
      nights.push(evaluateNight(rawPayload, i, bortleInfo));
    }
    return {
      city: rawPayload.city,
      source: rawPayload.source,
      nights,
    };
  }

  const AfterglowStargazing = {
    evaluateStargazing,
    evaluateNight,
    evaluateSeeing,
    getBortleMeta,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = AfterglowStargazing;
  } else {
    root.AfterglowStargazing = AfterglowStargazing;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
