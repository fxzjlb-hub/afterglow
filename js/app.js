/**
 * 霞光（Afterglow）主交互与渲染控制器
 * 默认城市：北京；支持中文搜索、定位、未来三天趋势切换、详细报文与一键复制。
 */
(function () {
  'use strict';

  const CONFIG = window.AfterglowConfig;
  const SUN = window.AfterglowSun;
  const API = window.AfterglowAPI;
  const SCORING = window.AfterglowScoring;
  const STARGAZING = window.AfterglowStargazing;
  const LIGHTMAP = window.AfterglowLightMap;
  const CHARTS = window.AfterglowCharts;

  const state = {
    activeView: 'afterglow', // 'afterglow' | 'stargazing'
    city: loadSavedCity(),
    rawPayload: null,
    forecast: null,
    stargazing: null,
    bortleInfo: { cls: 7, source: '待采样' },
    selectedDayIndex: 0,
    selectedNightIndex: 0,
    afterglowHourlyOpen: false,
    stargazingHourlyOpen: false,
    reportEvent: 'sunset', // 'sunrise' | 'sunset'
    reportTab: 'metrics', // 'metrics' | 'raypath' | 'breakdown' | 'raw'
    loading: false,
    searchTimer: null,
    recentCities: loadRecentCities(),
    mapCtrl: null,
    afterglowMapCtrl: null,
    radarEnabled: false,
    requestSeq: 0,
  };

  const els = {
    openSearchBtn: document.getElementById('openSearchBtn'),
    closeSearchBtn: document.getElementById('closeSearchBtn'),
    currentCityLabel: document.getElementById('currentCityLabel'),
    locateBtn: document.getElementById('locateBtn'),
    refreshBtn: document.getElementById('refreshBtn'),
    themeBtn: document.getElementById('themeBtn'),
    statusBanner: document.getElementById('statusBanner'),
    selectedDateHeading: document.getElementById('selectedDateHeading'),
    selectedMetaLine: document.getElementById('selectedMetaLine'),
    cacheBadge: document.getElementById('cacheBadge'),
    skeletonView: document.getElementById('skeletonView'),
    heroCards: document.getElementById('heroCards'),
    sunriseCard: document.getElementById('sunriseCard'),
    sunsetCard: document.getElementById('sunsetCard'),
    trendSection: document.getElementById('trendSection'),
    trendStrip: document.getElementById('trendStrip'),
    reportSection: document.getElementById('reportSection'),
    reportSubtitle: document.getElementById('reportSubtitle'),
    reportBody: document.getElementById('reportBody'),
    searchModal: document.getElementById('searchModal'),
    citySearchInput: document.getElementById('citySearchInput'),
    clearSearchInputBtn: document.getElementById('clearSearchInputBtn'),
    searchStatus: document.getElementById('searchStatus'),
    searchResults: document.getElementById('searchResults'),
    recentCitiesWrap: document.getElementById('recentCitiesWrap'),
    recentCitiesChips: document.getElementById('recentCitiesChips'),
    presetCitiesChips: document.getElementById('presetCitiesChips'),
    afterglowView: document.getElementById('afterglowView'),
    stargazingView: document.getElementById('stargazingView'),
    starHeading: document.getElementById('starHeading'),
    starMetaLine: document.getElementById('starMetaLine'),
    starCoordsBadge: document.getElementById('starCoordsBadge'),
    starHeroCard: document.getElementById('starHeroCard'),
    starNightStrip: document.getElementById('starNightStrip'),
    afterglowHourlyBox: document.getElementById('afterglowHourlyBox'),
    stargazingHourlyBox: document.getElementById('stargazingHourlyBox'),
    afterglowMapSection: document.getElementById('afterglowMapSection'),
    afterglowMapHint: document.getElementById('afterglowMapHint'),
    radarToggleBtn: document.getElementById('radarToggleBtn'),
    mapOpacityRange: document.getElementById('mapOpacityRange'),
    openSponsorBtn: document.getElementById('openSponsorBtn'),
    closeSponsorBtn: document.getElementById('closeSponsorBtn'),
    sponsorModal: document.getElementById('sponsorModal'),
  };

  function esc(val) {
    return String(val == null ? '' : val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function fmt(val, suffix, fallback) {
    if (val === null || val === undefined || Number.isNaN(val)) {
      return fallback || '—';
    }
    return suffix ? `${val}${suffix}` : String(val);
  }

  function loadSavedCity() {
    try {
      const raw = localStorage.getItem(CONFIG.storageKeys.city);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.latitude === 'number' && typeof parsed.longitude === 'number') {
          return parsed;
        }
      }
    } catch (_) {}
    return { ...CONFIG.defaultCity };
  }

  function saveCity(city) {
    try {
      localStorage.setItem(CONFIG.storageKeys.city, JSON.stringify(city));
    } catch (_) {}
  }

  function loadRecentCities() {
    try {
      const raw = localStorage.getItem(CONFIG.storageKeys.recentCities);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (_) {
      return [];
    }
  }

  function pushRecentCity(city) {
    const filtered = state.recentCities.filter(
      (c) => !(c.name === city.name && Math.abs(c.latitude - city.latitude) < 0.05)
    );
    state.recentCities = [city, ...filtered].slice(0, 6);
    try {
      localStorage.setItem(CONFIG.storageKeys.recentCities, JSON.stringify(state.recentCities));
    } catch (_) {}
  }

  function applyStoredTheme() {
    try {
      const t = localStorage.getItem(CONFIG.storageKeys.theme);
      if (t === 'light' || t === 'dark') {
        document.documentElement.setAttribute('data-theme', t);
      }
    } catch (_) {}
  }

  function toggleTheme() {
    const rootEl = document.documentElement;
    const currentAttr = rootEl.getAttribute('data-theme');
    const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    const isCurrentlyDark = currentAttr ? currentAttr === 'dark' : prefersDark;
    const next = isCurrentlyDark ? 'light' : 'dark';
    rootEl.setAttribute('data-theme', next);
    try {
      localStorage.setItem(CONFIG.storageKeys.theme, next);
    } catch (_) {}
  }

  function showStatus(msg, isError) {
    if (!msg) {
      els.statusBanner.hidden = true;
      els.statusBanner.textContent = '';
      els.statusBanner.classList.remove('is-error');
      return;
    }
    els.statusBanner.hidden = false;
    els.statusBanner.textContent = msg;
    els.statusBanner.classList.toggle('is-error', Boolean(isError));
  }

  function getDayLabel(dateStr, index) {
    if (index === 0) return '今天';
    if (index === 1) return '明天';
    if (index === 2) return '后天';
    const [y, m, d] = dateStr.split('-').map(Number);
    const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    const dt = new Date(Date.UTC(y, m - 1, d));
    return weekdays[dt.getUTCDay()];
  }

  function formatShortDate(dateStr) {
    const [, m, d] = dateStr.split('-').map(Number);
    return `${m}月${d}日`;
  }

  function formatUpdatedTime(isoStr, fromCache) {
    if (!isoStr) return '—';
    const dt = new Date(isoStr);
    const hh = String(dt.getHours()).padStart(2, '0');
    const mm = String(dt.getMinutes()).padStart(2, '0');
    return `${hh}:${mm} ${fromCache ? '缓存' : '更新'}`;
  }

  function pickDefaultEventForDay(day, dayIndex, utcOffsetSeconds) {
    if (!day) return 'sunset';
    if (dayIndex > 0) {
      return (day.sunrise && day.sunset && day.sunrise.probability > day.sunset.probability)
        ? 'sunrise'
        : 'sunset';
    }
    // 今天若已过日出时间，默认选中晚霞
    const nowShifted = new Date(Date.now() + (utcOffsetSeconds || 0) * 1000);
    const nowHour = nowShifted.getUTCHours() + nowShifted.getUTCMinutes() / 60;
    if (day.sunrise && day.sunrise.eventTime) {
      const [rh, rm] = day.sunrise.eventTime.split(':').map(Number);
      if (nowHour > rh + rm / 60 + 0.5) return 'sunset';
    }
    return 'sunrise';
  }

  function applyForecastPayload(rawPayload, isPartial) {
    state.rawPayload = rawPayload;
    state.city = rawPayload.city;
    if (!isPartial) {
      saveCity(state.city);
      pushRecentCity(state.city);
    }

    state.forecast = SCORING.evaluateForecast(rawPayload);
    state.stargazing = STARGAZING.evaluateStargazing(rawPayload, state.bortleInfo);

    if (state.selectedDayIndex >= state.forecast.days.length) {
      state.selectedDayIndex = 0;
    }
    if (state.selectedNightIndex >= state.stargazing.nights.length) {
      state.selectedNightIndex = 0;
    }

    const activeDay = state.forecast.days[state.selectedDayIndex];
    if (!state.reportEvent) {
      state.reportEvent = pickDefaultEventForDay(
        activeDay,
        state.selectedDayIndex,
        state.city.utcOffsetSeconds
      );
    }

    els.skeletonView.hidden = true;
    renderAll();

    if (state.mapCtrl && state.activeView === 'stargazing') {
      state.mapCtrl.setView(state.city.latitude, state.city.longitude);
    }
    if (state.afterglowMapCtrl && state.activeView === 'afterglow') {
      state.afterglowMapCtrl.setView(state.city.latitude, state.city.longitude);
    }
  }

  async function loadForecast(options) {
    const forceRefresh = Boolean(options && options.forceRefresh);
    const seq = ++state.requestSeq;
    state.loading = true;
    els.refreshBtn.classList.add('is-spinning');
    els.currentCityLabel.textContent = state.city.name;
    showStatus('');

    if (!state.forecast) {
      els.skeletonView.hidden = false;
      els.heroCards.hidden = true;
      els.trendSection.hidden = true;
      els.afterglowMapSection.hidden = true;
      els.reportSection.hidden = true;
    }

    // 并行采样本地光污染 Bortle 等级（不阻塞霞光首屏渲染）
    LIGHTMAP.sampleBortleAt(state.city.latitude, state.city.longitude)
      .then((bortle) => {
        if (seq !== state.requestSeq) return;
        state.bortleInfo = bortle;
        if (state.rawPayload) {
          state.stargazing = STARGAZING.evaluateStargazing(state.rawPayload, state.bortleInfo);
          renderStargazing();
        }
      })
      .catch(() => {});

    try {
      const rawPayload = await API.fetchCityForecast(state.city, {
        forceRefresh,
        onPartial: (partialPayload) => {
          if (seq !== state.requestSeq) return;
          applyForecastPayload(partialPayload, true);
          if (partialPayload.isStale) {
            els.cacheBadge.textContent = '缓存秒开 · 更新中';
          } else if (partialPayload.isPartial) {
            els.cacheBadge.textContent = '补齐光路与AOD…';
          }
        },
      });

      if (seq !== state.requestSeq) return;

      const activeDay = SCORING.evaluateForecast(rawPayload).days[state.selectedDayIndex];
      state.reportEvent = pickDefaultEventForDay(
        activeDay,
        state.selectedDayIndex,
        rawPayload.city.utcOffsetSeconds
      );
      applyForecastPayload(rawPayload, false);

      const src = state.forecast.source;
      if (src && src.isFallback) {
        const extra = src.estimatedCloudLayers
          ? '（单点数据，分层云量为估算值）'
          : '（单点快速模型）';
        showStatus(`主气象源暂不可用，已自动切换至：${src.name}${extra}`, false);
      } else if (!state.forecast.airAvailable) {
        showStatus('气溶胶（AOD）接口暂不可用，当前评分已基于分层云量、能见度与湿度计算。', false);
      }
    } catch (err) {
      if (seq !== state.requestSeq) return;
      showStatus(err && err.message ? err.message : '数据获取失败，请稍后重试。', true);
      if (!state.forecast) {
        els.selectedDateHeading.textContent = `${state.city.name} · 暂未获取数据`;
        els.selectedMetaLine.textContent = '可点击右上角刷新按钮重试，或切换其他城市。';
      }
    } finally {
      if (seq === state.requestSeq) {
        state.loading = false;
        els.refreshBtn.classList.remove('is-spinning');
        els.skeletonView.hidden = true;
      }
    }
  }

  function renderAll() {
    if (!state.forecast || state.forecast.days.length === 0) return;

    const day = state.forecast.days[state.selectedDayIndex];
    const city = state.forecast.city;

    document.documentElement.setAttribute('data-glow', day.bestLevel.key);
    els.currentCityLabel.textContent = city.name;

    const dayTag = getDayLabel(day.dateStr, day.index);
    els.selectedDateHeading.textContent = `${city.name} · ${dayTag} ${formatShortDate(day.dateStr)}`;
    const tempRange =
      day.tempMin !== null && day.tempMax !== null ? `${day.tempMin}° / ${day.tempMax}°C` : '—';
    const precipInfo = day.precipProbMax !== null ? `最高降水概率 ${day.precipProbMax}%` : '';
    const parts = [day.weatherText, tempRange, precipInfo].filter(Boolean);
    els.selectedMetaLine.textContent = parts.join(' · ');
    els.cacheBadge.textContent = formatUpdatedTime(state.forecast.fetchedAt, state.forecast.fromCache);

    renderHeroCards(day);
    renderTrendStrip();
    renderReport(day);

    els.heroCards.hidden = false;
    els.trendSection.hidden = false;
    els.afterglowMapSection.hidden = false;
    els.reportSection.hidden = false;

    renderAfterglowMap(day);
    renderStargazing();
  }

  function ensureAfterglowMap() {
    if (!state.afterglowMapCtrl) {
      state.afterglowMapCtrl = LIGHTMAP.createAfterglowMapController('afterglowMap', {
        onPick: (lat, lng) => {
          state.city = {
            name: `地图选点 (${lat.toFixed(2)}, ${lng.toFixed(2)})`,
            admin1: '',
            country: '',
            countryCode: '',
            latitude: lat,
            longitude: lng,
            timezone: 'auto',
          };
          state.selectedDayIndex = 0;
          state.selectedNightIndex = 0;
          loadForecast({ forceRefresh: false });
        },
      });
    }
    const ok = state.afterglowMapCtrl.init(state.city.latitude, state.city.longitude);
    if (!ok) {
      const container = document.getElementById('afterglowMap');
      if (container && !container.textContent.trim()) {
        container.innerHTML = '<div style="padding:20px;color:#94a3b8;font-size:12.5px;">地图引擎加载失败，请检查网络连接。</div>';
      }
      return false;
    }
    return true;
  }

  function renderAfterglowMap(day) {
    if (!day || state.activeView !== 'afterglow') return;
    if (!ensureAfterglowMap()) return;
    const eventData = state.reportEvent === 'sunrise' ? day.sunrise : day.sunset;
    state.afterglowMapCtrl.updateRayOverlay(state.city.latitude, state.city.longitude, eventData);
    state.afterglowMapCtrl.invalidateSize();
    if (eventData && els.afterglowMapHint) {
      els.afterglowMapHint.textContent = `${eventData.kindLabel}方向 ${eventData.azimuth.compass} ${eventData.azimuth.bearingDeg}° · 光路平均遮挡 ${eventData.avgBlockage}% · 点选地图可切换观测点`;
    }
  }

  function getNightLabel(dateStr, index) {
    if (index === 0) return '今夜';
    if (index === 1) return '明夜';
    if (index === 2) return '后夜';
    const [y, m, d] = dateStr.split('-').map(Number);
    const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    return weekdays[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  }

  function renderStargazing() {
    if (!state.stargazing || state.stargazing.nights.length === 0) return;

    const city = state.stargazing.city;
    const night = state.stargazing.nights[state.selectedNightIndex] || state.stargazing.nights[0];
    const nightTag = getNightLabel(night.dateStr, night.index);

    els.starHeading.textContent = `${city.name} · ${nightTag}拍星`;
    els.starMetaLine.textContent = `${formatShortDate(night.dateStr)} · 光污染 Bortle ${night.bortle.cls} 级（${night.bortle.label}）· 数据源 ${state.stargazing.source ? state.stargazing.source.shortName : 'Open-Meteo'}`;
    els.starCoordsBadge.textContent = `${Number(city.latitude).toFixed(2)}°N, ${Number(city.longitude).toFixed(2)}°E`;

    els.starHeroCard.style.setProperty('--star-accent', night.level.color);
    els.starHeroCard.innerHTML = `
      <div class="star-hero-top">
        <div class="star-score-wrap">
          <div class="score-number">${night.score}<span class="score-unit">%</span></div>
          <span class="star-badge">${esc(night.level.label)}</span>
        </div>
        <div class="star-windows">
          <div>最佳窗口 <strong>${esc(night.bestWindow)}</strong></div>
          <div>天文黑夜 ${esc(night.astroDarkWindow)}</div>
        </div>
      </div>
      <p class="star-summary">${esc(night.summary)}</p>
      <div class="star-metrics">
        <div class="star-metric">
          <div class="star-metric-label">光污染等级</div>
          <div class="star-metric-val"><span class="bortle-dot" style="background:${night.bortle.color}"></span>Bortle ${night.bortle.cls}</div>
          <div class="star-metric-sub">${esc(night.bortle.label)} · 极限 ${esc(night.bortle.nelm)}等</div>
        </div>
        <div class="star-metric">
          <div class="star-metric-label">夜间云量 / 降雨</div>
          <div class="star-metric-val">${fmt(night.clouds.avgPct, '%')}</div>
          <div class="star-metric-sub">降水概率 ${fmt(night.clouds.maxPrecipProb, '%')}</div>
        </div>
        <div class="star-metric">
          <div class="star-metric-label">月相 · 照度 ${night.moon.illuminationPct}%</div>
          <div class="star-metric-val">${esc(night.moon.phaseName)}</div>
          <div class="star-metric-sub">升 ${esc(night.moon.moonrise)} · 落 ${esc(night.moon.moonset)}</div>
        </div>
        <div class="star-metric">
          <div class="star-metric-label">视宁度 (Seeing)</div>
          <div class="star-metric-val">${esc(night.seeing.label)} · ${esc(night.seeing.arcsec)}</div>
          <div class="star-metric-sub">${esc(night.seeing.sourceNote)}</div>
        </div>
        <div class="star-metric">
          <div class="star-metric-label">大气透明度</div>
          <div class="star-metric-val">${esc(night.transparency.label)}</div>
          <div class="star-metric-sub">能见度 ${fmt(night.transparency.visKm, ' km')} · 湿 ${fmt(night.transparency.humidity, '%')}</div>
        </div>
      </div>
    `;

    els.starNightStrip.innerHTML = CHARTS.renderHorizontalTenDayChart(state.stargazing.nights, {
      mode: 'stargazing',
      selectedIndex: state.selectedNightIndex,
      getDayLabel: getNightLabel,
    });

    renderStargazingHourly(night);
  }

  function renderAfterglowHourly(day) {
    if (!state.afterglowHourlyOpen || !state.rawPayload || !day) {
      els.afterglowHourlyBox.hidden = true;
      els.afterglowHourlyBox.innerHTML = '';
      return;
    }
    const sunriseHour = day.sunriseTime && /^\d{2}:/.test(day.sunriseTime) ? Number(day.sunriseTime.slice(0, 2)) : -1;
    const sunsetHour = day.sunsetTime && /^\d{2}:/.test(day.sunsetTime) ? Number(day.sunsetTime.slice(0, 2)) : -1;
    const dayTitle = `${getDayLabel(day.dateStr, day.index)} · ${formatShortDate(day.dateStr)}`;
    els.afterglowHourlyBox.innerHTML = CHARTS.renderHourlyDetailPanel(
      state.rawPayload,
      day.dateStr,
      {
        mode: 'afterglow',
        dayTitle,
        sunriseHour,
        sunsetHour,
        sunriseTime: day.sunriseTime,
        sunsetTime: day.sunsetTime,
        moonriseTime: day.moonriseTime,
        moonsetTime: day.moonsetTime,
        weatherCodes: CONFIG.weatherCodes,
        sunModule: SUN,
      }
    );
    els.afterglowHourlyBox.hidden = false;
  }

  function renderStargazingHourly(night) {
    if (!state.stargazingHourlyOpen || !state.rawPayload || !night) {
      els.stargazingHourlyBox.hidden = true;
      els.stargazingHourlyBox.innerHTML = '';
      return;
    }
    const matchedDay = state.forecast && state.forecast.days ? state.forecast.days[night.index] : null;
    const dayTitle = `${getNightLabel(night.dateStr, night.index)} · ${formatShortDate(night.dateStr)}`;
    els.stargazingHourlyBox.innerHTML = CHARTS.renderHourlyDetailPanel(
      state.rawPayload,
      night.dateStr,
      {
        mode: 'stargazing',
        dayTitle,
        sunriseTime: matchedDay ? matchedDay.sunriseTime : null,
        sunsetTime: matchedDay ? matchedDay.sunsetTime : null,
        moonriseTime: night.moon ? night.moon.moonrise : null,
        moonsetTime: night.moon ? night.moon.moonset : null,
        weatherCodes: CONFIG.weatherCodes,
        evaluateSeeing: STARGAZING.evaluateSeeing,
        sunModule: SUN,
      }
    );
    els.stargazingHourlyBox.hidden = false;
  }

  function ensureLightMap() {
    if (!state.mapCtrl) {
      state.mapCtrl = LIGHTMAP.createMapController('lightPollutionMap', {
        onPick: (lat, lng) => {
          state.city = {
            name: `地图选点 (${lat.toFixed(2)}, ${lng.toFixed(2)})`,
            admin1: '',
            country: '',
            countryCode: '',
            latitude: lat,
            longitude: lng,
            timezone: 'auto',
          };
          state.selectedDayIndex = 0;
          state.selectedNightIndex = 0;
          loadForecast({ forceRefresh: false });
        },
      });
    }
    const ok = state.mapCtrl.init(state.city.latitude, state.city.longitude);
    if (!ok) {
      const container = document.getElementById('lightPollutionMap');
      if (container && !container.textContent.trim()) {
        container.innerHTML = '<div style="padding:24px;color:#94a3b8;font-size:13px;">地图引擎加载失败，请检查网络连接（仍可通过顶部搜索地区查看拍星预测）。</div>';
      }
      return;
    }
    state.mapCtrl.invalidateSize();
  }

  function switchView(viewName) {
    if (viewName !== 'afterglow' && viewName !== 'stargazing') return;
    state.activeView = viewName;
    document.documentElement.setAttribute('data-view', viewName);

    els.afterglowView.hidden = viewName !== 'afterglow';
    els.stargazingView.hidden = viewName !== 'stargazing';

    document.querySelectorAll('[data-view-target]').forEach((btn) => {
      const active = btn.dataset.viewTarget === viewName;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });

    if (viewName === 'stargazing') {
      ensureLightMap();
      renderStargazing();
    } else if (state.forecast && state.forecast.days[state.selectedDayIndex]) {
      renderAfterglowMap(state.forecast.days[state.selectedDayIndex]);
    }
  }

  function renderSingleHeroCard(el, eventData) {
    if (!eventData) {
      el.innerHTML = '<div class="hero-summary">当日无有效天文时刻数据</div>';
      return;
    }

    const isRise = eventData.kind === 'sunrise';
    const isSelected = state.reportEvent === eventData.kind;
    el.classList.toggle('is-selected', isSelected);
    el.style.setProperty('--card-accent', eventData.level.color);

    const iconSvg = isRise
      ? '<svg viewBox="0 0 24 24" class="icon" aria-hidden="true"><path d="M12 4v3M5.6 10.6 7.5 12.5M18.4 10.6l-1.9 1.9M4 18h16M8 18a4 4 0 0 1 8 0" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="m9.5 6.5 2.5-2.5 2.5 2.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>'
      : '<svg viewBox="0 0 24 24" class="icon" aria-hidden="true"><path d="M12 7v3M5.6 11.2l1.9 1.9M18.4 11.2l-1.9 1.9M4 18h16M8 18a4 4 0 0 1 8 0" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="m9.5 5 2.5 2.5L14.5 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';

    const m = eventData.metrics;
    const windowText = isRise
      ? `<span>蓝调 ${esc(eventData.windows.blueHour)}</span><span>金色 ${esc(eventData.windows.goldenHour)}</span>`
      : `<span>金色 ${esc(eventData.windows.goldenHour)}</span><span>蓝调 ${esc(eventData.windows.blueHour)}</span>`;

    el.innerHTML = `
      <div class="hero-top">
        <span class="hero-kind">${iconSvg}${esc(eventData.kindLabel)}</span>
        <span class="level-badge">${esc(eventData.level.label)}</span>
      </div>
      <div class="hero-score-row">
        <div class="score-number">${eventData.probability}<span class="score-unit">%</span></div>
        <div class="hero-time-block">
          <div class="hero-time-main">${esc(eventData.eventTime)}</div>
          <div class="hero-time-sub">${isRise ? '日出' : '日落'} · ${esc(eventData.azimuth.compass)} ${eventData.azimuth.bearingDeg}°</div>
        </div>
      </div>
      <p class="hero-summary">${esc(eventData.summary)}</p>
      <div class="mini-clouds">
        <div class="mini-bar-item">
          <div class="mini-bar-head"><span>高云</span><span>${fmt(m.highCloud, '%')}</span></div>
          <div class="bar-track"><div class="bar-fill bar-high" style="width:${m.highCloud || 0}%"></div></div>
        </div>
        <div class="mini-bar-item">
          <div class="mini-bar-head"><span>中云</span><span>${fmt(m.midCloud, '%')}</span></div>
          <div class="bar-track"><div class="bar-fill bar-mid" style="width:${m.midCloud || 0}%"></div></div>
        </div>
        <div class="mini-bar-item">
          <div class="mini-bar-head"><span>低云</span><span>${fmt(m.lowCloud, '%')}</span></div>
          <div class="bar-track"><div class="bar-fill bar-low" style="width:${m.lowCloud || 0}%"></div></div>
        </div>
      </div>
      <div class="window-line">${windowText}</div>
    `;
  }

  function renderHeroCards(day) {
    renderSingleHeroCard(els.sunriseCard, day.sunrise);
    renderSingleHeroCard(els.sunsetCard, day.sunset);
  }

  function renderTrendStrip() {
    els.trendStrip.innerHTML = CHARTS.renderHorizontalTenDayChart(state.forecast.days, {
      mode: 'afterglow',
      selectedIndex: state.selectedDayIndex,
      getDayLabel,
    });
    renderAfterglowHourly(state.forecast.days[state.selectedDayIndex]);
  }

  function renderReport(day) {
    const eventData = state.reportEvent === 'sunrise' ? day.sunrise : day.sunset;
    if (!eventData) return;

    document.querySelectorAll('[data-report-event]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.reportEvent === state.reportEvent);
    });
    document.querySelectorAll('[data-tab]').forEach((btn) => {
      const active = btn.dataset.tab === state.reportTab;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });

    const tzLabel = state.forecast.city.timezone || 'auto';
    const srcShort = state.forecast.source ? state.forecast.source.shortName : 'Open-Meteo';
    els.reportSubtitle.textContent = `${day.dateStr} ${eventData.eventTime} ${eventData.kindLabel} · 方位 ${eventData.azimuth.compass} ${eventData.azimuth.bearingDeg}° · 数据源 ${srcShort} · 时区 ${tzLabel}`;

    const m = eventData.metrics;

    if (state.reportTab === 'metrics') {
      const cells = [
        { label: '有效高中云幕布', value: fmt(m.overlapUpperCloud, '%'), sub: '随机重叠覆盖率' },
        { label: '总云量 / 天气', value: fmt(m.totalCloud, '%'), sub: m.weatherText },
        { label: '高云 / 中云 / 低云', value: `${fmt(m.highCloud, '')}/${fmt(m.midCloud, '')}/${fmt(m.lowCloud, '')}`, sub: '百分比（%）' },
        { label: '光路平均遮挡', value: fmt(eventData.avgBlockage, '%'), sub: '0–250 km 加权' },
        { label: '能见度', value: fmt(m.visibilityKm, ' km'), sub: m.visibilityKm !== null && m.visibilityKm >= 10 ? '通透良好' : '水汽/霾偏重' },
        { label: '相对湿度', value: fmt(m.humidity, '%'), sub: '近地面 2m' },
        { label: '降水 / 概率', value: fmt(m.precipProb, '%'), sub: `${fmt(m.precipitation, ' mm/h')}` },
        { label: '气溶胶 AOD (550nm)', value: fmt(m.aod), sub: eventData.breakdown.clarity.aodNote },
        { label: '气温', value: fmt(m.temperature, ' °C'), sub: '事件时刻插值' },
        { label: '风速 / 风向', value: fmt(m.windSpeed, ' km/h'), sub: `${m.windCompass} ${fmt(m.windDirection, '°')}` },
        { label: '地面气压', value: fmt(m.pressure, ' hPa'), sub: '瞬时插值' },
        { label: 'PM2.5 / 沙尘', value: fmt(m.pm25), sub: `沙尘 ${fmt(m.dust, ' μg/m³')}` },
      ];
      els.reportBody.innerHTML = `<div class="metrics-grid">${cells
        .map(
          (c) => `
          <div class="metric-cell">
            <div class="metric-label">${esc(c.label)}</div>
            <div class="metric-value">${esc(c.value)}</div>
            <div class="metric-sub">${esc(c.sub)}</div>
          </div>`
        )
        .join('')}</div>`;
      return;
    }

    if (state.reportTab === 'raypath') {
      const rows = eventData.rayPath
        .map(
          (p) => `
          <tr>
            <td>${p.distanceKm === 0 ? '观测点 (0 km)' : `${p.distanceKm} km`}</td>
            <td class="num-col">${p.latitude.toFixed(2)}, ${p.longitude.toFixed(2)}</td>
            <td class="num-col">${fmt(p.highCloud, '%')}</td>
            <td class="num-col">${fmt(p.midCloud, '%')}</td>
            <td class="num-col">${fmt(p.lowCloud, '%')}</td>
            <td class="num-col">${fmt(p.precipProb, '%')}</td>
            <td class="num-col"><strong>${fmt(p.blockage, '%')}</strong></td>
          </tr>`
        )
        .join('');

      els.reportBody.innerHTML = `
        <div class="ray-svg-wrap">${CHARTS.renderRayPathSvg(eventData)}</div>
        <div class="table-scroll">
          <table class="data-table">
            <thead>
              <tr>
                <th>采样位置</th>
                <th class="num-col">坐标 (lat, lon)</th>
                <th class="num-col">高云</th>
                <th class="num-col">中云</th>
                <th class="num-col">低云</th>
                <th class="num-col">降水概率</th>
                <th class="num-col">遮挡度</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      `;
      return;
    }

    if (state.reportTab === 'breakdown') {
      const b = eventData.breakdown;
      const list = [b.canvas, b.path, b.clarity, b.trend];
      const gateText =
        b.gateReasons && b.gateReasons.length > 0
          ? `物理硬约束 ×${b.gateMultiplier}（${b.gateReasons.join('、')}）`
          : '未触发物理硬约束（×1.00）';

      els.reportBody.innerHTML = `
        <div class="breakdown-list">
          ${list
            .map(
              (item) => `
            <div class="breakdown-row">
              <div class="breakdown-head">
                <span class="breakdown-name">${esc(item.label)}（权重 ${Math.round(item.weight * 100)}%）</span>
                <span class="breakdown-val">单项 ${item.score} 分 · 贡献 +${item.contribution}</span>
              </div>
              <div class="bar-track">
                <div class="bar-fill" style="width:${item.score}%;background:${eventData.level.color}"></div>
              </div>
              <div class="breakdown-note">${esc(item.note)}</div>
            </div>`
            )
            .join('')}
        </div>
        <div class="breakdown-summary">
          <span>加权原分：<strong>${b.rawTotal}</strong></span>
          <span>${esc(gateText)}</span>
          <span>最终概率：<strong>${b.finalProbability}%</strong></span>
        </div>
      `;
      return;
    }

    // raw JSON 原始报文
    const bulletinObj = SCORING.buildBulletinObject(
      state.forecast.city,
      day,
      eventData,
      state.forecast.source
    );
    const jsonText = JSON.stringify(bulletinObj, null, 2);
    els.reportBody.innerHTML = `
      <div class="raw-toolbar">
        <span>结构化气象与评分报文（可用于调试或留档）</span>
        <button type="button" id="copyRawBtn" class="copy-btn">复制报文</button>
      </div>
      <pre class="raw-pre" id="rawPre">${esc(jsonText)}</pre>
    `;

    const copyBtn = document.getElementById('copyRawBtn');
    if (copyBtn) {
      copyBtn.addEventListener('click', () => copyText(jsonText, copyBtn));
    }
  }

  async function copyText(text, btn) {
    try {
      await navigator.clipboard.writeText(text);
      const old = btn.textContent;
      btn.textContent = '已复制';
      setTimeout(() => {
        btn.textContent = old;
      }, 1600);
    } catch (_) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        btn.textContent = '已复制';
      } catch (__) {
        btn.textContent = '请手动复制';
      }
      document.body.removeChild(ta);
      setTimeout(() => {
        btn.textContent = '复制报文';
      }, 1600);
    }
  }

  /* 城市搜索弹层逻辑 */
  function openSearchModal() {
    renderCityChips();
    els.searchModal.hidden = false;
    setTimeout(() => els.citySearchInput.focus(), 40);
  }

  function closeSearchModal() {
    els.searchModal.hidden = true;
  }

  function renderCityChips() {
    const isSame = (c) =>
      c.name === state.city.name && Math.abs(c.latitude - state.city.latitude) < 0.08;

    if (state.recentCities.length > 0) {
      els.recentCitiesWrap.hidden = false;
      els.recentCitiesChips.innerHTML = state.recentCities
        .map(
          (c, i) =>
            `<button type="button" class="chip ${isSame(c) ? 'is-current' : ''}" data-recent-idx="${i}">${esc(c.name)}</button>`
        )
        .join('');
    } else {
      els.recentCitiesWrap.hidden = true;
    }

    els.presetCitiesChips.innerHTML = CONFIG.presetCities
      .map(
        (c, i) =>
          `<button type="button" class="chip ${isSame(c) ? 'is-current' : ''}" data-preset-idx="${i}">${esc(c.name)}</button>`
      )
      .join('');
  }

  function selectCity(city) {
    state.city = { ...city };
    state.selectedDayIndex = 0;
    closeSearchModal();
    loadForecast({ forceRefresh: false });
  }

  async function runCitySearch(query) {
    const trimmed = query.trim();
    els.clearSearchInputBtn.hidden = !trimmed;

    if (!trimmed) {
      els.searchResults.innerHTML = '';
      els.searchStatus.hidden = true;
      return;
    }

    els.searchStatus.hidden = false;
    els.searchStatus.textContent = '正在搜索…';

    try {
      const results = await API.searchCities(trimmed);
      if (els.citySearchInput.value.trim() !== trimmed) return; // 过期请求忽略

      if (results.length === 0) {
        els.searchStatus.textContent = `未找到“${trimmed}”，可尝试简称或拼音（如 “杭州” / “hangzhou”）`;
        els.searchResults.innerHTML = '';
        return;
      }

      els.searchStatus.hidden = true;
      els.searchResults.innerHTML = results
        .map((c, idx) => {
          const sub = [c.admin2, c.admin1, c.country].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(' · ');
          return `
            <li>
              <button type="button" class="search-result-btn" data-result-idx="${idx}">
                <div>
                  <div class="result-main">${esc(c.name)}</div>
                  <div class="result-sub">${esc(sub)}</div>
                </div>
                <div class="result-coords">${c.latitude.toFixed(2)}, ${c.longitude.toFixed(2)}</div>
              </button>
            </li>
          `;
        })
        .join('');

      els.searchResults._items = results;
    } catch (err) {
      els.searchStatus.textContent = err && err.message ? err.message : '搜索失败，请稍后重试';
      els.searchResults.innerHTML = '';
    }
  }

  function locateUser() {
    if (!navigator.geolocation) {
      showStatus('当前浏览器不支持地理定位，请点击城市名手动搜索。', true);
      return;
    }
    showStatus('正在请求当前位置…', false);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(4));
        const lng = Number(pos.coords.longitude.toFixed(4));
        state.city = {
          name: '当前位置',
          admin1: `${lat.toFixed(2)}, ${lng.toFixed(2)}`,
          country: '',
          countryCode: '',
          latitude: lat,
          longitude: lng,
          timezone: 'auto',
        };
        state.selectedDayIndex = 0;
        loadForecast({ forceRefresh: true });
      },
      (err) => {
        const msg =
          err.code === 1
            ? '未授予位置权限（非 HTTPS 页面也会限制定位），请手动搜索城市。'
            : '定位超时或不可用，请手动搜索城市。';
        showStatus(msg, true);
      },
      { timeout: 10000, maximumAge: 5 * 60 * 1000 }
    );
  }

  /* 事件绑定 */
  function bindEvents() {
    // 界面切换（霞光 / 拍星）
    document.querySelectorAll('[data-view-target]').forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.dataset.viewTarget));
    });

    // 光污染地图图层与透明度控制
    document.querySelectorAll('[data-map-layer]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-map-layer]').forEach((b) =>
          b.classList.toggle('is-active', b === btn)
        );
        if (state.mapCtrl) state.mapCtrl.setOverlay(btn.dataset.mapLayer);
      });
    });

    if (els.mapOpacityRange) {
      els.mapOpacityRange.addEventListener('input', () => {
        if (state.mapCtrl) state.mapCtrl.setOpacity(Number(els.mapOpacityRange.value) / 100);
      });
    }

    // 拍星未来 10 晚切换 + 展开逐小时天气
    els.starNightStrip.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-night-index]');
      if (!btn || !state.stargazing) return;
      state.selectedNightIndex = Number(btn.dataset.nightIndex);
      state.stargazingHourlyOpen = true;
      renderStargazing();
    });

    // 鼠标悬停在 10 日横向图表或逐小时矩阵上时，用滚轮直接控制左右滚动
    document.addEventListener(
      'wheel',
      (e) => {
        const scroller = e.target.closest('.h10-scroll, .mx-scroll');
        if (!scroller) return;
        if (scroller.scrollWidth <= scroller.clientWidth + 1) return;
        if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
        e.preventDefault();
        scroller.scrollLeft += e.deltaY;
      },
      { passive: false }
    );

    // 收起逐小时天气抽屉 & 展开/收起「更多预报」
    document.addEventListener('click', (e) => {
      const closeBtn = e.target.closest('[data-close-hourly]');
      if (closeBtn) {
        if (closeBtn.dataset.closeHourly === 'afterglow') {
          state.afterglowHourlyOpen = false;
          renderAfterglowHourly(null);
        } else {
          state.stargazingHourlyOpen = false;
          renderStargazingHourly(null);
        }
        return;
      }

      const moreBtn = e.target.closest('[data-toggle-more]');
      if (moreBtn) {
        const groupKey = moreBtn.dataset.toggleMore;
        const targets = document.querySelectorAll(`[data-more-group="${groupKey}"]`);
        if (targets.length === 0) return;
        const willOpen = targets[0].hidden;
        targets.forEach((el) => {
          el.hidden = !willOpen;
        });
        moreBtn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
        const hintEl = moreBtn.querySelector('.mx-more-hint');
        if (hintEl) {
          hintEl.textContent = willOpen
            ? '收起气温、降雨、风速、能见度 ▴'
            : '气温、降雨、风速、能见度 ▾';
        }
      }
    });

    // 底图源切换（高德暗色 / ArcGIS 深灰 / OSM）
    document.querySelectorAll('[data-basemap-for]').forEach((sel) => {
      sel.addEventListener('change', () => {
        const target = sel.dataset.basemapFor;
        if (target === 'afterglow' && state.afterglowMapCtrl) {
          state.afterglowMapCtrl.setBasemap(sel.value);
        } else if (target === 'stargazing' && state.mapCtrl) {
          state.mapCtrl.setBasemap(sel.value);
        }
      });
    });

    if (els.radarToggleBtn) {
      els.radarToggleBtn.addEventListener('click', async () => {
        if (!ensureAfterglowMap()) return;
        const next = !state.radarEnabled;
        const active = await state.afterglowMapCtrl.toggleRadar(next);
        state.radarEnabled = active;
        els.radarToggleBtn.classList.toggle('is-active', active);
        els.radarToggleBtn.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
    }

    els.openSearchBtn.addEventListener('click', openSearchModal);
    els.closeSearchBtn.addEventListener('click', closeSearchModal);
    els.searchModal.addEventListener('click', (e) => {
      if (e.target === els.searchModal) closeSearchModal();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (!els.searchModal.hidden) closeSearchModal();
        if (els.sponsorModal && !els.sponsorModal.hidden) els.sponsorModal.hidden = true;
      }
    });

    if (els.openSponsorBtn && els.sponsorModal) {
      els.openSponsorBtn.addEventListener('click', () => {
        els.sponsorModal.hidden = false;
      });
    }
    if (els.closeSponsorBtn && els.sponsorModal) {
      els.closeSponsorBtn.addEventListener('click', () => {
        els.sponsorModal.hidden = true;
      });
    }
    if (els.sponsorModal) {
      els.sponsorModal.addEventListener('click', (e) => {
        if (e.target === els.sponsorModal) els.sponsorModal.hidden = true;
      });
    }

    els.citySearchInput.addEventListener('input', () => {
      clearTimeout(state.searchTimer);
      const val = els.citySearchInput.value;
      els.clearSearchInputBtn.hidden = !val.trim();
      state.searchTimer = setTimeout(() => runCitySearch(val), 280);
    });

    els.clearSearchInputBtn.addEventListener('click', () => {
      els.citySearchInput.value = '';
      runCitySearch('');
      els.citySearchInput.focus();
    });

    els.searchResults.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-result-idx]');
      if (!btn || !els.searchResults._items) return;
      const city = els.searchResults._items[Number(btn.dataset.resultIdx)];
      if (city) selectCity(city);
    });

    els.recentCitiesChips.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-recent-idx]');
      if (!btn) return;
      const city = state.recentCities[Number(btn.dataset.recentIdx)];
      if (city) selectCity(city);
    });

    els.presetCitiesChips.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-preset-idx]');
      if (!btn) return;
      const city = CONFIG.presetCities[Number(btn.dataset.presetIdx)];
      if (city) selectCity(city);
    });

    els.locateBtn.addEventListener('click', locateUser);
    els.refreshBtn.addEventListener('click', () => {
      if (!state.loading) loadForecast({ forceRefresh: true });
    });
    els.themeBtn.addEventListener('click', toggleTheme);

    // 点击主卡片联动切换报文朝/晚霞
    [els.sunriseCard, els.sunsetCard].forEach((card) => {
      const handler = () => {
        if (!state.forecast) return;
        state.reportEvent = card.dataset.event;
        const day = state.forecast.days[state.selectedDayIndex];
        renderHeroCards(day);
        renderAfterglowMap(day);
        renderReport(day);
      };
      card.addEventListener('click', handler);
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handler();
        }
      });
    });

    // 未来 10 日切换 + 展开逐小时天气
    els.trendStrip.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-day-index]');
      if (!btn || !state.forecast) return;
      state.selectedDayIndex = Number(btn.dataset.dayIndex);
      state.afterglowHourlyOpen = true;
      renderAll();
    });

    // 报文 & 地图朝霞/晚霞切换
    document.querySelectorAll('[data-report-event]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!state.forecast) return;
        state.reportEvent = btn.dataset.reportEvent;
        const day = state.forecast.days[state.selectedDayIndex];
        renderHeroCards(day);
        renderAfterglowMap(day);
        renderReport(day);
      });
    });

    // 报文 Tab 切换
    document.querySelectorAll('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!state.forecast) return;
        state.reportTab = btn.dataset.tab;
        renderReport(state.forecast.days[state.selectedDayIndex]);
      });
    });
  }

  function init() {
    applyStoredTheme();
    bindEvents();
    loadForecast({ forceRefresh: false });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
