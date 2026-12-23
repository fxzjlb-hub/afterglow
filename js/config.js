/**
 * 霞光（Afterglow）全局配置与常量
 * 零依赖，兼容浏览器经典脚本与 Node.js 测试环境。
 */
(function (root) {
  'use strict';

  const CONFIG = {
    appName: '霞光',
    version: '1.0.0',

    // 默认城市：北京
    defaultCity: {
      name: '北京',
      admin1: '北京市',
      country: '中国',
      countryCode: 'CN',
      latitude: 39.9042,
      longitude: 116.4074,
      timezone: 'Asia/Shanghai',
    },

    // 常用城市快捷入口（亦作为离线检索兜底）
    presetCities: [
      { name: '北京', admin1: '北京市', country: '中国', countryCode: 'CN', latitude: 39.9042, longitude: 116.4074, timezone: 'Asia/Shanghai' },
      { name: '上海', admin1: '上海市', country: '中国', countryCode: 'CN', latitude: 31.2304, longitude: 121.4737, timezone: 'Asia/Shanghai' },
      { name: '广州', admin1: '广东省', country: '中国', countryCode: 'CN', latitude: 23.1291, longitude: 113.2644, timezone: 'Asia/Shanghai' },
      { name: '深圳', admin1: '广东省', country: '中国', countryCode: 'CN', latitude: 22.5431, longitude: 114.0579, timezone: 'Asia/Shanghai' },
      { name: '杭州', admin1: '浙江省', country: '中国', countryCode: 'CN', latitude: 30.2741, longitude: 120.1551, timezone: 'Asia/Shanghai' },
      { name: '成都', admin1: '四川省', country: '中国', countryCode: 'CN', latitude: 30.5728, longitude: 104.0668, timezone: 'Asia/Shanghai' },
      { name: '西安', admin1: '陕西省', country: '中国', countryCode: 'CN', latitude: 34.3416, longitude: 108.9398, timezone: 'Asia/Shanghai' },
      { name: '南京', admin1: '江苏省', country: '中国', countryCode: 'CN', latitude: 32.0603, longitude: 118.7969, timezone: 'Asia/Shanghai' },
      { name: '武汉', admin1: '湖北省', country: '中国', countryCode: 'CN', latitude: 30.5928, longitude: 114.3055, timezone: 'Asia/Shanghai' },
      { name: '青岛', admin1: '山东省', country: '中国', countryCode: 'CN', latitude: 36.0671, longitude: 120.3826, timezone: 'Asia/Shanghai' },
      { name: '厦门', admin1: '福建省', country: '中国', countryCode: 'CN', latitude: 24.4798, longitude: 118.0894, timezone: 'Asia/Shanghai' },
      { name: '三亚', admin1: '海南省', country: '中国', countryCode: 'CN', latitude: 18.2528, longitude: 109.5119, timezone: 'Asia/Shanghai' },
      { name: '丽江', admin1: '云南省', country: '中国', countryCode: 'CN', latitude: 26.855, longitude: 100.2277, timezone: 'Asia/Shanghai' },
      { name: '拉萨', admin1: '西藏自治区', country: '中国', countryCode: 'CN', latitude: 29.6525, longitude: 91.1721, timezone: 'Asia/Shanghai' },
      { name: '哈尔滨', admin1: '黑龙江省', country: '中国', countryCode: 'CN', latitude: 45.8038, longitude: 126.535, timezone: 'Asia/Shanghai' },
      { name: '乌鲁木齐', admin1: '新疆维吾尔自治区', country: '中国', countryCode: 'CN', latitude: 43.8256, longitude: 87.6168, timezone: 'Asia/Urumqi' },
    ],

    // 可选国内边缘反代域名（方案 2：留空直连，填写后自动加速 Open-Meteo / wttr / RainViewer）
    // 详见 proxy/worker.js
    apiProxyBase: 'https://skylight.jlb9182.cc',

    // API 端点（均免费无 Key，原生支持 CORS 或经同域 Pages Functions 转发）
    endpoints: {
      weather: 'https://api.open-meteo.com/v1/forecast',
      airQuality: 'https://air-quality-api.open-meteo.com/v1/air-quality',
      geocoding: 'https://geocoding-api.open-meteo.com/v1/search',
      cnWeather: 'https://weatherapi.market.xiaomi.com/wtr-v3/weather/all',
      wttr: 'https://wttr.in',
      // 光污染地图与底图瓦片（国内优先：高德 / ArcGIS + 本地中国区光污染切片）
      tiles: {
        amapBasemap: 'https://webrd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}',
        arcgisDarkBase: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
        arcgisDarkRef: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
        osmBasemap: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
        localLpTiles: 'assets/lp/tile_{z}_{x}_{y}.png',
        lorenz2025: 'https://djlorenz.github.io/astronomy/image_tiles/tiles2025/tile_{z}_{x}_{y}.png',
        nasaViirs: 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_Black_Marble/default/2016-01-01/GoogleMapsCompatible_Level8/{z}/{y}/{x}.png',
      },
      // 已内置到本地 assets/lp/ 的中国及周边 Lorenz 2025 瓦片范围 [xMin, xMax, yMin, yMax]
      localLpBounds: {
        3: [5, 7, 2, 3],
        4: [11, 14, 5, 7],
        5: [22, 28, 10, 14],
        6: [44, 56, 20, 29],
      },
    },

    // 拍星适宜度等级
    stargazingLevels: [
      { min: 76, key: 'excellent', label: '极佳拍星', color: '#4f9cf9' },
      { min: 56, key: 'good', label: '适宜观星', color: '#38b28c' },
      { min: 35, key: 'fair', label: '勉强可见', color: '#d99a42' },
      { min: 0, key: 'poor', label: '不宜拍星', color: '#8a94a6' },
    ],

    // Bortle 1-9 光污染分级参考
    bortleScale: [
      { cls: 1, label: '极暗夜空', nelm: '7.6+', sqm: '22.0', color: '#1a1f2b' },
      { cls: 2, label: '典型暗夜', nelm: '7.1–7.5', sqm: '21.9', color: '#3a4252' },
      { cls: 3, label: '乡村暗夜', nelm: '6.6–7.0', sqm: '21.7', color: '#2b5ca8' },
      { cls: 4, label: '乡村/郊区', nelm: '6.2–6.5', sqm: '21.3', color: '#2e8b57' },
      { cls: 5, label: '明亮郊区', nelm: '5.6–6.1', sqm: '20.4', color: '#c4b82f' },
      { cls: 6, label: '郊区过渡', nelm: '5.1–5.5', sqm: '19.5', color: '#df8c2d' },
      { cls: 7, label: '城市边缘', nelm: '4.6–5.0', sqm: '18.9', color: '#d84f3c' },
      { cls: 8, label: '城市夜空', nelm: '4.1–4.5', sqm: '18.3', color: '#d64c8f' },
      { cls: 9, label: '城市核心', nelm: '≤4.0', sqm: '17.5', color: '#f0eef5' },
    ],

    // 气象源元数据（主源 -> 国内气象源 -> GFS 备用模型 -> wttr.in 四级自动降级）
    sources: {
      'open-meteo': {
        id: 'open-meteo',
        name: 'Open-Meteo 多模型（含光路采样）',
        shortName: 'Open-Meteo',
        isFallback: false,
      },
      'cn-weather': {
        id: 'cn-weather',
        name: '国内气象源（中国天气）',
        shortName: '中国天气',
        isFallback: true,
      },
      'open-meteo-gfs': {
        id: 'open-meteo-gfs',
        name: 'Open-Meteo GFS 备用模型',
        shortName: 'Open-Meteo GFS',
        isFallback: true,
      },
      wttr: {
        id: 'wttr',
        name: 'wttr.in 备用气象源',
        shortName: 'wttr.in',
        isFallback: true,
      },
    },

    // 请求与缓存策略
    forecastDays: 10, // 未来 10 日天气
    afterglowTrendDays: 4,
    airForecastDays: 6, // CAMS 全球气溶胶预报上限为 120 小时（约 5–6 个本地自然日）
    rayDistancesKm: [60, 150, 250], // 沿日出/日落方位角采样距离
    cacheTtlMs: 15 * 60 * 1000, // 15 分钟内直接命中缓存
    staleTtlMs: 90 * 60 * 1000, // 15–90 分钟内先秒出旧缓存，后台静默更新（SWR）
    requestTimeoutMs: 10000, // 10 秒超时

    storageKeys: {
      city: 'afterglow:city:v1',
      theme: 'afterglow:theme:v1',
      recentCities: 'afterglow:recent:v1',
      proxyBase: 'afterglow:proxy:v1',
      forecastCachePrefix: 'afterglow:cache:v4:',
    },

    // 概率等级映射
    levels: [
      { min: 75, key: 'epic', label: '火烧云高潜', shortLabel: '高潜', color: '#e0533c' },
      { min: 55, key: 'vivid', label: '柔和彩霞', shortLabel: '彩霞', color: '#e88b3a' },
      { min: 30, key: 'faint', label: '淡淡余晖', shortLabel: '余晖', color: '#b5925f' },
      { min: 0, key: 'low', label: '条件平淡', shortLabel: '平淡', color: '#708299' },
    ],

    // WMO 天气代码简表（中文）
    weatherCodes: {
      0: '晴朗',
      1: '大部晴朗',
      2: '局部多云',
      3: '阴天',
      45: '雾',
      48: '冻雾',
      51: '毛毛雨',
      53: '小毛毛雨',
      55: '中毛毛雨',
      56: '冻毛毛雨',
      57: '较强冻毛毛雨',
      61: '小雨',
      63: '中雨',
      65: '大雨',
      66: '冻雨',
      67: '较强冻雨',
      71: '小雪',
      73: '中雪',
      75: '大雪',
      77: '雪粒',
      80: '阵雨',
      81: '较强阵雨',
      82: '强阵雨',
      85: '阵雪',
      86: '强阵雪',
      95: '雷暴',
      96: '雷暴伴小冰雹',
      99: '雷暴伴强冰雹',
    },
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = CONFIG;
  } else {
    root.AfterglowConfig = CONFIG;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
