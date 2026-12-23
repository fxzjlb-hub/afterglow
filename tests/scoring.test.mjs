import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const CONFIG = require('../js/config.js');
const SUN = require('../js/suncalc.js');
const API = require('../js/api.js');
const SCORING = require('../js/scoring.js');
const STARGAZING = require('../js/stargazing.js');
const LIGHTMAP = require('../js/lightmap.js');

function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

function makeHourly(dateStr, overrides = {}) {
  const times = [];
  for (let h = 0; h < 24; h++) {
    times.push(`${dateStr}T${String(h).padStart(2, '0')}:00`);
  }
  const fill = (v) => Array(24).fill(v);
  return {
    time: times,
    temperature_2m: fill(overrides.temp ?? 4),
    relative_humidity_2m: fill(overrides.humidity ?? 45),
    visibility: fill(overrides.visibility ?? 20000),
    precipitation: fill(overrides.precipitation ?? 0),
    precipitation_probability: overrides.precipProbSeries ?? fill(overrides.precipProb ?? 0),
    weather_code: fill(overrides.weatherCode ?? 2),
    cloud_cover: fill(overrides.totalCloud ?? 48),
    cloud_cover_low: overrides.lowCloudSeries ?? fill(overrides.lowCloud ?? 5),
    cloud_cover_mid: fill(overrides.midCloud ?? 30),
    cloud_cover_high: fill(overrides.highCloud ?? 35),
    wind_speed_10m: fill(overrides.windSpeed ?? 12),
    wind_direction_10m: fill(overrides.windDir ?? 315),
    surface_pressure: fill(overrides.pressure ?? 1020),
  };
}

function makePayload(dateStr, localOpts, farOpts, airOpts = {}) {
  const { points } = API.buildSamplePoints(
    CONFIG.defaultCity.latitude,
    CONFIG.defaultCity.longitude,
    dateStr,
    8 * 3600
  );
  const weatherList = points.map((pt, idx) => ({
    timezone: 'Asia/Shanghai',
    utc_offset_seconds: 8 * 3600,
    elevation: 45,
    daily: {
      time: [dateStr],
      sunrise: [`${dateStr}T07:33`],
      sunset: [`${dateStr}T16:53`],
      weather_code: [localOpts.weatherCode ?? 2],
      temperature_2m_max: [6],
      temperature_2m_min: [-3],
      precipitation_probability_max: [localOpts.precipProb ?? 5],
    },
    hourly: makeHourly(dateStr, idx === 0 ? localOpts : farOpts),
  }));

  const times = weatherList[0].hourly.time;
  const airData =
    airOpts === null
      ? null
      : {
          hourly: {
            time: times,
            aerosol_optical_depth: Array(24).fill(airOpts.aod ?? 0.2),
            dust: Array(24).fill(airOpts.dust ?? 10),
            pm2_5: Array(24).fill(airOpts.pm25 ?? 18),
            pm10: Array(24).fill(airOpts.pm10 ?? 30),
          },
        };

  return {
    fetchedAt: '2026-12-22T08:00:00.000Z',
    city: { ...CONFIG.defaultCity, utcOffsetSeconds: 8 * 3600, elevation: 45 },
    points,
    weatherList,
    airData,
    airAvailable: Boolean(airData),
    fromCache: false,
  };
}

// 1. 天文验证：北京冬至（2026-12-22）
const beijingTimes = SUN.getTimesForDateString('2026-12-22', 39.9042, 116.4074, 8 * 3600);
const sunriseLocal = SCORING.formatLocalHHMM(beijingTimes.sunrise, 8 * 3600);
const sunsetLocal = SCORING.formatLocalHHMM(beijingTimes.sunset, 8 * 3600);
assert.match(sunriseLocal, /^07:3[0-9]$/, `北京冬至日出时间异常: ${sunriseLocal}`);
assert.match(sunsetLocal, /^16:5[0-9]$/, `北京冬至日落时间异常: ${sunsetLocal}`);
assert.ok(beijingTimes.sunriseBearing > 115 && beijingTimes.sunriseBearing < 126, `日出方位角异常: ${beijingTimes.sunriseBearing}`);
assert.ok(beijingTimes.sunsetBearing > 234 && beijingTimes.sunsetBearing < 245, `日落方位角异常: ${beijingTimes.sunsetBearing}`);
console.log(`PASS 天文计算: 北京 2026-12-22 日出 ${sunriseLocal} (${beijingTimes.sunriseBearing.toFixed(1)}°), 日落 ${sunsetLocal} (${beijingTimes.sunsetBearing.toFixed(1)}°)`);

// 2. 球面大圆采样距离验证
for (const d of CONFIG.rayDistancesKm) {
  const dest = SUN.destinationPoint(39.9042, 116.4074, beijingTimes.sunsetBearing, d);
  const actual = haversineKm(39.9042, 116.4074, dest.latitude, dest.longitude);
  assert.ok(Math.abs(actual - d) < 1.5, `大圆距离误差过大: 期望 ${d} km, 实际 ${actual.toFixed(2)} km`);
}
console.log('PASS 大圆光路采样距离验证 (60 / 150 / 250 km)');

// 3. 典型场景评分验证
const epic = SCORING.evaluateForecast(
  makePayload(
    '2026-12-22',
    { highCloud: 42, midCloud: 22, lowCloud: 5, totalCloud: 50, humidity: 44, visibility: 22000, precipProb: 0 },
    { highCloud: 15, midCloud: 10, lowCloud: 5, totalCloud: 20, precipProb: 0 },
    { aod: 0.22, dust: 5 }
  )
).days[0].sunset;

const clear = SCORING.evaluateForecast(
  makePayload(
    '2026-12-22',
    { highCloud: 0, midCloud: 0, lowCloud: 0, totalCloud: 0, humidity: 35, visibility: 25000, precipProb: 0 },
    { highCloud: 0, midCloud: 0, lowCloud: 0, totalCloud: 0, precipProb: 0 },
    { aod: 0.08, dust: 2 }
  )
).days[0].sunset;

const overcastRain = SCORING.evaluateForecast(
  makePayload(
    '2026-12-22',
    { highCloud: 90, midCloud: 95, lowCloud: 95, totalCloud: 100, humidity: 94, visibility: 2500, precipitation: 2.5, precipProb: 90, weatherCode: 63 },
    { highCloud: 90, midCloud: 90, lowCloud: 95, totalCloud: 100, precipProb: 85 },
    { aod: 0.85, dust: 20 }
  )
).days[0].sunset;

const horizonBlocked = SCORING.evaluateForecast(
  makePayload(
    '2026-12-22',
    { highCloud: 42, midCloud: 22, lowCloud: 5, totalCloud: 50, humidity: 44, visibility: 22000, precipProb: 0 },
    { highCloud: 80, midCloud: 85, lowCloud: 92, totalCloud: 100, precipProb: 60 },
    { aod: 0.22, dust: 5 }
  )
).days[0].sunset;

const noAirData = SCORING.evaluateForecast(
  makePayload(
    '2026-12-22',
    { highCloud: 40, midCloud: 20, lowCloud: 5, totalCloud: 45 },
    { highCloud: 15, midCloud: 10, lowCloud: 5, totalCloud: 20 },
    null
  )
).days[0].sunset;

assert.ok(epic.probability >= 80, `火烧云场景分偏低: ${epic.probability}`);
assert.ok(clear.probability >= 25 && clear.probability <= 48, `晴空场景分异常: ${clear.probability}`);
assert.ok(overcastRain.probability <= 15, `阴雨场景分偏高: ${overcastRain.probability}`);
assert.ok(horizonBlocked.probability + 25 < epic.probability, `远端光路遮挡惩罚不足: blocked=${horizonBlocked.probability}, epic=${epic.probability}`);
assert.equal(noAirData.metrics.aod, null, '缺失空气质量数据时 aod 应为 null');
assert.ok(noAirData.probability >= 75, `缺失 AOD 时评分异常: ${noAirData.probability}`);

// 4. 报文结构验证
const bulletin = SCORING.buildBulletinObject(
  CONFIG.defaultCity,
  { dateStr: '2026-12-22' },
  epic,
  CONFIG.sources['open-meteo']
);
assert.equal(bulletin.ray_path_km.length, 4);
assert.equal(bulletin.probability_pct, epic.probability);
assert.equal(bulletin.data_source, CONFIG.sources['open-meteo'].name);
assert.ok(bulletin.scoring_breakdown.canvas.score > 0);

// 5. 备用气象源 wttr.in 报文标准化与评分验证
const mockWttr = {
  weather: [
    {
      date: '2026-12-22',
      maxtempC: '2',
      mintempC: '-8',
      astronomy: [{ sunrise: '07:33 AM', sunset: '04:53 PM' }],
      hourly: [0, 300, 600, 900, 1200, 1500, 1800, 2100].map((t) => ({
        time: String(t),
        tempC: '-2',
        humidity: '52',
        visibility: '12',
        precipMM: '0.0',
        chanceofrain: '0',
        chanceofsnow: '0',
        chanceofthunder: '0',
        chanceoffog: '0',
        chanceofovercast: '35',
        cloudcover: '48',
        weatherCode: '116',
        windspeedKmph: '10',
        winddirDegree: '310',
        pressure: '1024',
      })),
    },
  ],
};
const { points: samplePts } = API.buildSamplePoints(39.9042, 116.4074, '2026-12-22', 8 * 3600);
const wttrNormalized = API.normalizeWttrPayload(mockWttr, CONFIG.defaultCity, samplePts, 8 * 3600);
const wttrEvaluated = SCORING.evaluateForecast(wttrNormalized);
assert.equal(wttrEvaluated.source.id, 'wttr');
assert.equal(wttrEvaluated.source.isFallback, true);
assert.equal(wttrEvaluated.days.length, 1);
assert.equal(wttrEvaluated.days[0].sunset.eventTime, '16:53');
assert.ok(wttrEvaluated.days[0].sunset.probability >= 45 && wttrEvaluated.days[0].sunset.probability <= 98);
console.log(`PASS 备用气象源 wttr.in 转换与评分: 日落=${wttrEvaluated.days[0].sunset.probability}%`);

// 5B. 国内气象源（中国天气）报文标准化与评分验证
const mockCn = {
  current: { humidity: { value: '48' }, pressure: { value: '1022' }, wind: { speed: { value: '10' }, direction: { value: '320' } } },
  aqi: { pm25: '25', pm10: '40' },
  forecastDaily: {
    temperature: { value: [{ from: '6', to: '-5' }, { from: '4', to: '-6' }] },
    weather: { value: [{ from: '1', to: '1' }, { from: '0', to: '0' }] },
    sunRiseSet: {
      value: [
        { from: '2026-12-23T07:33:00+08:00', to: '2026-12-23T16:53:00+08:00' },
        { from: '2026-12-24T07:33:00+08:00', to: '2026-12-24T16:54:00+08:00' },
      ],
    },
    precipitationProbability: { value: ['0', '0'] },
  },
  forecastHourly: { temperature: { pubTime: '2026-12-23T12:00:00+08:00', value: [5, 6] }, weather: { value: [1, 1] }, wind: { value: [] } },
};
const cnNormalized = API.normalizeCnWeatherPayload(mockCn, CONFIG.defaultCity, samplePts, 8 * 3600);
const cnEvaluated = SCORING.evaluateForecast(cnNormalized);
assert.equal(cnEvaluated.source.id, 'cn-weather');
assert.equal(cnEvaluated.days.length, 2);
assert.equal(cnEvaluated.days[0].sunset.eventTime, '16:53');
assert.ok(cnEvaluated.airAvailable === true && cnEvaluated.days[0].sunset.metrics.pm25 === 25);
console.log(`PASS 国内气象源（中国天气）转换与评分: 日落=${cnEvaluated.days[0].sunset.probability}%, PM2.5=${cnEvaluated.days[0].sunset.metrics.pm25}`);

// 6. 月升月落、视宁度与拍星适宜度验证
const moonTimes = SUN.getMoonTimesForDateString('2026-12-22', 39.9042, 116.4074, 8 * 3600);
const moonIllum = SUN.getMoonIllumination(new Date(Date.UTC(2026, 11, 22, 15, 0, 0)));
const mrStr = SCORING.formatLocalHHMM(moonTimes.rise, 8 * 3600);
const msStr = SCORING.formatLocalHHMM(moonTimes.set, 8 * 3600);
assert.ok(moonIllum.illuminationPct >= 88 && moonIllum.illuminationPct <= 99, `月面照度异常: ${moonIllum.illuminationPct}`);
assert.match(mrStr, /^14:[345][0-9]$/, `北京 2026-12-22 月升异常: ${mrStr}`);
assert.match(msStr, /^05:[1234][0-9]$/, `北京 2026-12-22 月落异常: ${msStr}`);
console.log(`PASS 月球历表: ${moonIllum.phaseName} ${moonIllum.illuminationPct}%, 月升 ${mrStr}, 月落 ${msStr}`);

const calmSeeing = STARGAZING.evaluateSeeing(36, 32, 12, 6);
const roughSeeing = STARGAZING.evaluateSeeing(165, 150, 45, 20);
assert.ok(calmSeeing.rating >= 4 && roughSeeing.rating <= 2, '视宁度急流分级异常');

const tileCoord = LIGHTMAP.latLngToTile(39.9042, 116.4074, 6);
assert.equal(tileCoord.x, 52);
assert.equal(tileCoord.y, 24);
assert.equal(LIGHTMAP.hasLocalLpTile(6, 52, 24), true);
assert.equal(LIGHTMAP.hasLocalLpTile(6, 10, 10), false);
assert.equal(LIGHTMAP.lorenzPixelToBortle(0, 0, 0, 0), 1);
assert.equal(LIGHTMAP.lorenzPixelToBortle(250, 245, 250, 255), 9);

// WGS-84 <-> GCJ-02 往返精度检验（北京）
const gcj = LIGHTMAP.wgs84ToGcj02(39.9042, 116.4074);
const backWgs = LIGHTMAP.gcj02ToWgs84(gcj.lat, gcj.lng);
assert.ok(Math.abs(gcj.lng - 116.4074) > 0.002, '北京 GCJ-02 偏移应生效');
assert.ok(Math.abs(backWgs.lat - 39.9042) < 0.0002 && Math.abs(backWgs.lng - 116.4074) < 0.0002, 'GCJ-02 逆变换误差过大');

const darkClearPayload = makePayload(
  '2026-12-22',
  { totalCloud: 5, precipProb: 0, precipitation: 0, humidity: 38, visibility: 25000 },
  { totalCloud: 5 }
);
const darkRes = STARGAZING.evaluateStargazing(darkClearPayload, { cls: 2, source: 'test' });
const tenDayCheck = SCORING.evaluateForecast(darkClearPayload);
assert.equal(tenDayCheck.days[0].cloudPct, 5);
assert.equal(tenDayCheck.days[0].clearPct, 95);
assert.match(tenDayCheck.days[0].sunriseTime, /^\d{2}:\d{2}$/);
assert.match(tenDayCheck.days[0].moonriseTime, /^\d{2}:\d{2}$/);
const cityRainRes = STARGAZING.evaluateStargazing(
  makePayload('2026-12-22', { totalCloud: 92, precipProb: 85, precipitation: 1.8 }, { totalCloud: 90 }),
  { cls: 9, source: 'test' }
);
assert.ok(darkRes.nights[0].score > cityRainRes.nights[0].score + 50, '拍星暗夜晴空与城市阴雨区分度不足');
console.log(`PASS 拍星预测: 暗夜晴空=${darkRes.nights[0].score}%, 城市阴雨=${cityRainRes.nights[0].score}%, 视宁度=${calmSeeing.label}/${roughSeeing.label}`);

// 7. 离线中国城市词库与代理 URL 路由验证
const cnLocalHit = API.searchLocalCities('冷湖');
assert.equal(cnLocalHit.exact.length, 1);
assert.equal(cnLocalHit.exact[0].name, '冷湖');
const cnSuffixHit = API.searchLocalCities('杭州市');
assert.equal(cnSuffixHit.exact[0].name, '杭州');
const cnPinyinHit = API.searchLocalCities('dunhuang');
assert.equal(cnPinyinHit.exact[0].name, '敦煌');
const oldProxy = CONFIG.apiProxyBase;
CONFIG.apiProxyBase = 'https://proxy.example.com/';
assert.equal(
  API.resolveEndpoint('weather', '?latitude=39.9'),
  'https://proxy.example.com/om-weather?latitude=39.9'
);
CONFIG.apiProxyBase = oldProxy;
console.log('PASS 离线中国城市词库（冷湖/杭州市/dunhuang）与边缘反代路由');

console.log(
  `PASS 场景评分验证: 火烧云=${epic.probability}%, 晴空=${clear.probability}%, 阴雨=${overcastRain.probability}%, 光路封堵=${horizonBlocked.probability}%, 无AOD降级=${noAirData.probability}%`
);
console.log('ALL TESTS PASSED');
