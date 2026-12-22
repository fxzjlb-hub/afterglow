/**
 * 轻量 SVG 可视化组件（无图表库依赖）
 * - 光路遮挡剖面图：展示 250km -> 150km -> 60km -> 本地的云层分布与低仰角光线路径
 */
(function (root) {
  'use strict';

  function esc(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderRayPathSvg(eventData) {
    if (!eventData || !Array.isArray(eventData.rayPath) || eventData.rayPath.length === 0) {
      return '';
    }

    // 排列顺序：左 250km（太阳来向） -> 右 0km（观测点）
    const ordered = [...eventData.rayPath].sort((a, b) => b.distanceKm - a.distanceKm);
    const width = 620;
    const height = 196;
    const padLeft = 92;
    const padRight = 56;
    const spanX = width - padLeft - padRight;
    const groundY = 152;
    const highY = 36;
    const midY = 74;
    const lowY = 114;

    const accent = eventData.level.color;
    const isRise = eventData.kind === 'sunrise';
    const sunLabel = isRise ? `日出方向 · ${eventData.azimuth.compass} ${eventData.azimuth.bearingDeg}°` : `日落方向 · ${eventData.azimuth.compass} ${eventData.azimuth.bearingDeg}°`;
    const gradId = `rayGrad-${eventData.kind}`;

    const xs = ordered.map((_, idx) => padLeft + (spanX / Math.max(1, ordered.length - 1)) * idx);

    // 绘制低/中/高云团示意矩形
    let cloudsMarkup = '';
    ordered.forEach((pt, idx) => {
      const cx = xs[idx];
      const layers = [
        { y: highY, pct: pt.highCloud || 0, h: 11, fill: 'var(--cloud-high)' },
        { y: midY, pct: pt.midCloud || 0, h: 13, fill: 'var(--cloud-mid)' },
        { y: lowY, pct: pt.lowCloud || 0, h: 16, fill: 'var(--cloud-low)' },
      ];
      layers.forEach((layer) => {
        if (layer.pct <= 2) return;
        const w = 18 + (layer.pct / 100) * 62;
        const op = 0.2 + (layer.pct / 100) * 0.72;
        cloudsMarkup += `<rect x="${(cx - w / 2).toFixed(1)}" y="${(layer.y - layer.h / 2).toFixed(1)}" width="${w.toFixed(1)}" height="${layer.h}" rx="${layer.h / 2}" fill="${layer.fill}" fill-opacity="${op.toFixed(2)}" />`;
      });

      // 遮挡指示圆点与标签
      const bColor = pt.blockage >= 65 ? '#d9534f' : pt.blockage >= 35 ? '#d9913b' : '#3a9b72';
      cloudsMarkup += `<circle cx="${cx.toFixed(1)}" cy="${groundY}" r="3.5" fill="${bColor}" />`;
      cloudsMarkup += `<text x="${cx.toFixed(1)}" y="${groundY + 18}" text-anchor="middle" class="svg-label-strong">${esc(pt.distanceKm === 0 ? '观测点' : `${pt.distanceKm} km`)}</text>`;
      cloudsMarkup += `<text x="${cx.toFixed(1)}" y="${groundY + 32}" text-anchor="middle" class="svg-label-muted">遮挡 ${pt.blockage}%</text>`;
    });

    // 低仰角阳光穿过 250km -> 照亮观测点中高云底
    const rayOpacity = Math.max(0.18, Math.min(0.95, 1 - eventData.avgBlockage / 115));
    const localX = xs[xs.length - 1];

    return `
      <svg class="ray-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(sunLabel)}光路云层示意图">
        <defs>
          <linearGradient id="${gradId}" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stop-color="${accent}" stop-opacity="${rayOpacity.toFixed(2)}" />
            <stop offset="70%" stop-color="#f2b165" stop-opacity="${(rayOpacity * 0.85).toFixed(2)}" />
            <stop offset="100%" stop-color="${accent}" stop-opacity="${(rayOpacity * 0.65).toFixed(2)}" />
          </linearGradient>
        </defs>

        <!-- 参考高度线 -->
        <line x1="42" y1="${highY}" x2="${width - 14}" y2="${highY}" class="svg-grid-line" />
        <line x1="42" y1="${midY}" x2="${width - 14}" y2="${midY}" class="svg-grid-line" />
        <line x1="42" y1="${lowY}" x2="${width - 14}" y2="${lowY}" class="svg-grid-line" />
        <line x1="42" y1="${groundY}" x2="${width - 14}" y2="${groundY}" class="svg-ground-line" />

        <!-- 层高标注 -->
        <text x="8" y="${highY + 3}" class="svg-layer-tag">高云</text>
        <text x="8" y="${midY + 3}" class="svg-layer-tag">中云</text>
        <text x="8" y="${lowY + 3}" class="svg-layer-tag">低云</text>

        <!-- 太阳光束 -->
        <line x1="28" y1="${groundY - 4}" x2="${localX}" y2="${highY + 8}" stroke="url(#${gradId})" stroke-width="4" stroke-linecap="round" />
        <line x1="28" y1="${groundY - 4}" x2="${localX}" y2="${midY + 2}" stroke="url(#${gradId})" stroke-width="2.2" stroke-dasharray="5 4" stroke-linecap="round" opacity="0.7" />
        <circle cx="28" cy="${groundY - 4}" r="9" fill="${accent}" opacity="0.92" />

        <!-- 云层与采样点 -->
        ${cloudsMarkup}

        <!-- 方位角提示 -->
        <text x="${width - 10}" y="16" text-anchor="end" class="svg-label-muted">${esc(sunLabel)}</text>
      </svg>
    `;
  }

  /**
   * 渲染云占比小圆圈（迷你饼状图 SVG）
   * 暖金 = 晴空占比，灰蓝 = 云量占比
   */
  function renderCloudPieSvg(cloudPct) {
    const pct = Math.max(0, Math.min(100, Number(cloudPct) || 0));
    const r = 6;
    const c = 2 * Math.PI * r;
    const dash = ((pct / 100) * c).toFixed(2);
    return `
      <svg class="cloud-pie-svg" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="11" class="pie-clear-bg" />
        <circle
          cx="12"
          cy="12"
          r="${r}"
          fill="none"
          class="pie-cloud-slice"
          stroke-width="12"
          stroke-dasharray="${dash} ${c.toFixed(2)}"
          transform="rotate(-90 12 12)"
        />
        <circle cx="12" cy="12" r="11" fill="none" class="pie-ring" stroke-width="1" />
      </svg>
    `;
  }

  /**
   * 渲染横向排列的 10 日天气图表（支持霞光 / 拍星两种按需展示模式）
   * - 气温最值：统一 10 日刻度竖向渐变条
   * - 云占比：迷你饼状图圆圈
   * - 按需展示：霞光模式展示朝/晚霞与日出日落（不展示视宁度）；拍星模式展示拍星适宜度、视宁度与月出月落
   */
  function renderHorizontalTenDayChart(items, options) {
    if (!Array.isArray(items) || items.length === 0) return '';
    const mode = options.mode; // 'afterglow' | 'stargazing'
    const selectedIndex = Number(options.selectedIndex) || 0;
    const getDayLabel = options.getDayLabel;

    const mins = items.map((d) => d.tempMin).filter((v) => typeof v === 'number');
    const maxs = items.map((d) => d.tempMax).filter((v) => typeof v === 'number');
    const globalMin = mins.length ? Math.min(...mins) : 0;
    const globalMax = maxs.length ? Math.max(...maxs) : 20;
    const tempSpan = Math.max(1, globalMax - globalMin);

    const attrName = mode === 'afterglow' ? 'data-day-index' : 'data-night-index';

    const colsHtml = items
      .map((item) => {
        const isActive = item.index === selectedIndex;
        const label = getDayLabel(item.dateStr, item.index);
        const [, mm, dd] = item.dateStr.split('-');
        const shortDate = `${Number(mm)}/${Number(dd)}`;

        // 竖向气温条定位（底部为 globalMin，顶部为 globalMax）
        const hasTemps = typeof item.tempMin === 'number' && typeof item.tempMax === 'number';
        const bottomPct = hasTemps ? ((item.tempMin - globalMin) / tempSpan) * 100 : 20;
        const heightPct = hasTemps
          ? Math.max(12, ((item.tempMax - item.tempMin) / tempSpan) * 100)
          : 40;

        // 云占比与降雨
        const cloudPct =
          mode === 'afterglow'
            ? (typeof item.cloudPct === 'number' ? item.cloudPct : 50)
            : (item.clouds && typeof item.clouds.avgPct === 'number' ? item.clouds.avgPct : 50);
        const precipProb =
          mode === 'afterglow'
            ? (typeof item.precipProbMax === 'number' ? item.precipProbMax : 0)
            : (item.clouds && typeof item.clouds.maxPrecipProb === 'number' ? item.clouds.maxPrecipProb : 0);
        const precipMm =
          mode === 'afterglow'
            ? (item.precipSumMm || 0)
            : (item.clouds && item.clouds.precipSumMm ? item.clouds.precipSumMm : 0);
        const isWet = precipProb >= 40 || precipMm >= 0.5;

        let scoreBlock = '';
        let tailBlock = '';

        if (mode === 'afterglow') {
          const rScore = item.sunrise ? item.sunrise.probability : 0;
          const sScore = item.sunset ? item.sunset.probability : 0;
          const rColor = item.sunrise ? item.sunrise.level.color : '#708299';
          const sColor = item.sunset ? item.sunset.level.color : '#708299';
          scoreBlock = `
            <div class="h10-scores">
              <div class="h10-score-line"><span class="h10-dot" style="background:${rColor}"></span>朝 ${rScore}%</div>
              <div class="h10-score-line"><span class="h10-dot" style="background:${sColor}"></span>晚 ${sScore}%</div>
            </div>
          `;
          tailBlock = `
            <div class="h10-astro" title="日出 / 日落">
              <div>升 ${esc(item.sunriseTime || '—')}</div>
              <div>落 ${esc(item.sunsetTime || '—')}</div>
            </div>
          `;
        } else {
          const sColor = item.level ? item.level.color : '#4f9cf9';
          const seeingLabel = item.seeing ? item.seeing.label : '—';
          const seeingClass =
            item.seeing && item.seeing.rating >= 4
              ? 'is-good'
              : item.seeing && item.seeing.rating <= 2
                ? 'is-poor'
                : '';
          scoreBlock = `
            <div class="h10-scores">
              <div class="h10-star-pill" style="--pill-c:${sColor}">${item.score}%</div>
            </div>
          `;
          tailBlock = `
            <div class="h10-seeing ${seeingClass}" title="视宁度 ${esc(item.seeing ? item.seeing.arcsec : '')}">
              视 ${esc(seeingLabel)}
            </div>
            <div class="h10-astro" title="月出 / 月落 · ${esc(item.moon.phaseName)} ${item.moon.illuminationPct}%">
              <div>升 ${esc(item.moon.moonrise)}</div>
              <div>落 ${esc(item.moon.moonset)}</div>
              <div class="h10-moon-pct">月 ${item.moon.illuminationPct}%</div>
            </div>
          `;
        }

        return `
          <button
            type="button"
            class="h10-col ${isActive ? 'is-active' : ''}"
            ${attrName}="${item.index}"
            role="option"
            aria-selected="${isActive ? 'true' : 'false'}"
          >
            <div class="h10-head">
              <span class="h10-day">${esc(label)}</span>
              <span class="h10-date">${esc(shortDate)}</span>
            </div>

            ${scoreBlock}

            <div class="h10-vtemp" aria-label="最高 ${hasTemps ? item.tempMax + '°' : '—'} 最低 ${hasTemps ? item.tempMin + '°' : '—'}">
              <span class="h10-hi">${hasTemps ? item.tempMax + '°' : '—'}</span>
              <div class="h10-vtrack">
                <div class="h10-vfill" style="bottom:${bottomPct.toFixed(1)}%;height:${heightPct.toFixed(1)}%"></div>
              </div>
              <span class="h10-lo">${hasTemps ? item.tempMin + '°' : '—'}</span>
            </div>

            <div class="h10-cloud" title="云量 ${cloudPct}% · 晴空 ${100 - cloudPct}%">
              ${renderCloudPieSvg(cloudPct)}
              <span class="h10-micro">云 ${cloudPct}%</span>
            </div>

            <div class="h10-rain ${isWet ? 'is-wet' : ''}" title="降水概率 ${precipProb}% · 降水量 ${precipMm} mm">
              <span>雨 ${precipProb}%</span>
              ${precipMm > 0 ? `<span class="h10-micro">${precipMm}mm</span>` : ''}
            </div>

            ${tailBlock}
          </button>
        `;
      })
      .join('');

    return `<div class="h10-grid">${colsHtml}</div>`;
  }

  function renderWeatherIconSvg(code, isNight) {
    const c = Number(code);
    // 降水 / 雷暴
    if ((c >= 51 && c <= 67) || (c >= 80 && c <= 82) || c >= 95) {
      return '<svg class="mx-wicon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 14.5h10.2a3.3 3.3 0 0 0 .4-6.57A4.8 4.8 0 0 0 7.7 7.1a3.7 3.7 0 0 0-1.2 7.4Z" fill="#9fb0c8"/><path d="M9 17.5 8 20M13 17.5 12 20M17 17.5 16 20" stroke="#5ca7f6" stroke-width="1.8" stroke-linecap="round"/></svg>';
    }
    // 雪
    if ((c >= 71 && c <= 77) || c === 85 || c === 86) {
      return '<svg class="mx-wicon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 14.5h10.2a3.3 3.3 0 0 0 .4-6.57A4.8 4.8 0 0 0 7.7 7.1a3.7 3.7 0 0 0-1.2 7.4Z" fill="#b4c4d8"/><circle cx="9.5" cy="18.5" r="1.2" fill="#dbeafe"/><circle cx="14.5" cy="18.5" r="1.2" fill="#dbeafe"/></svg>';
    }
    // 阴天 / 雾
    if (c === 3 || c === 45 || c === 48) {
      return '<svg class="mx-wicon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6.2 16.5h11a3.4 3.4 0 0 0 .5-6.76A5 5 0 0 0 8 8.7a3.9 3.9 0 0 0-1.8 7.8Z" fill="#94a3b8"/></svg>';
    }
    // 局部多云
    if (c === 1 || c === 2) {
      if (isNight) {
        return '<svg class="mx-wicon" viewBox="0 0 24 24" aria-hidden="true"><path d="M15.8 6.3a5.2 5.2 0 0 0 3.7 4.7 4.8 4.8 0 1 1-3.7-4.7Z" fill="#cbd5f5"/><path d="M5.8 18h9.6a2.8 2.8 0 0 0 .4-5.57 4.1 4.1 0 0 0-7.9-.7A3.1 3.1 0 0 0 5.8 18Z" fill="#94a3b8"/></svg>';
      }
      return '<svg class="mx-wicon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="15.5" cy="8.5" r="3.6" fill="#f5b14c"/><path d="M5.5 17.8h9.8a2.9 2.9 0 0 0 .4-5.76 4.2 4.2 0 0 0-8.1-.7A3.2 3.2 0 0 0 5.5 17.8Z" fill="#cbd5e1"/></svg>';
    }
    // 晴
    if (isNight) {
      return '<svg class="mx-wicon" viewBox="0 0 24 24" aria-hidden="true"><path d="M14.8 5.2a6.6 6.6 0 1 0 4.8 10.6 5.4 5.4 0 0 1-4.8-10.6Z" fill="#dbe4ff"/><path d="M9.2 6.8l.5 1.3 1.3.5-1.3.5-.5 1.3-.5-1.3-1.3-.5 1.3-.5Z" fill="#e2e8f0"/></svg>';
    }
    return '<svg class="mx-wicon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.6" fill="#f5b14c"/><path d="M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2M6 6l1.4 1.4M16.6 16.6 18 18M18 6l-1.4 1.4M7.4 16.6 6 18" stroke="#f5b14c" stroke-width="1.6" stroke-linecap="round"/></svg>';
  }

  function getHumidityTone(hum) {
    if (hum === null) return 'tone-none';
    if (hum < 50) return 'tone-green';
    if (hum < 75) return 'tone-yellow';
    if (hum < 88) return 'tone-orange';
    return 'tone-red';
  }

  function getAodTone(aod) {
    if (aod === null) return 'tone-none';
    if (aod < 0.12) return 'tone-green';
    if (aod <= 0.2) return 'tone-yellow';
    if (aod <= 0.45) return 'tone-orange';
    return 'tone-red';
  }

  function getSeeingTone(rating) {
    if (rating >= 4) return 'tone-green';
    if (rating === 3) return 'tone-yellow';
    if (rating === 2) return 'tone-orange';
    return 'tone-red';
  }

  function getTimePillTone(cloud, precipProb, isNight, mode, isSunEdge) {
    if (mode === 'afterglow' && isSunEdge) return 'tone-orange';
    if (precipProb >= 50) return 'tone-red';
    if (cloud <= 35) return 'tone-green';
    if (cloud <= 70) return 'tone-yellow';
    return 'tone-muted';
  }

  /**
   * 渲染 24 小时逐时气象矩阵表（参考专业天文/摄影气象表格样式）
   * 左侧固定指标列 + 右侧 24 小时矩阵 + 太阳/月亮高度角 SVG 曲线 + 底部「更多预报」展开
   */
  function renderHourlyDetailPanel(rawPayload, dateStr, options) {
    if (!rawPayload || !rawPayload.weatherList || !rawPayload.weatherList[0]) return '';
    const h = rawPayload.weatherList[0].hourly;
    const aH = rawPayload.airData ? rawPayload.airData.hourly : null;
    if (!h || !Array.isArray(h.time)) return '';

    const mode = options.mode; // 'afterglow' | 'stargazing'
    const dayTitle = options.dayTitle || dateStr;
    const sunriseHour = options.sunriseHour;
    const sunsetHour = options.sunsetHour;
    const evalSeeing = options.evaluateSeeing;
    const sunMod = options.sunModule;
    const city = rawPayload.city || {};
    const lat = Number(city.latitude) || 39.9;
    const lng = Number(city.longitude) || 116.4;
    const utcOffset = Number.isFinite(city.utcOffsetSeconds) ? city.utcOffsetSeconds : 8 * 3600;

    const nowLocal = new Date(Date.now() + utcOffset * 1000);
    const todayStr = nowLocal.toISOString().slice(0, 10);
    const nowHour = nowLocal.getUTCHours();

    const slots = [];
    for (let i = 0; i < h.time.length; i++) {
      const tStr = h.time[i];
      if (!tStr || !tStr.startsWith(dateStr)) continue;
      const hourNum = Number(tStr.slice(11, 13));
      const aIdx = aH && Array.isArray(aH.time) ? aH.time.indexOf(tStr) : -1;

      const totalCloud = typeof h.cloud_cover?.[i] === 'number' ? Math.round(h.cloud_cover[i]) : null;
      const highCloud = typeof h.cloud_cover_high?.[i] === 'number' ? Math.round(h.cloud_cover_high[i]) : null;
      const midCloud = typeof h.cloud_cover_mid?.[i] === 'number' ? Math.round(h.cloud_cover_mid[i]) : null;
      const lowCloud = typeof h.cloud_cover_low?.[i] === 'number' ? Math.round(h.cloud_cover_low[i]) : null;
      const hum = typeof h.relative_humidity_2m?.[i] === 'number' ? Math.round(h.relative_humidity_2m[i]) : null;
      const aod = aIdx >= 0 && typeof aH.aerosol_optical_depth?.[aIdx] === 'number'
        ? Number(aH.aerosol_optical_depth[aIdx].toFixed(2))
        : null;
      const temp = typeof h.temperature_2m?.[i] === 'number' ? Math.round(h.temperature_2m[i]) : null;
      const pp = typeof h.precipitation_probability?.[i] === 'number' ? Math.round(h.precipitation_probability[i]) : 0;
      const precip = typeof h.precipitation?.[i] === 'number' ? Number(h.precipitation[i].toFixed(1)) : 0;
      const wind = typeof h.wind_speed_10m?.[i] === 'number' ? Math.round(h.wind_speed_10m[i]) : null;
      const visKm = typeof h.visibility?.[i] === 'number' ? Math.round(h.visibility[i] / 1000) : null;
      const wCode = h.weather_code?.[i];

      const [yy, mm, dd] = dateStr.split('-').map(Number);
      const slotUtcMs = Date.UTC(yy, mm - 1, dd, hourNum, 30, 0) - utcOffset * 1000;
      const slotDate = new Date(slotUtcMs);
      const sunAlt = sunMod ? sunMod.getPosition(slotDate, lat, lng).altitudeDeg : 0;
      const moonAlt = sunMod && sunMod.getMoonPosition ? sunMod.getMoonPosition(slotDate, lat, lng).altitudeDeg : -10;
      const isNight = sunAlt < -1;

      const seeing =
        mode === 'stargazing' && typeof evalSeeing === 'function'
          ? evalSeeing(
              h.wind_speed_250hPa?.[i],
              h.wind_speed_300hPa?.[i],
              h.wind_speed_850hPa?.[i],
              h.wind_speed_10m?.[i]
            )
          : null;

      slots.push({
        hourNum,
        label: dateStr === todayStr && hourNum === nowHour ? '现在' : String(hourNum).padStart(2, '0'),
        isSunEdge: hourNum === sunriseHour || hourNum === sunsetHour,
        isNight,
        wCode,
        totalCloud,
        highCloud,
        midCloud,
        lowCloud,
        hum,
        aod,
        temp,
        pp,
        precip,
        wind,
        visKm,
        sunAlt,
        moonAlt,
        seeing,
      });
    }

    if (slots.length === 0) return '';

    const colPitch = 40; // 36px cell + 4px gap
    const svgW = slots.length * colPitch - 4;
    const svgH = 68;
    const horizonY = 46;
    const altToY = (deg) => {
      // 地平线（0°）在 y = 46，天顶（75°）在 y = 6，下方留 22px 标出日月升落时间
      const clamped = Math.max(-4, Math.min(75, deg));
      return Number((horizonY - (clamped / 75) * 40).toFixed(1));
    };

    const buildPath = (key) => {
      let d = '';
      let penDown = false;
      slots.forEach((s, idx) => {
        const x = idx * colPitch + 18;
        const y = altToY(s[key]);
        if (s[key] > -3) {
          d += `${penDown ? ' L' : 'M'}${x} ${y}`;
          penDown = true;
        } else {
          penDown = false;
        }
      });
      return d;
    };

    const sunPath = buildPath('sunAlt');
    const moonPath = buildPath('moonAlt');

    // 在曲线地平线上精确标出日出/日落、月升/月落时间
    const parseHHMMToX = (hhmm) => {
      if (!hhmm || !/^\d{2}:\d{2}$/.test(hhmm)) return null;
      const [hh, mm] = hhmm.split(':').map(Number);
      const hourFloat = hh + mm / 60;
      const rawX = hourFloat * colPitch;
      return Math.max(26, Math.min(svgW - 26, Number(rawX.toFixed(1))));
    };

    const rawMarkers = [
      { kind: 'sun', label: `日出 ${options.sunriseTime || ''}`, time: options.sunriseTime, cls: 'mx-mk-sun' },
      { kind: 'sun', label: `日落 ${options.sunsetTime || ''}`, time: options.sunsetTime, cls: 'mx-mk-sun' },
      { kind: 'moon', label: `月升 ${options.moonriseTime || ''}`, time: options.moonriseTime, cls: 'mx-mk-moon' },
      { kind: 'moon', label: `月落 ${options.moonsetTime || ''}`, time: options.moonsetTime, cls: 'mx-mk-moon' },
    ]
      .map((m) => ({ ...m, x: parseHHMMToX(m.time) }))
      .filter((m) => m.x !== null)
      .sort((a, b) => a.x - b.x);

    // 若相邻标注间距过近，将后者错层标于地平线上方，避免文字重叠
    let lastBottomX = -999;
    const markersSvg = rawMarkers
      .map((m) => {
        const placeAbove = m.x - lastBottomX < 64;
        if (!placeAbove) lastBottomX = m.x;
        const textY = placeAbove ? horizonY - 8 : horizonY + 15;
        return `
          <circle cx="${m.x}" cy="${horizonY}" r="3" class="${m.cls}-dot" />
          <text x="${m.x}" y="${textY}" text-anchor="middle" class="mx-mk-text ${m.cls}-text">${esc(m.label)}</text>
        `;
      })
      .join('');

    const renderCloudCell = (val) => {
      if (val === null || val <= 0) return '<div class="mx-cell mx-dash">-</div>';
      const fillRatio = Math.max(12, Math.min(100, val));
      return `<div class="mx-cell mx-cloud-box" style="--c-fill:${fillRatio}%"><span>${val}</span></div>`;
    };

    const timeRow = slots
      .map((s) => {
        const tone = getTimePillTone(s.totalCloud || 0, s.pp, s.isNight, mode, s.isSunEdge);
        return `<div class="mx-cell mx-pill ${tone}">${esc(s.label)}</div>`;
      })
      .join('');

    const iconRow = slots
      .map((s) => `<div class="mx-cell">${renderWeatherIconSvg(s.wCode, s.isNight)}</div>`)
      .join('');

    const totalCloudRow = slots.map((s) => renderCloudCell(s.totalCloud)).join('');
    const highCloudRow = slots.map((s) => renderCloudCell(s.highCloud)).join('');
    const midCloudRow = slots.map((s) => renderCloudCell(s.midCloud)).join('');
    const lowCloudRow = slots.map((s) => renderCloudCell(s.lowCloud)).join('');

    const humRow = slots
      .map((s) =>
        s.hum === null
          ? '<div class="mx-cell mx-dash">-</div>'
          : `<div class="mx-cell mx-pill ${getHumidityTone(s.hum)}">${s.hum}</div>`
      )
      .join('');

    const aodRow = slots
      .map((s) =>
        s.aod === null
          ? '<div class="mx-cell mx-dash">-</div>'
          : `<div class="mx-cell mx-pill ${getAodTone(s.aod)}">${s.aod.toFixed(2)}</div>`
      )
      .join('');

    const seeingRow =
      mode === 'stargazing'
        ? slots
            .map((s) =>
              s.seeing
                ? `<div class="mx-cell mx-pill ${getSeeingTone(s.seeing.rating)}">${esc(s.seeing.label.slice(0, 2))}</div>`
                : '<div class="mx-cell mx-dash">-</div>'
            )
            .join('')
        : '';

    const tempRow = slots
      .map((s) => `<div class="mx-cell mx-num">${s.temp !== null ? s.temp + '°' : '-'}</div>`)
      .join('');

    const rainRow = slots
      .map((s) =>
        s.pp > 0
          ? `<div class="mx-cell mx-rain-val ${s.pp >= 40 ? 'is-wet' : ''}">${s.pp}</div>`
          : '<div class="mx-cell mx-dash">-</div>'
      )
      .join('');

    const windRow = slots
      .map((s) => `<div class="mx-cell mx-num">${s.wind !== null ? s.wind : '-'}</div>`)
      .join('');

    const visRow = slots
      .map((s) => `<div class="mx-cell mx-num">${s.visKm !== null ? s.visKm : '-'}</div>`)
      .join('');

    const moreId = `mxMore_${mode}`;

    const leftMainLabels = `
      <div class="mx-lrow">时间</div>
      <div class="mx-lrow">天气</div>
      <div class="mx-lrow">总云量 <small>%</small></div>
      <div class="mx-lrow mx-lrow-sub mx-tree-item">高云</div>
      <div class="mx-lrow mx-lrow-sub mx-tree-item">中云</div>
      <div class="mx-lrow mx-lrow-sub mx-tree-item is-last">低云</div>
      <div class="mx-lrow">湿度 <small>%</small></div>
      <div class="mx-lrow">气溶胶 <small>AOD</small></div>
      ${mode === 'stargazing' ? '<div class="mx-lrow">视宁度</div>' : ''}
      <div class="mx-lrow mx-lrow-curve mx-curve-legend">
        <span><i class="mx-line-sun"></i>太阳</span>
        <span><i class="mx-line-moon"></i>月亮</span>
      </div>
    `;

    const leftMoreLabels = `
      <div class="mx-lrow">气温 <small>°C</small></div>
      <div class="mx-lrow">降雨 <small>%</small></div>
      <div class="mx-lrow">风速 <small>km/h</small></div>
      <div class="mx-lrow">能见度 <small>km</small></div>
    `;

    return `
      <div class="mx-card">
        <div class="mx-topbar">
          <div class="mx-topbar-left">
            <span class="mx-label-dim">日期</span>
            <strong class="mx-date-title">${esc(dayTitle)}</strong>
          </div>
          <button type="button" class="hourly-close-btn" data-close-hourly="${mode}" aria-label="收起逐小时预报">收起</button>
        </div>

        <div class="mx-split">
          <div class="mx-left-col" aria-hidden="true">
            ${leftMainLabels}
            <div class="mx-more-left" data-more-group="${moreId}" hidden>${leftMoreLabels}</div>
          </div>

          <div class="mx-scroll">
            <div class="mx-right-col" style="--mx-cols:${slots.length}">
              <div class="mx-rrow"><div class="mx-cells">${timeRow}</div></div>
              <div class="mx-rrow"><div class="mx-cells">${iconRow}</div></div>
              <div class="mx-rrow"><div class="mx-cells">${totalCloudRow}</div></div>
              <div class="mx-rrow mx-rrow-sub"><div class="mx-cells">${highCloudRow}</div></div>
              <div class="mx-rrow mx-rrow-sub"><div class="mx-cells">${midCloudRow}</div></div>
              <div class="mx-rrow mx-rrow-sub"><div class="mx-cells">${lowCloudRow}</div></div>
              <div class="mx-rrow"><div class="mx-cells">${humRow}</div></div>
              <div class="mx-rrow"><div class="mx-cells">${aodRow}</div></div>
              ${mode === 'stargazing' ? `<div class="mx-rrow"><div class="mx-cells">${seeingRow}</div></div>` : ''}
              <div class="mx-rrow mx-rrow-curve">
                <svg class="mx-curve-svg" viewBox="0 0 ${svgW} ${svgH}" width="${svgW}" height="${svgH}" preserveAspectRatio="none" aria-label="24小时太阳与月亮高度曲线">
                  <line x1="0" y1="${horizonY}" x2="${svgW}" y2="${horizonY}" class="mx-horizon" />
                  ${sunPath ? `<path d="${sunPath}" fill="none" class="mx-sun-path" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />` : ''}
                  ${moonPath ? `<path d="${moonPath}" fill="none" class="mx-moon-path" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />` : ''}
                  ${markersSvg}
                </svg>
              </div>
              <div class="mx-more-right" data-more-group="${moreId}" hidden>
                <div class="mx-rrow"><div class="mx-cells">${tempRow}</div></div>
                <div class="mx-rrow"><div class="mx-cells">${rainRow}</div></div>
                <div class="mx-rrow"><div class="mx-cells">${windRow}</div></div>
                <div class="mx-rrow"><div class="mx-cells">${visRow}</div></div>
              </div>
            </div>
          </div>
        </div>

        <button type="button" class="mx-more-btn" data-toggle-more="${moreId}" aria-expanded="false">
          <span>更多预报</span>
          <span class="mx-more-hint">气温、降雨、风速、能见度 ▾</span>
        </button>
      </div>
    `;
  }

  const AfterglowCharts = {
    renderRayPathSvg,
    renderCloudPieSvg,
    renderHorizontalTenDayChart,
    renderHourlyDetailPanel,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = AfterglowCharts;
  } else {
    root.AfterglowCharts = AfterglowCharts;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
