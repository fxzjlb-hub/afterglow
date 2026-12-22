/**
 * 光污染地图与 Bortle 等级实时采样模块
 * 数据源：
 *  - 主光污染图层：David J. Lorenz 2025 World Atlas of Artificial Sky Brightness（原生 CORS）
 *  - 备用夜光图层：NASA GIBS VIIRS Black Marble（原生 CORS）
 *  - 底图：CARTO Dark Matter（无 Key，支持 CORS）
 */
(function (root) {
  'use strict';

  const CONFIG =
    typeof module !== 'undefined' && module.exports
      ? require('./config.js')
      : root.AfterglowConfig;

  const tileImageCache = new Map();

  /**
   * 经纬度 -> Web Mercator 瓦片坐标与片内小数位置 [0, 1)
   */
  function latLngToTile(lat, lng, z) {
    const latRad = (lat * Math.PI) / 180;
    const n = Math.pow(2, z);
    const xFloat = ((lng + 180) / 360) * n;
    const yFloat =
      ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;

    const x = Math.floor(xFloat);
    const y = Math.floor(yFloat);
    return {
      x: ((x % n) + n) % n,
      y: Math.max(0, Math.min(n - 1, y)),
      fracX: xFloat - Math.floor(xFloat),
      fracY: yFloat - Math.floor(yFloat),
    };
  }

  function rgbToHsv(r, g, b) {
    const rn = r / 255;
    const gn = g / 255;
    const bn = b / 255;
    const max = Math.max(rn, gn, bn);
    const min = Math.min(rn, gn, bn);
    const d = max - min;
    let h = 0;
    if (d !== 0) {
      if (max === rn) h = ((gn - bn) / d) % 6;
      else if (max === gn) h = (bn - rn) / d + 2;
      else h = (rn - gn) / d + 4;
      h *= 60;
      if (h < 0) h += 360;
    }
    const s = max === 0 ? 0 : d / max;
    return { h, s, v: max };
  }

  /**
   * 将 Lorenz 光污染图谱像素颜色映射为 Bortle 1–9 级
   */
  function lorenzPixelToBortle(r, g, b, a) {
    if (a < 25) return 1;
    const { h, s, v } = rgbToHsv(r, g, b);
    // 黑 / 灰阶：低光污染（Bortle 1-2）或城市中心纯白（Bortle 9）
    if (s < 0.16) {
      if (v > 0.78) return 9;
      if (v > 0.35) return 2;
      return 1;
    }
    // 蓝 -> 绿 -> 黄 -> 橙 -> 红 -> 粉白
    if (h >= 195 && h <= 265) return v > 0.65 ? 4 : 3; // 蓝
    if (h >= 75 && h < 195) return v > 0.65 ? 5 : 4;   // 绿/青绿
    if (h >= 42 && h < 75) return 6;                   // 黄
    if (h >= 18 && h < 42) return 7;                   // 橙
    if (h < 18 || h >= 335) return v > 0.72 ? 8 : 7;   // 红
    if (h >= 265 && h < 335) return 9;                 // 粉/洋红（强城市核心）
    return 5;
  }

  /**
   * 将 NASA VIIRS 夜光像素亮度映射为 Bortle 1–9 级（备用采样）
   */
  function viirsPixelToBortle(r, g, b, a) {
    if (a < 20) return 1;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    if (lum < 12) return 1;
    if (lum < 26) return 2;
    if (lum < 48) return 3;
    if (lum < 78) return 4;
    if (lum < 115) return 5;
    if (lum < 155) return 6;
    if (lum < 195) return 7;
    if (lum < 230) return 8;
    return 9;
  }

  function loadCorsImage(url) {
    if (tileImageCache.has(url)) {
      return tileImageCache.get(url);
    }
    const promise = new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => {
        tileImageCache.delete(url);
        reject(new Error(`瓦片加载失败: ${url}`));
      };
      img.src = url;
    });
    tileImageCache.set(url, promise);
    return promise;
  }

  async function samplePixelFromTile(url, fracX, fracY) {
    const img = await loadCorsImage(url);
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const px = Math.min(img.naturalWidth - 1, Math.max(0, Math.floor(fracX * img.naturalWidth)));
    const py = Math.min(img.naturalHeight - 1, Math.max(0, Math.floor(fracY * img.naturalHeight)));
    ctx.drawImage(img, px, py, 1, 1, 0, 0, 1, 1);
    return ctx.getImageData(0, 0, 1, 1).data;
  }

  /**
   * 采样任意经纬度的光污染 Bortle 等级（优先 Lorenz 2025，失败自动降级 NASA VIIRS）
   */
  async function sampleBortleAt(lat, lng) {
    if (typeof document === 'undefined') {
      return { cls: 6, source: '默认估算' };
    }
    const z = 6;
    const { x, y, fracX, fracY } = latLngToTile(lat, lng, z);

    const lorenzUrl = CONFIG.endpoints.tiles.lorenz2025
      .replace('{z}', z)
      .replace('{x}', x)
      .replace('{y}', y);

    try {
      const [r, g, b, a] = await samplePixelFromTile(lorenzUrl, fracX, fracY);
      return {
        cls: lorenzPixelToBortle(r, g, b, a),
        source: 'Lorenz 2025 光污染图谱',
      };
    } catch (_) {
      // 降级尝试 NASA VIIRS Black Marble
      const viirsUrl = CONFIG.endpoints.tiles.nasaViirs
        .replace('{z}', z)
        .replace('{y}', y)
        .replace('{x}', x);
      try {
        const [r, g, b, a] = await samplePixelFromTile(viirsUrl, fracX, fracY);
        return {
          cls: viirsPixelToBortle(r, g, b, a),
          source: 'NASA VIIRS 夜光卫星',
        };
      } catch (__) {
        return { cls: 6, source: '离线默认估算' };
      }
    }
  }

  /**
   * 创建 Leaflet 光污染地图控制器
   */
  function createMapController(containerId, options) {
    let map = null;
    let marker = null;
    let activeOverlayKey = 'lorenz';
    let overlays = {};
    let currentOpacity = 0.65;
    const onPick = options && options.onPick;

    function init(lat, lng) {
      if (map) {
        setView(lat, lng);
        return true;
      }
      if (typeof window.L === 'undefined') {
        return false;
      }

      map = window.L.map(containerId, {
        center: [lat, lng],
        zoom: 7,
        minZoom: 3,
        maxZoom: 13,
        zoomControl: true,
        attributionControl: false,
      });

      const darkBase = window.L.tileLayer(CONFIG.endpoints.tiles.osmBasemap, {
        maxZoom: 18,
        className: 'dark-osm-layer',
      });
      darkBase.addTo(map);

      overlays.lorenz = window.L.tileLayer(CONFIG.endpoints.tiles.lorenz2025, {
        maxNativeZoom: 6,
        maxZoom: 13,
        opacity: currentOpacity,
        crossOrigin: true,
      });

      overlays.viirs = window.L.tileLayer(CONFIG.endpoints.tiles.nasaViirs, {
        maxNativeZoom: 8,
        maxZoom: 13,
        opacity: currentOpacity,
        crossOrigin: true,
      });

      overlays[activeOverlayKey].addTo(map);

      marker = window.L.circleMarker([lat, lng], {
        radius: 7,
        color: '#ffffff',
        weight: 2.5,
        fillColor: '#4f9cf9',
        fillOpacity: 1,
      }).addTo(map);

      map.on('click', (e) => {
        const pickedLat = Number(e.latlng.lat.toFixed(4));
        const pickedLng = Number(e.latlng.lng.toFixed(4));
        marker.setLatLng([pickedLat, pickedLng]);
        if (typeof onPick === 'function') {
          onPick(pickedLat, pickedLng);
        }
      });

      return true;
    }

    function setView(lat, lng, zoom) {
      if (!map) return;
      if (marker) marker.setLatLng([lat, lng]);
      map.setView([lat, lng], zoom || Math.max(map.getZoom(), 7), { animate: true });
    }

    function setOverlay(key) {
      if (!map || !overlays[key] || key === activeOverlayKey) return;
      if (overlays[activeOverlayKey]) map.removeLayer(overlays[activeOverlayKey]);
      activeOverlayKey = key;
      overlays[activeOverlayKey].setOpacity(currentOpacity);
      overlays[activeOverlayKey].addTo(map);
    }

    function setOpacity(val) {
      currentOpacity = Math.max(0.15, Math.min(1, Number(val) || 0.65));
      if (overlays[activeOverlayKey]) {
        overlays[activeOverlayKey].setOpacity(currentOpacity);
      }
    }

    function invalidateSize() {
      if (map) {
        setTimeout(() => map.invalidateSize(), 60);
      }
    }

    return {
      init,
      setView,
      setOverlay,
      setOpacity,
      invalidateSize,
    };
  }

  /**
   * 创建朝晚霞光路交互地图控制器（支持点击选点、太阳方位角光路与 60/150/250km 遮挡节点、可选 RainViewer 降雨雷达）
   */
  function createAfterglowMapController(containerId, options) {
    const SUN =
      typeof module !== 'undefined' && module.exports
        ? require('./suncalc.js')
        : root.AfterglowSun;

    let map = null;
    let marker = null;
    let overlayGroup = null;
    let radarLayer = null;
    let radarEnabled = false;
    const onPick = options && options.onPick;

    function init(lat, lng) {
      if (map) {
        setView(lat, lng);
        return true;
      }
      if (typeof window.L === 'undefined') {
        return false;
      }

      map = window.L.map(containerId, {
        center: [lat, lng],
        zoom: 6,
        minZoom: 3,
        maxZoom: 13,
        zoomControl: true,
        attributionControl: false,
      });

      window.L.tileLayer(CONFIG.endpoints.tiles.osmBasemap, {
        maxZoom: 18,
        className: 'dark-osm-layer',
      }).addTo(map);

      overlayGroup = window.L.layerGroup().addTo(map);

      marker = window.L.circleMarker([lat, lng], {
        radius: 7,
        color: '#ffffff',
        weight: 2.5,
        fillColor: '#e88b3a',
        fillOpacity: 1,
      }).addTo(map);

      map.on('click', (e) => {
        const pickedLat = Number(e.latlng.lat.toFixed(4));
        const pickedLng = Number(e.latlng.lng.toFixed(4));
        marker.setLatLng([pickedLat, pickedLng]);
        if (typeof onPick === 'function') {
          onPick(pickedLat, pickedLng);
        }
      });

      return true;
    }

    function setView(lat, lng) {
      if (!map) return;
      if (marker) marker.setLatLng([lat, lng]);
      map.setView([lat, lng], map.getZoom(), { animate: true });
    }

    function updateRayOverlay(lat, lng, eventData) {
      if (!map || !overlayGroup || !eventData) return;
      overlayGroup.clearLayers();

      const accent = (eventData.level && eventData.level.color) || '#e88b3a';
      if (marker) {
        marker.setLatLng([lat, lng]);
        marker.setStyle({ fillColor: accent });
      }

      const bearing = eventData.azimuth ? eventData.azimuth.bearingDeg : 270;

      // 绘制日出/日落方向光路扇区（±12°，延伸至 250 km）
      if (SUN && typeof SUN.destinationPoint === 'function') {
        const leftPt = SUN.destinationPoint(lat, lng, (bearing - 12 + 360) % 360, 255);
        const midPt = SUN.destinationPoint(lat, lng, bearing, 260);
        const rightPt = SUN.destinationPoint(lat, lng, (bearing + 12) % 360, 255);
        window.L.polygon(
          [
            [lat, lng],
            [leftPt.latitude, leftPt.longitude],
            [midPt.latitude, midPt.longitude],
            [rightPt.latitude, rightPt.longitude],
          ],
          {
            color: accent,
            weight: 1,
            opacity: 0.38,
            fillColor: accent,
            fillOpacity: Math.max(0.08, Math.min(0.28, (eventData.probability || 30) / 360)),
            interactive: false,
          }
        ).addTo(overlayGroup);
      }

      // 绘制光路中心虚线与 60/150/250 km 云遮挡节点
      const pts = Array.isArray(eventData.rayPath)
        ? [...eventData.rayPath].sort((a, b) => a.distanceKm - b.distanceKm)
        : [];
      if (pts.length >= 2) {
        const latlngs = pts.map((p) => [p.latitude, p.longitude]);
        window.L.polyline(latlngs, {
          color: accent,
          weight: 2.2,
          dashArray: '5 5',
          opacity: 0.85,
          interactive: false,
        }).addTo(overlayGroup);

        pts.forEach((p) => {
          if (p.distanceKm === 0) return;
          const c = p.blockage >= 65 ? '#df5b5b' : p.blockage >= 35 ? '#e5a94c' : '#5bc979';
          window.L.circleMarker([p.latitude, p.longitude], {
            radius: 5.5,
            color: '#0f1318',
            weight: 1.5,
            fillColor: c,
            fillOpacity: 0.95,
          })
            .bindTooltip(
              `${p.distanceKm} km · 遮挡 ${p.blockage}%（高${p.highCloud}%/中${p.midCloud}%/低${p.lowCloud}%）`,
              { direction: 'top', offset: [0, -6] }
            )
            .addTo(overlayGroup);
        });
      }
    }

    async function toggleRadar(enable) {
      radarEnabled = Boolean(enable);
      if (!map) return false;
      if (!radarEnabled) {
        if (radarLayer) {
          map.removeLayer(radarLayer);
          radarLayer = null;
        }
        return false;
      }
      try {
        const res = await fetch('https://api.rainviewer.com/public/weather-maps.json');
        if (!res.ok) throw new Error('Radar HTTP error');
        const data = await res.json();
        const latest = data.radar && Array.isArray(data.radar.past)
          ? data.radar.past[data.radar.past.length - 1]
          : null;
        if (!latest || !data.host) return false;
        const url = `${data.host}${latest.path}/256/{z}/{x}/{y}/2/1_1.png`;
        if (radarLayer) map.removeLayer(radarLayer);
        radarLayer = window.L.tileLayer(url, {
          maxNativeZoom: 7,
          maxZoom: 13,
          opacity: 0.52,
        }).addTo(map);
        return true;
      } catch (_) {
        radarEnabled = false;
        return false;
      }
    }

    function invalidateSize() {
      if (map) {
        setTimeout(() => map.invalidateSize(), 60);
      }
    }

    return {
      init,
      setView,
      updateRayOverlay,
      toggleRadar,
      invalidateSize,
    };
  }

  const AfterglowLightMap = {
    latLngToTile,
    lorenzPixelToBortle,
    viirsPixelToBortle,
    sampleBortleAt,
    createMapController,
    createAfterglowMapController,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = AfterglowLightMap;
  } else {
    root.AfterglowLightMap = AfterglowLightMap;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
