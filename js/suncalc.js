/**
 * 轻量太阳天文与球面几何计算模块
 * 算法参考 Vladimir Agafonkin 的 SunCalc (BSD-2-Clause) 及 NOAA 太阳位置公式。
 * 无任何外部依赖，同时支持浏览器与 Node.js。
 */
(function (root) {
  'use strict';

  const PI = Math.PI;
  const RAD = PI / 180;
  const DEG = 180 / PI;
  const DAY_MS = 1000 * 60 * 60 * 24;
  const J1970 = 2440588;
  const J2000 = 2451545;
  const OBLIQUITY = RAD * 23.4397;
  const J0 = 0.0009;
  const EARTH_RADIUS_KM = 6371;

  function toJulian(date) {
    return date.valueOf() / DAY_MS - 0.5 + J1970;
  }

  function fromJulian(j) {
    return new Date((j + 0.5 - J1970) * DAY_MS);
  }

  function toDays(date) {
    return toJulian(date) - J2000;
  }

  function rightAscension(l, b) {
    return Math.atan2(
      Math.sin(l) * Math.cos(OBLIQUITY) - Math.tan(b) * Math.sin(OBLIQUITY),
      Math.cos(l)
    );
  }

  function declination(l, b) {
    return Math.asin(
      Math.sin(b) * Math.cos(OBLIQUITY) +
        Math.cos(b) * Math.sin(OBLIQUITY) * Math.sin(l)
    );
  }

  function azimuthRad(H, phi, dec) {
    return Math.atan2(
      Math.sin(H),
      Math.cos(H) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi)
    );
  }

  function altitudeRad(H, phi, dec) {
    return Math.asin(
      Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H)
    );
  }

  function siderealTime(d, lw) {
    return RAD * (280.16 + 360.9856235 * d) - lw;
  }

  function solarMeanAnomaly(d) {
    return RAD * (357.5291 + 0.98560028 * d);
  }

  function eclipticLongitude(M) {
    const C =
      RAD * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
    const P = RAD * 102.9372;
    return M + C + P + PI;
  }

  function sunCoords(d) {
    const M = solarMeanAnomaly(d);
    const L = eclipticLongitude(M);
    return {
      dec: declination(L, 0),
      ra: rightAscension(L, 0),
    };
  }

  function julianCycle(d, lw) {
    return Math.round(d - J0 - lw / (2 * PI));
  }

  function approxTransit(Ht, lw, n) {
    return J0 + (Ht + lw) / (2 * PI) + n;
  }

  function solarTransitJ(ds, M, L) {
    return J2000 + ds + 0.0053 * Math.sin(M) - 0.0069 * Math.sin(2 * L);
  }

  function hourAngle(h, phi, d) {
    const cosH =
      (Math.sin(h) - Math.sin(phi) * Math.sin(d)) / (Math.cos(phi) * Math.cos(d));
    if (cosH > 1) return NaN; // 极夜
    if (cosH < -1) return NaN; // 极昼
    return Math.acos(cosH);
  }

  function getSetJ(h, lw, phi, dec, n, M, L) {
    const w = hourAngle(h, phi, dec);
    if (Number.isNaN(w)) return NaN;
    const a = approxTransit(w, lw, n);
    return solarTransitJ(a, M, L);
  }

  /**
   * 获取指定时刻与经纬度的太阳高度角与方位角
   * bearingDeg: 标准罗盘方位角（0°=正北, 90°=正东, 180°=正南, 270°=正西）
   */
  function getPosition(date, lat, lng) {
    const lw = RAD * -lng;
    const phi = RAD * lat;
    const d = toDays(date);
    const c = sunCoords(d);
    const H = siderealTime(d, lw) - c.ra;
    const az = azimuthRad(H, phi, c.dec);
    const alt = altitudeRad(H, phi, c.dec);
    const bearingDeg = ((az * DEG) + 180 + 360) % 360;

    return {
      azimuthRad: az,
      altitudeRad: alt,
      altitudeDeg: alt * DEG,
      bearingDeg,
    };
  }

  // [高度角(度), 日出侧键名, 日落侧键名]
  const SOLAR_EVENTS = [
    [-0.833, 'sunrise', 'sunset'],
    [-4, 'blueHourMorningEnd', 'blueHourEveningStart'],
    [-6, 'dawn', 'dusk'], // 同时对应蓝调时刻边界（-6° ~ -4°）
    [-18, 'astronomicalDawn', 'astronomicalDusk'], // 天文曙暮光（真正天文黑夜边界）
    [6, 'goldenHourMorningEnd', 'goldenHourEveningStart'],
  ];

  /**
   * 计算给定日期（建议使用该时区的当地正午 UTC 时间避免跨日偏差）的太阳关键时刻
   */
  function getTimes(date, lat, lng) {
    const lw = RAD * -lng;
    const phi = RAD * lat;
    const d = toDays(date);
    const n = julianCycle(d, lw);
    const ds = approxTransit(0, lw, n);
    const M = solarMeanAnomaly(ds);
    const L = eclipticLongitude(M);
    const dec = declination(L, 0);
    const Jnoon = solarTransitJ(ds, M, L);

    const result = {
      solarNoon: fromJulian(Jnoon),
    };

    for (let i = 0; i < SOLAR_EVENTS.length; i++) {
      const [angle, riseName, setName] = SOLAR_EVENTS[i];
      const Jset = getSetJ(angle * RAD, lw, phi, dec, n, M, L);
      if (Number.isNaN(Jset)) {
        result[riseName] = null;
        result[setName] = null;
      } else {
        const Jrise = Jnoon - (Jset - Jnoon);
        result[riseName] = fromJulian(Jrise);
        result[setName] = fromJulian(Jset);
      }
    }

    // 计算日出与日落时刻的罗盘方位角（度）
    result.sunriseBearing = result.sunrise
      ? getPosition(result.sunrise, lat, lng).bearingDeg
      : 90;
    result.sunsetBearing = result.sunset
      ? getPosition(result.sunset, lat, lng).bearingDeg
      : 270;

    return result;
  }

  /**
   * 将方位角（0°=正北）转换为中文八方位描述
   */
  function bearingToCompass(deg) {
    const dirs = ['正北', '东北', '正东', '东南', '正南', '西南', '正西', '西北'];
    const idx = Math.round(((deg % 360) + 360) % 360 / 45) % 8;
    return dirs[idx];
  }

  /**
   * 根据起点、方位角（0°=正北）和大圆距离（km）推算目标经纬度
   */
  function destinationPoint(lat, lng, bearingDeg, distanceKm) {
    const delta = distanceKm / EARTH_RADIUS_KM;
    const theta = bearingDeg * RAD;
    const phi1 = lat * RAD;
    const lambda1 = lng * RAD;

    const sinPhi2 =
      Math.sin(phi1) * Math.cos(delta) +
      Math.cos(phi1) * Math.sin(delta) * Math.cos(theta);
    const phi2 = Math.asin(Math.max(-1, Math.min(1, sinPhi2)));

    const y = Math.sin(theta) * Math.sin(delta) * Math.cos(phi1);
    const x = Math.cos(delta) - Math.sin(phi1) * Math.sin(phi2);
    let lambda2 = lambda1 + Math.atan2(y, x);
    lambda2 = ((lambda2 + 3 * PI) % (2 * PI)) - PI;

    return {
      latitude: Number((phi2 * DEG).toFixed(4)),
      longitude: Number((lambda2 * DEG).toFixed(4)),
    };
  }

  /**
   * 根据 "YYYY-MM-DD" 字符串构造该日期的参考时刻，计算当日天文数据
   * offsetHours 用来补偿时区（如东八区传入 8，避免 UTC 00:00~12:00 跨日偏差）
   */
  function getTimesForDateString(dateStr, lat, lng, utcOffsetSeconds) {
    const [y, m, d] = dateStr.split('-').map(Number);
    const offsetSec = Number.isFinite(utcOffsetSeconds) ? utcOffsetSeconds : Math.round(lng / 15) * 3600;
    // 取当地正午对应的 UTC 时间戳
    const localNoonUtcMs = Date.UTC(y, m - 1, d, 12, 0, 0) - offsetSec * 1000;
    return getTimes(new Date(localNoonUtcMs), lat, lng);
  }

  /* ---------- 月球历表计算（月相、照度、月升月落） ---------- */

  function moonCoords(d) {
    const L = RAD * (218.316 + 13.176396 * d); // 黄经
    const M = RAD * (134.963 + 13.064993 * d); // 平近点角
    const F = RAD * (93.272 + 13.229350 * d); // 纬度幅角

    const l = L + RAD * 6.289 * Math.sin(M);
    const b = RAD * 5.128 * Math.sin(F);
    const dt = 385001 - 20905 * Math.cos(M); // 地月距离 km

    return {
      ra: rightAscension(l, b),
      dec: declination(l, b),
      dist: dt,
    };
  }

  function astroRefraction(h) {
    if (h < 0) h = 0;
    return 0.0002967 / Math.tan(h + 0.00312536 / (h + 0.08901179));
  }

  function getMoonPosition(date, lat, lng) {
    const lw = RAD * -lng;
    const phi = RAD * lat;
    const d = toDays(date);
    const c = moonCoords(d);
    const H = siderealTime(d, lw) - c.ra;
    let h = altitudeRad(H, phi, c.dec);
    h = h + astroRefraction(h);
    const az = azimuthRad(H, phi, c.dec);
    return {
      azimuthRad: az,
      altitudeRad: h,
      altitudeDeg: h * DEG,
      bearingDeg: ((az * DEG) + 180 + 360) % 360,
      distanceKm: c.dist,
    };
  }

  function getMoonPhaseName(phase) {
    if (phase < 0.03 || phase >= 0.97) return '新月';
    if (phase < 0.22) return '蛾眉月';
    if (phase < 0.28) return '上弦月';
    if (phase < 0.47) return '盈凸月';
    if (phase < 0.53) return '满月';
    if (phase < 0.72) return '亏凸月';
    if (phase < 0.78) return '下弦月';
    return '残月';
  }

  /**
   * 计算月面照度（0~1）与月相（0=新月, 0.5=满月）
   */
  function getMoonIllumination(date) {
    const d = toDays(date);
    const s = sunCoords(d);
    const m = moonCoords(d);
    const sdist = 149598000;

    const phi = Math.acos(
      Math.sin(s.dec) * Math.sin(m.dec) +
        Math.cos(s.dec) * Math.cos(m.dec) * Math.cos(s.ra - m.ra)
    );
    const inc = Math.atan2(sdist * Math.sin(phi), m.dist - sdist * Math.cos(phi));
    const angle = Math.atan2(
      Math.cos(s.dec) * Math.sin(s.ra - m.ra),
      Math.sin(s.dec) * Math.cos(m.dec) -
        Math.cos(s.dec) * Math.sin(m.dec) * Math.cos(s.ra - m.ra)
    );
    const fraction = (1 + Math.cos(inc)) / 2;
    const phase = 0.5 + (0.5 * inc * (angle < 0 ? -1 : 1)) / PI;

    return {
      fraction,
      illuminationPct: Math.round(fraction * 100),
      phase,
      phaseName: getMoonPhaseName(phase),
    };
  }

  /**
   * 计算指定本地日期 ("YYYY-MM-DD") 的月升与月落时刻（SunCalc 抛物线插值法）
   */
  function getMoonTimesForDateString(dateStr, lat, lng, utcOffsetSeconds) {
    const [y, m, d] = dateStr.split('-').map(Number);
    const offsetSec = Number.isFinite(utcOffsetSeconds)
      ? utcOffsetSeconds
      : Math.round(lng / 15) * 3600;
    const startUtcMs = Date.UTC(y, m - 1, d, 0, 0, 0) - offsetSec * 1000;
    const hc = 0.133 * RAD;

    const hoursLater = (ms, h) => new Date(ms + h * 3600 * 1000);
    let h0 = getMoonPosition(new Date(startUtcMs), lat, lng).altitudeRad - hc;
    let rise = null;
    let set = null;
    let ye = 0;

    for (let i = 1; i <= 24; i += 2) {
      const h1 = getMoonPosition(hoursLater(startUtcMs, i), lat, lng).altitudeRad - hc;
      const h2 = getMoonPosition(hoursLater(startUtcMs, i + 1), lat, lng).altitudeRad - hc;

      const a = (h0 + h2) / 2 - h1;
      const b = (h2 - h0) / 2;
      const xe = -b / (2 * a);
      ye = (a * xe + b) * xe + h1;
      const disc = b * b - 4 * a * h1;
      let roots = 0;
      let x1 = 0;
      let x2 = 0;

      if (disc >= 0) {
        const dx = Math.sqrt(disc) / (Math.abs(a) * 2);
        x1 = xe - dx;
        x2 = xe + dx;
        if (Math.abs(x1) <= 1) roots++;
        if (Math.abs(x2) <= 1) roots++;
        if (x1 < -1) x1 = x2;
      }

      if (roots === 1) {
        if (h0 < 0) rise = i + x1;
        else set = i + x1;
      } else if (roots === 2) {
        rise = i + (ye < 0 ? x2 : x1);
        set = i + (ye < 0 ? x1 : x2);
      }

      if (rise !== null && set !== null) break;
      h0 = h2;
    }

    const result = {
      rise: rise !== null ? hoursLater(startUtcMs, rise) : null,
      set: set !== null ? hoursLater(startUtcMs, set) : null,
      alwaysUp: rise === null && set === null && ye > 0,
      alwaysDown: rise === null && set === null && ye <= 0,
    };
    return result;
  }

  const AfterglowSun = {
    getPosition,
    getTimes,
    getTimesForDateString,
    getMoonPosition,
    getMoonIllumination,
    getMoonTimesForDateString,
    bearingToCompass,
    destinationPoint,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = AfterglowSun;
  } else {
    root.AfterglowSun = AfterglowSun;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
