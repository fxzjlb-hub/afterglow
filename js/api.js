/**
 * 数据请求与缓存模块（Open-Meteo 气象预报 / 空气质量 / 中文地理编码）
 * 特点：
 *  - 零 API Key，原生 CORS，支持浏览器直连
 *  - 单次批量请求本地 + 朝霞/晚霞光路采样点（共 7 个坐标）
 *  - 支持中文城市搜索（自动兼容“市/区/县/省”后缀）与常用城市兜底
 *  - localStorage 15 分钟缓存 + 请求超时控制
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

  function readCache(lat, lng) {
    try {
      if (typeof localStorage === 'undefined') return null;
      const raw = localStorage.getItem(getCacheKey(lat, lng));
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.savedAt || Date.now() - parsed.savedAt > CONFIG.cacheTtlMs) {
        return null;
      }
      return parsed.payload;
    } catch (_) {
      return null;
    }
  }

  function writeCache(lat, lng, payload) {
    try {
      if (typeof localStorage === 'undefined') return;
      localStorage.setItem(
        getCacheKey(lat, lng),
        JSON.stringify({ savedAt: Date.now(), payload })
      );
    } catch (_) {
      // 忽略隐私模式或配额超限
    }
  }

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

  function matchPresets(query) {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const stripped = q.replace(/(特别行政区|自治区|市|省|区|县)$/u, '');
    return CONFIG.presetCities.filter((c) => {
      const name = c.name.toLowerCase();
      const admin = (c.admin1 || '').toLowerCase();
      return (
        name.includes(q) ||
        (stripped && name.includes(stripped)) ||
        admin.includes(q)
      );
    });
  }

  /**
   * 中文 / 拼音 / 英文城市搜索
   * 自动去掉常见行政后缀重试，提高中文地名命中率
   */
  async function searchCities(rawQuery) {
    const query = String(rawQuery || '').trim();
    if (!query) return [];

    const stripped = query.replace(/(特别行政区|自治区|市|省|区|县)$/u, '').trim();
    const candidates = [query];
    if (stripped && stripped !== query) candidates.push(stripped);

    let apiResults = [];
    let apiFailed = false;

    for (const term of candidates) {
      const url =
        `${CONFIG.endpoints.geocoding}?name=${encodeURIComponent(term)}` +
        `&count=8&language=zh&format=json`;
      try {
        const data = await fetchWithTimeout(url, CONFIG.requestTimeoutMs);
        if (Array.isArray(data.results) && data.results.length > 0) {
          apiResults = data.results.map(normalizeGeocodingItem);
          break;
        }
      } catch (err) {
        apiFailed = true;
      }
    }

    // 合并常用城市兜底（去重）
    const presetMatches = matchPresets(query);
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
      // 中文查询优先展示中国城市与人口较高的匹配
      apiResults.sort((a, b) => {
        const aCN = a.countryCode === 'CN' ? 1 : 0;
        const bCN = b.countryCode === 'CN' ? 1 : 0;
        if (aCN !== bCN) return bCN - aCN;
        return (b.population || 0) - (a.population || 0);
      });
    }

    // 常用城市精确命中优先，避免知名地级市被同名小村镇排在前面（如“丽江”）
    const exactPresets = presetMatches.filter(
      (c) => c.name === query || (stripped && c.name === stripped)
    );
    exactPresets.forEach(addUnique);
    apiResults.forEach(addUnique);
    presetMatches.forEach(addUnique);

    if (merged.length === 0 && apiFailed) {
      throw new Error('城市搜索服务暂时不可达，请检查网络或从常用城市中选择');
    }

    return merged.slice(0, 8);
  }

  /**
   * 构造本地 + 朝霞/晚霞光路采样坐标列表
   * 0: 目标城市
   * 1..3: 日出方向 60/150/250 km
   * 4..6: 日落方向 60/150/250 km
   */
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

  // WorldWeatherOnline 天气代码 -> WMO 近似映射（供 wttr.in 备用源使用）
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

  /**
   * 解析 wttr.in 的 "07:33 AM" / "04:53 PM" 时刻为 24 小时制 "HH:MM"
   */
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

  /**
   * 根据总云量、阴天/起雾/降水概率与湿度，估算高/中/低云分层（供无分层云量备用源使用）
   */
  function estimateCloudLayers(totalCloud, overcastChance, fogChance, precipProb, humidity) {
    const total = Math.max(0, Math.min(100, Number(totalCloud) || 0));
    if (total <= 3) {
      return { low: 0, mid: 0, high: total };
    }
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

  /**
   * 将 wttr.in (format=j1) 3 小时间隔报文标准化为与 Open-Meteo 一致的逐小时结构
   */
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
          const layers = estimateCloudLayers(
            totalCloud,
            s.chanceofovercast,
            s.chanceoffog,
            precipProb,
            humidity
          );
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

      // 线性插值展开为 24 小时逐时数组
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

    // 单点备用源复用本地气象填充 7 点结构，保证下游管线统一
    const weatherList = points.map(() => unified);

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
      weatherList,
      airData: null,
      airAvailable: false,
      fromCache: false,
    };
  }

  /**
   * 尝试从 Open-Meteo 拉取（主源 7 点光路，或备用 GFS 单点模型）
   */
  async function fetchFromOpenMeteo(city, points, approxOffset, useGfsFallback) {
    const lat = Number(city.latitude);
    const lng = Number(city.longitude);
    const queryPoints = useGfsFallback ? [points[0]] : points;

    const lats = queryPoints.map((p) => p.latitude.toFixed(4)).join(',');
    const lons = queryPoints.map((p) => p.longitude.toFixed(4)).join(',');

    const weatherHourlyVars = [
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

    const modelParam = useGfsFallback ? '&models=gfs_seamless' : '';
    const weatherUrl =
      `${CONFIG.endpoints.weather}?latitude=${lats}&longitude=${lons}` +
      `&hourly=${weatherHourlyVars}&daily=${dailyVars}` +
      `&timezone=auto&forecast_days=${CONFIG.forecastDays}${modelParam}`;

    const airUrl =
      `${CONFIG.endpoints.airQuality}?latitude=${lat.toFixed(4)}&longitude=${lng.toFixed(4)}` +
      `&hourly=aerosol_optical_depth,dust,pm2_5,pm10` +
      `&timezone=auto&forecast_days=${CONFIG.airForecastDays || 4}`;

    const [weatherRes, airRes] = await Promise.allSettled([
      fetchWithTimeout(weatherUrl, CONFIG.requestTimeoutMs),
      fetchWithTimeout(airUrl, CONFIG.requestTimeoutMs),
    ]);

    if (weatherRes.status !== 'fulfilled') {
      throw new Error(
        useGfsFallback
          ? 'Open-Meteo GFS 备用模型请求失败'
          : 'Open-Meteo 主气象源响应超时或网络异常'
      );
    }

    const rawList = Array.isArray(weatherRes.value)
      ? weatherRes.value
      : [weatherRes.value];

    if (!rawList[0] || !rawList[0].hourly || !rawList[0].daily) {
      throw new Error('Open-Meteo 报文格式异常');
    }

    const weatherList = useGfsFallback ? points.map(() => rawList[0]) : rawList;
    const airData = airRes.status === 'fulfilled' ? airRes.value : null;
    const srcMeta = useGfsFallback ? CONFIG.sources['open-meteo-gfs'] : CONFIG.sources['open-meteo'];

    return {
      fetchedAt: new Date().toISOString(),
      source: {
        ...srcMeta,
        estimatedCloudLayers: false,
        singlePointOnly: Boolean(useGfsFallback),
      },
      city: {
        ...city,
        timezone: rawList[0].timezone || city.timezone || 'auto',
        timezoneAbbreviation: rawList[0].timezone_abbreviation || '',
        utcOffsetSeconds: rawList[0].utc_offset_seconds || approxOffset,
        elevation: rawList[0].elevation,
      },
      points,
      weatherList,
      airData,
      airAvailable: Boolean(airData && airData.hourly),
      fromCache: false,
    };
  }

  /**
   * 尝试从独立第三方备用源 wttr.in 拉取（原生 CORS，零 Key）
   */
  async function fetchFromWttr(city, points, approxOffset) {
    const lat = Number(city.latitude).toFixed(4);
    const lng = Number(city.longitude).toFixed(4);
    const url = `${CONFIG.endpoints.wttr}/${lat},${lng}?format=j1`;
    const wttrJson = await fetchWithTimeout(url, CONFIG.requestTimeoutMs);
    return normalizeWttrPayload(wttrJson, city, points, approxOffset);
  }

  /**
   * 获取指定城市的完整气象 + 光路 + 空气质量原始包
   * 内置三级自动容灾：Open-Meteo 主源 -> Open-Meteo GFS 备用模型 -> wttr.in 独立备用源
   */
  async function fetchCityForecast(city, options) {
    const forceRefresh = Boolean(options && options.forceRefresh);
    const preferredSource = (options && options.preferredSource) || 'auto';
    const lat = Number(city.latitude);
    const lng = Number(city.longitude);

    if (!forceRefresh && preferredSource === 'auto') {
      const cached = readCache(lat, lng);
      if (cached) {
        return { ...cached, fromCache: true };
      }
    }

    // 用当前日期推算日出/日落方位角（4 天内方位角仅偏移约 0.5°~1°）
    const now = new Date();
    const utcDateStr = now.toISOString().slice(0, 10);
    const approxOffset = Math.round(lng / 15) * 3600;
    const { points } = buildSamplePoints(lat, lng, utcDateStr, approxOffset);

    const chain =
      preferredSource === 'wttr'
        ? [() => fetchFromWttr(city, points, approxOffset)]
        : preferredSource === 'open-meteo-gfs'
          ? [() => fetchFromOpenMeteo(city, points, approxOffset, true)]
          : [
              () => fetchFromOpenMeteo(city, points, approxOffset, false),
              () => fetchFromOpenMeteo(city, points, approxOffset, true),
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
    buildSamplePoints,
    fetchCityForecast,
    normalizeWttrPayload,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = AfterglowAPI;
  } else {
    root.AfterglowAPI = AfterglowAPI;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
