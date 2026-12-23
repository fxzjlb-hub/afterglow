/**
 * 数据请求、国内加速与容灾缓存模块
 * 特性：
 *  - 方案 1：本地 130+ 中国城市零延迟词库 + 单点首屏极速请求 + 精简 4 字段光路后台补齐 + SWR 缓存
 *  - 方案 2：支持可选国内边缘反代域名（CONFIG.apiProxyBase / localStorage / ?proxy=...）
 *  - 三级自动容灾：Open-Meteo 主源 -> Open-Meteo GFS 备用模型 -> wttr.in 独立第三方备用源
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
  const CN_CITIES =
    typeof module !== 'undefined' && module.exports
      ? require('./cities-cn.js')
      : root.AfterglowCnCities || CONFIG.presetCities;

  /* ---------- 可选国内边缘反代解析（方案 2） ---------- */

  function getActiveProxyBase() {
    try {
      if (typeof location !== 'undefined' && location.search) {
        const params = new URLSearchParams(location.search);
        const fromQuery = params.get('proxy');
        if (fromQuery !== null) {
          const cleaned = fromQuery.trim().replace(/\/+$/, '');
          if (typeof localStorage !== 'undefined') {
            if (cleaned) localStorage.setItem(CONFIG.storageKeys.proxyBase, cleaned);
            else localStorage.removeItem(CONFIG.storageKeys.proxyBase);
          }
          return cleaned;
        }
      }
      if (typeof localStorage !== 'undefined') {
        const saved = localStorage.getItem(CONFIG.storageKeys.proxyBase);
        if (saved) return saved.trim().replace(/\/+$/, '');
      }
    } catch (_) {}
    return String(CONFIG.apiProxyBase || '').trim().replace(/\/+$/, '');
  }

  function resolveEndpoint(service, suffix) {
    const proxy = getActiveProxyBase();
    if (proxy) {
      const prefixMap = {
        weather: '/om-weather',
        airQuality: '/om-air',
        geocoding: '/om-geo',
        wttr: '/wttr',
      };
      return `${proxy}${prefixMap[service] || ''}${suffix}`;
    }
    return `${CONFIG.endpoints[service]}${suffix}`;
  }

  /**
   * 带反代自动直连回退的 JSON 请求：
   * 若配置了 apiProxyBase 但反代路由尚未就绪或返回 404/5xx，自动回退到直连上游地址
   */
  async function fetchServiceJson(service, suffix, timeoutMs) {
    const proxy = getActiveProxyBase();
    const primaryUrl = resolveEndpoint(service, suffix);
    try {
      return await fetchWithTimeout(primaryUrl, timeoutMs);
    } catch (proxyErr) {
      const directBase = CONFIG.endpoints[service];
      if (!proxy || !directBase) {
        throw proxyErr;
      }
      return fetchWithTimeout(`${directBase}${suffix}`, timeoutMs);
    }
  }

  /* ---------- 基础网络与 SWR 缓存 ---------- */

  function fetchWithTimeout(url, timeoutMs) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    return fetch(url, { signal: controller.signal })
      .then((res) => {
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        return res.json();
      })
      .finally(() => clearTimeout(timer));
  }

  function getCacheKey(lat, lng) {
    return `${CONFIG.storageKeys.forecastCachePrefix}${lat.toFixed(2)},${lng.toFixed(2)}`;
  }

  /**
   * SWR 缓存读取：
   *  - fresh (<= 15 min)：直接返回，不发网络请求
   *  - stale (15–90 min)：先返回旧数据秒开，后台静默更新
   */
  function readCacheWithStale(lat, lng) {
    try {
      if (typeof localStorage === 'undefined') return { status: 'miss', payload: null };
      const raw = localStorage.getItem(getCacheKey(lat, lng));
      if (!raw) return { status: 'miss', payload: null };
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.savedAt || !parsed.payload) {
        return { status: 'miss', payload: null };
      }
      const age = Date.now() - parsed.savedAt;
      if (age <= CONFIG.cacheTtlMs) {
        return { status: 'fresh', payload: parsed.payload };
      }
      if (age <= (CONFIG.staleTtlMs || CONFIG.cacheTtlMs * 6)) {
        return { status: 'stale', payload: parsed.payload };
      }
      return { status: 'miss', payload: null };
    } catch (_) {
      return { status: 'miss', payload: null };
    }
  }

  function writeCache(lat, lng, payload) {
    try {
      if (typeof localStorage === 'undefined') return;
      localStorage.setItem(
        getCacheKey(lat, lng),
        JSON.stringify({ savedAt: Date.now(), payload })
      );
    } catch (_) {}
  }

  /* ---------- 城市搜索（离线词库 0ms 秒搜 + 在线兜底） ---------- */

  function hasChinese(text) {
    return /[\u4e00-\u9fff]/.test(text);
  }

  function normalizeGeocodingItem(item) {
    const isCN = item.country_code === 'CN';
    return {
      name: item.name,
      admin1: item.admin1 || '',
      admin2: item.admin2 || '',
      country: isCN ? '中国' : item.country || '',
      countryCode: item.country_code || '',
      latitude: Number(item.latitude.toFixed(4)),
      longitude: Number(item.longitude.toFixed(4)),
      timezone: item.timezone || 'auto',
      population: item.population || 0,
    };
  }

  function searchLocalCities(query) {
    const q = query.trim().toLowerCase();
    if (!q) return { exact: [], partial: [] };
    const stripped = q.replace(/(特别行政区|自治区|市|省|区|县)$/u, '');

    const exact = [];
    const partial = [];
    for (let i = 0; i < CN_CITIES.length; i++) {
      const c = CN_CITIES[i];
      const name = c.name.toLowerCase();
      const py = (c.pinyin || '').toLowerCase();
      const admin = (c.admin1 || '').toLowerCase();

      if (name === q || (stripped && name === stripped) || (py && py === q)) {
        exact.push(c);
      } else if (
        name.includes(q) ||
        (stripped && name.includes(stripped)) ||
        (py && py.startsWith(q)) ||
        admin.includes(q)
      ) {
        partial.push(c);
      }
    }
    return { exact, partial };
  }

  /**
   * 中文 / 拼音 / 英文城市搜索
   * 优先毫秒级命中本地 130+ 中国城市词库；无精确命中时请求在线地理编码
   */
  async function searchCities(rawQuery) {
    const query = String(rawQuery || '').trim();
    if (!query) return [];

    const { exact, partial } = searchLocalCities(query);

    // 精确命中内置中国城市（如 北京/杭州/杭州市/丽江/敦煌/冷湖），0ms 瞬时返回
    if (exact.length > 0) {
      return [...exact, ...partial].slice(0, 8);
    }

    const stripped = query.replace(/(特别行政区|自治区|市|省|区|县)$/u, '').trim();
    const candidates = [query];
    if (stripped && stripped !== query) candidates.push(stripped);

    let apiResults = [];
    let apiFailed = false;

    for (const term of candidates) {
      const suffix = `?name=${encodeURIComponent(term)}&count=8&language=zh&format=json`;
      try {
        const data = await fetchServiceJson('geocoding', suffix, CONFIG.requestTimeoutMs);
        if (Array.isArray(data.results) && data.results.length > 0) {
          apiResults = data.results.map(normalizeGeocodingItem);
          break;
        }
      } catch (_) {
        apiFailed = true;
      }
    }

    const merged = [];
    const seen = new Set();
    const addUnique = (city) => {
      const key = `${city.name}|${city.countryCode}|${city.latitude.toFixed(1)},${city.longitude.toFixed(1)}`;
      if (!seen.has(key)) {
        seen.add(key);
        merged.push(city);
      }
    };

    if (hasChinese(query)) {
      apiResults.sort((a, b) => {
        const aCN = a.countryCode === 'CN' ? 1 : 0;
        const bCN = b.countryCode === 'CN' ? 1 : 0;
        if (aCN !== bCN) return bCN - aCN;
        return (b.population || 0) - (a.population || 0);
      });
    }

    partial.forEach(addUnique);
    apiResults.forEach(addUnique);

    if (merged.length === 0 && apiFailed) {
      throw new Error('城市搜索服务暂时不可达，请检查网络或从常用城市中选择');
    }

    return merged.slice(0, 8);
  }

  /* ---------- 光路采样点构建 ---------- */

  function buildSamplePoints(lat, lng, dateRef, utcOffsetSeconds) {
    const times = SUN.getTimesForDateString(dateRef, lat, lng, utcOffsetSeconds);
    const points = [
      { id: 'local', label: '本地', kind: 'local', distanceKm: 0, bearingDeg: null, latitude: lat, longitude: lng },
    ];

    CONFIG.rayDistancesKm.forEach((dist) => {
      const pt = SUN.destinationPoint(lat, lng, times.sunriseBearing, dist);
      points.push({
        id: `sunrise_${dist}`,
        label: `${dist} km`,
        kind: 'sunrise',
        distanceKm: dist,
        bearingDeg: times.sunriseBearing,
        latitude: pt.latitude,
        longitude: pt.longitude,
      });
    });

    CONFIG.rayDistancesKm.forEach((dist) => {
      const pt = SUN.destinationPoint(lat, lng, times.sunsetBearing, dist);
      points.push({
        id: `sunset_${dist}`,
        label: `${dist} km`,
        kind: 'sunset',
        distanceKm: dist,
        bearingDeg: times.sunsetBearing,
        latitude: pt.latitude,
        longitude: pt.longitude,
      });
    });

    return { points, refTimes: times };
  }

  /* ---------- wttr.in 备用源标准化 ---------- */

  function mapWwoToWmo(code) {
    const c = Number(code);
    if (c === 113) return 0;
    if (c === 116) return 2;
    if (c === 119 || c === 122) return 3;
    if (c === 143 || c === 248 || c === 260) return 45;
    if (c === 176 || c === 263 || c === 266 || c === 293 || c === 296) return 61;
    if (c === 299 || c === 302 || c === 353) return 63;
    if (c === 305 || c === 308 || c === 356 || c === 359) return 65;
    if (c === 179 || c === 182 || c === 185 || c === 281 || c === 284 || c === 311 || c === 314) return 66;
    if (c === 227 || c === 230 || c === 323 || c === 326 || c === 329 || c === 332 || c === 335 || c === 338 || c === 368 || c === 371) return 73;
    if (c === 200 || c === 386 || c === 389 || c === 392 || c === 395) return 95;
    return 2;
  }

  function parse12hTo24h(str) {
    if (!str || typeof str !== 'string') return null;
    const m = str.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
    if (!m) return null;
    let hh = Number(m[1]);
    const mm = m[2];
    const ap = m[3].toUpperCase();
    if (ap === 'AM' && hh === 12) hh = 0;
    else if (ap === 'PM' && hh < 12) hh += 12;
    return `${String(hh).padStart(2, '0')}:${mm}`;
  }

  function estimateCloudLayers(totalCloud, overcastChance, fogChance, precipProb, humidity) {
    const total = Math.max(0, Math.min(100, Number(totalCloud) || 0));
    if (total <= 3) return { low: 0, mid: 0, high: total };
    const lowSignal = Math.max(
      Number(fogChance) || 0,
      (Number(precipProb) || 0) * 0.9,
      humidity >= 85 ? (humidity - 65) * 1.4 : 0
    );
    const lowRatio = Math.max(0.1, Math.min(0.85, 0.15 + (lowSignal / 100) * 0.65));
    const low = Math.round(total * lowRatio);
    const remaining = Math.max(0, total - low * 0.65);
    const overcast = Number(overcastChance) || 0;
    const mid = Math.round(Math.min(100, remaining * (overcast > 60 ? 0.72 : 0.55)));
    const high = Math.round(Math.min(100, remaining * (overcast > 60 ? 0.5 : 0.72)));
    return { low, mid, high };
  }

  function normalizeWttrPayload(wttrJson, city, points, approxOffset) {
    if (!wttrJson || !Array.isArray(wttrJson.weather) || wttrJson.weather.length === 0) {
      throw new Error('wttr.in 报文为空');
    }

    const hourly = {
      time: [],
      temperature_2m: [],
      relative_humidity_2m: [],
      visibility: [],
      precipitation: [],
      precipitation_probability: [],
      weather_code: [],
      cloud_cover: [],
      cloud_cover_low: [],
      cloud_cover_mid: [],
      cloud_cover_high: [],
      wind_speed_10m: [],
      wind_direction_10m: [],
      surface_pressure: [],
    };

    const daily = {
      time: [],
      sunrise: [],
      sunset: [],
      weather_code: [],
      temperature_2m_max: [],
      temperature_2m_min: [],
      precipitation_sum: [],
      precipitation_probability_max: [],
    };

    const lerp = (a, b, t) => a + (b - a) * t;

    wttrJson.weather.forEach((dayObj) => {
      const dateStr = dayObj.date;
      const slots = Array.isArray(dayObj.hourly) ? dayObj.hourly : [];
      if (!dateStr || slots.length === 0) return;

      const parsedSlots = slots
        .map((s) => {
          const hour = Math.round(Number(s.time) / 100);
          const precipProb = Math.max(
            Number(s.chanceofrain) || 0,
            Number(s.chanceofsnow) || 0,
            Number(s.chanceofthunder) || 0
          );
          const humidity = Number(s.humidity) || 50;
          const totalCloud = Number(s.cloudcover) || 0;
          const layers = estimateCloudLayers(totalCloud, s.chanceofovercast, s.chanceoffog, precipProb, humidity);
          return {
            hour,
            temp: Number(s.tempC) || 0,
            humidity,
            visibility: (Number(s.visibility) || 10) * 1000,
            precip: (Number(s.precipMM) || 0) / 3,
            precipProb,
            weatherCode: mapWwoToWmo(s.weatherCode),
            totalCloud,
            lowCloud: layers.low,
            midCloud: layers.mid,
            highCloud: layers.high,
            windSpeed: Number(s.windspeedKmph) || 0,
            windDir: Number(s.winddirDegree) || 0,
            pressure: Number(s.pressure) || 1013,
          };
        })
        .sort((a, b) => a.hour - b.hour);

      for (let h = 0; h < 24; h++) {
        let left = parsedSlots[0];
        let right = parsedSlots[parsedSlots.length - 1];
        for (let i = 0; i < parsedSlots.length; i++) {
          if (parsedSlots[i].hour <= h) left = parsedSlots[i];
          if (parsedSlots[i].hour >= h) {
            right = parsedSlots[i];
            break;
          }
        }
        const span = right.hour - left.hour;
        const t = span > 0 ? (h - left.hour) / span : 0;

        hourly.time.push(`${dateStr}T${String(h).padStart(2, '0')}:00`);
        hourly.temperature_2m.push(Number(lerp(left.temp, right.temp, t).toFixed(1)));
        hourly.relative_humidity_2m.push(Math.round(lerp(left.humidity, right.humidity, t)));
        hourly.visibility.push(Math.round(lerp(left.visibility, right.visibility, t)));
        hourly.precipitation.push(Number(lerp(left.precip, right.precip, t).toFixed(2)));
        hourly.precipitation_probability.push(Math.round(lerp(left.precipProb, right.precipProb, t)));
        hourly.weather_code.push(t < 0.5 ? left.weatherCode : right.weatherCode);
        hourly.cloud_cover.push(Math.round(lerp(left.totalCloud, right.totalCloud, t)));
        hourly.cloud_cover_low.push(Math.round(lerp(left.lowCloud, right.lowCloud, t)));
        hourly.cloud_cover_mid.push(Math.round(lerp(left.midCloud, right.midCloud, t)));
        hourly.cloud_cover_high.push(Math.round(lerp(left.highCloud, right.highCloud, t)));
        hourly.wind_speed_10m.push(Number(lerp(left.windSpeed, right.windSpeed, t).toFixed(1)));
        hourly.wind_direction_10m.push(Math.round(lerp(left.windDir, right.windDir, t)));
        hourly.surface_pressure.push(Math.round(lerp(left.pressure, right.pressure, t)));
      }

      const astro = Array.isArray(dayObj.astronomy) && dayObj.astronomy[0] ? dayObj.astronomy[0] : {};
      const sunFallback = SUN.getTimesForDateString(dateStr, city.latitude, city.longitude, approxOffset);
      const formatFallbackHHMM = (d) => {
        if (!(d instanceof Date)) return '06:00';
        const s = new Date(d.getTime() + approxOffset * 1000);
        return `${String(s.getUTCHours()).padStart(2, '0')}:${String(s.getUTCMinutes()).padStart(2, '0')}`;
      };

      const sr = parse12hTo24h(astro.sunrise) || formatFallbackHHMM(sunFallback.sunrise);
      const ss = parse12hTo24h(astro.sunset) || formatFallbackHHMM(sunFallback.sunset);
      const midSlot = parsedSlots[Math.floor(parsedSlots.length / 2)] || parsedSlots[0];
      const maxPrecipProb = parsedSlots.reduce((m, s) => Math.max(m, s.precipProb), 0);
      const dayPrecipSum = parsedSlots.reduce((s, x) => s + x.precip * 3, 0);

      daily.time.push(dateStr);
      daily.sunrise.push(`${dateStr}T${sr}`);
      daily.sunset.push(`${dateStr}T${ss}`);
      daily.weather_code.push(midSlot.weatherCode);
      daily.temperature_2m_max.push(Number(dayObj.maxtempC));
      daily.temperature_2m_min.push(Number(dayObj.mintempC));
      daily.precipitation_sum.push(Number(dayPrecipSum.toFixed(1)));
      daily.precipitation_probability_max.push(Math.round(maxPrecipProb));
    });

    const unified = {
      timezone: city.timezone || 'auto',
      timezone_abbreviation: '',
      utc_offset_seconds: approxOffset,
      elevation: null,
      hourly,
      daily,
    };

    return {
      fetchedAt: new Date().toISOString(),
      source: {
        ...CONFIG.sources.wttr,
        estimatedCloudLayers: true,
        singlePointOnly: true,
      },
      city: {
        ...city,
        timezone: city.timezone || 'auto',
        utcOffsetSeconds: approxOffset,
        elevation: null,
      },
      points,
      weatherList: points.map(() => unified),
      airData: null,
      airAvailable: false,
      fromCache: false,
    };
  }

  /* ---------- Open-Meteo 两阶段瘦身拉取（本地 1 点秒开 + 精简 6 点光路 & AOD 并行补齐） ---------- */

  async function fetchFromOpenMeteo(city, points, approxOffset, useGfsFallback, onPartial) {
    const lat = Number(city.latitude);
    const lng = Number(city.longitude);
    const modelParam = useGfsFallback ? '&models=gfs_seamless' : '';

    const localHourlyVars = [
      'temperature_2m',
      'relative_humidity_2m',
      'visibility',
      'precipitation',
      'precipitation_probability',
      'weather_code',
      'cloud_cover',
      'cloud_cover_low',
      'cloud_cover_mid',
      'cloud_cover_high',
      'wind_speed_10m',
      'wind_direction_10m',
      'wind_speed_850hPa',
      'wind_speed_300hPa',
      'wind_speed_250hPa',
      'surface_pressure',
    ].join(',');

    const dailyVars = [
      'sunrise',
      'sunset',
      'weather_code',
      'temperature_2m_max',
      'temperature_2m_min',
      'precipitation_sum',
      'precipitation_probability_max',
    ].join(',');

    // 阶段 1：仅拉取本地 1 个坐标（载荷缩小 ~7 倍，快速渲染首屏）
    const localSuffix =
      `?latitude=${lat.toFixed(4)}&longitude=${lng.toFixed(4)}` +
      `&hourly=${localHourlyVars}&daily=${dailyVars}` +
      `&timezone=auto&forecast_days=${CONFIG.forecastDays}${modelParam}`;

    // 阶段 2A：6 个远端光路点仅拉取 4 个精简字段（体积缩小 ~75%）
    const remotePoints = points.slice(1);
    const raySuffix =
      !useGfsFallback && remotePoints.length > 0
        ? `?latitude=${remotePoints.map((p) => p.latitude.toFixed(4)).join(',')}` +
          `&longitude=${remotePoints.map((p) => p.longitude.toFixed(4)).join(',')}` +
          `&hourly=cloud_cover_low,cloud_cover_mid,cloud_cover_high,precipitation_probability` +
          `&timezone=auto&forecast_days=${CONFIG.forecastDays}`
        : null;

    // 阶段 2B：CAMS 气溶胶
    const airSuffix =
      `?latitude=${lat.toFixed(4)}&longitude=${lng.toFixed(4)}` +
      `&hourly=aerosol_optical_depth,dust,pm2_5,pm10` +
      `&timezone=auto&forecast_days=${CONFIG.airForecastDays || 6}`;

    // 全部并行发出，但首屏只等 localPromise 返回即可立刻渲染
    const localPromise = fetchServiceJson('weather', localSuffix, CONFIG.requestTimeoutMs);
    const rayPromise = raySuffix
      ? fetchServiceJson('weather', raySuffix, CONFIG.requestTimeoutMs).catch(() => null)
      : Promise.resolve(null);
    const airPromise = fetchServiceJson('airQuality', airSuffix, CONFIG.requestTimeoutMs).catch(() => null);

    const localData = await localPromise;
    if (!localData || !localData.hourly || !localData.daily) {
      throw new Error('Open-Meteo 本地气象报文格式异常');
    }

    const srcMeta = useGfsFallback
      ? CONFIG.sources['open-meteo-gfs']
      : CONFIG.sources['open-meteo'];

    const resolvedCity = {
      ...city,
      timezone: localData.timezone || city.timezone || 'auto',
      timezoneAbbreviation: localData.timezone_abbreviation || '',
      utcOffsetSeconds: localData.utc_offset_seconds || approxOffset,
      elevation: localData.elevation,
    };

    // 若调用方支持渐进渲染，立即推送阶段 1 首屏数据（不卡住等待 AOD 和 6 点光路）
    if (typeof onPartial === 'function' && !useGfsFallback) {
      onPartial({
        fetchedAt: new Date().toISOString(),
        source: {
          ...srcMeta,
          estimatedCloudLayers: false,
          singlePointOnly: true,
        },
        city: resolvedCity,
        points,
        weatherList: points.map(() => localData),
        airData: null,
        airAvailable: false,
        fromCache: false,
        isPartial: true,
      });
    }

    // 等待后台精简光路与 AOD 补齐
    const [rayData, airData] = await Promise.all([rayPromise, airPromise]);

    let weatherList = points.map(() => localData);
    let hasFullRay = false;
    if (rayData) {
      const rayList = Array.isArray(rayData) ? rayData : [rayData];
      if (rayList.length === remotePoints.length) {
        weatherList = [localData, ...rayList];
        hasFullRay = true;
      }
    }

    return {
      fetchedAt: new Date().toISOString(),
      source: {
        ...srcMeta,
        estimatedCloudLayers: false,
        singlePointOnly: !hasFullRay,
      },
      city: resolvedCity,
      points,
      weatherList,
      airData: airData && airData.hourly ? airData : null,
      airAvailable: Boolean(airData && airData.hourly),
      fromCache: false,
      isPartial: false,
    };
  }

  async function fetchFromWttr(city, points, approxOffset) {
    const lat = Number(city.latitude).toFixed(4);
    const lng = Number(city.longitude).toFixed(4);
    const wttrJson = await fetchServiceJson('wttr', `/${lat},${lng}?format=j1`, CONFIG.requestTimeoutMs);
    return normalizeWttrPayload(wttrJson, city, points, approxOffset);
  }

  /**
   * 获取指定城市的完整气象 + 光路 + 空气质量原始包
   * 支持：SWR 缓存秒开 + 两阶段瘦身渐进渲染 + 三级自动容灾 + 可选国内反代
   */
  async function fetchCityForecast(city, options) {
    const forceRefresh = Boolean(options && options.forceRefresh);
    const preferredSource = (options && options.preferredSource) || 'auto';
    const onPartial = options && typeof options.onPartial === 'function' ? options.onPartial : null;
    const lat = Number(city.latitude);
    const lng = Number(city.longitude);

    if (!forceRefresh && preferredSource === 'auto') {
      const cacheRes = readCacheWithStale(lat, lng);
      if (cacheRes.status === 'fresh') {
        return { ...cacheRes.payload, fromCache: true, isStale: false };
      }
      if (cacheRes.status === 'stale' && onPartial) {
        // 先用旧缓存 0ms 渲染首屏，同时继续在后台拉最新数据
        onPartial({ ...cacheRes.payload, fromCache: true, isStale: true });
      }
    }

    const now = new Date();
    const utcDateStr = now.toISOString().slice(0, 10);
    const approxOffset = Math.round(lng / 15) * 3600;
    const { points } = buildSamplePoints(lat, lng, utcDateStr, approxOffset);

    const chain =
      preferredSource === 'wttr'
        ? [() => fetchFromWttr(city, points, approxOffset)]
        : preferredSource === 'open-meteo-gfs'
          ? [() => fetchFromOpenMeteo(city, points, approxOffset, true, null)]
          : [
              () => fetchFromOpenMeteo(city, points, approxOffset, false, onPartial),
              () => fetchFromOpenMeteo(city, points, approxOffset, true, null),
              () => fetchFromWttr(city, points, approxOffset),
            ];

    const errors = [];
    for (let i = 0; i < chain.length; i++) {
      try {
        const payload = await chain[i]();
        if (preferredSource === 'auto') {
          writeCache(lat, lng, payload);
        }
        return payload;
      } catch (err) {
        errors.push(err && err.message ? err.message : String(err));
      }
    }

    throw new Error(`主源与备用气象源均不可达（${errors.join('；')}）`);
  }

  const AfterglowAPI = {
    searchCities,
    searchLocalCities,
    buildSamplePoints,
    fetchCityForecast,
    normalizeWttrPayload,
    getActiveProxyBase,
    resolveEndpoint,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = AfterglowAPI;
  } else {
    root.AfterglowAPI = AfterglowAPI;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
