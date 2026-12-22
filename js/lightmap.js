/**
 * 光污染地图、朝晚霞光路地图、国内底图切换（含 WGS-84 <-> GCJ-02 纠偏）与本地 Bortle 采样模块
 * 国内网络优化：
 *  - Leaflet 引擎已本地化至 vendor/leaflet/
 *  - 底图支持高德暗色（国内极速、自动 GCJ-02 纠偏）、ArcGIS 深灰（WGS-84 无偏移）、OSM（海外备用）
 *  - 中国及周边 z=3..6 Lorenz 2025 光污染瓦片已内置于 assets/lp/，国内零外网秒开
 */
(function (root) {
  'use strict';

  const CONFIG =
    typeof module !== 'undefined' && module.exports
      ? require('./config.js')
      : root.AfterglowConfig;

  const tileImageCache = new Map();
  const TRANSPARENT_PNG =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

  /* ---------- WGS-84 <-> GCJ-02 坐标系转换（仅对中国大陆区域生效） ---------- */
  const PI = Math.PI;
  const A_AXIS = 6378245.0;
  const EE = 0.00669342162296594323;

  function outOfChina(lat, lng) {
    return lng < 72.004 || lng > 137.8347 || lat < 0.8293 || lat > 55.8271;
  }

  function transformLat(x, y) {
    let ret =
      -100.0 +
      2.0 * x +
      3.0 * y +
      0.2 * y * y +
      0.1 * x * y +
      0.2 * Math.sqrt(Math.abs(x));
    ret += ((20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0) / 3.0;
    ret += ((20.0 * Math.sin(y * PI) + 40.0 * Math.sin((y / 3.0) * PI)) * 2.0) / 3.0;
    ret += ((160.0 * Math.sin((y / 12.0) * PI) + 320 * Math.sin((y * PI) / 30.0)) * 2.0) / 3.0;
    return ret;
  }

  function transformLng(x, y) {
    let ret =
      300.0 +
      x +
      2.0 * y +
      0.1 * x * x +
      0.1 * x * y +
      0.1 * Math.sqrt(Math.abs(x));
    ret += ((20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0) / 3.0;
    ret += ((20.0 * Math.sin(x * PI) + 40.0 * Math.sin((x / 3.0) * PI)) * 2.0) / 3.0;
    ret += ((150.0 * Math.sin((x / 12.0) * PI) + 300.0 * Math.sin((x / 30.0) * PI)) * 2.0) / 3.0;
    return ret;
  }

  function gcjDelta(lat, lng) {
    let dLat = transformLat(lng - 105.0, lat - 35.0);
    let dLng = transformLng(lng - 105.0, lat - 35.0);
    const radLat = (lat / 180.0) * PI;
    let magic = Math.sin(radLat);
    magic = 1 - EE * magic * magic;
    const sqrtMagic = Math.sqrt(magic);
    dLat = (dLat * 180.0) / (((A_AXIS * (1 - EE)) / (magic * sqrtMagic)) * PI);
    dLng = (dLng * 180.0) / ((A_AXIS / sqrtMagic) * Math.cos(radLat) * PI);
    return { dLat, dLng };
  }

  function wgs84ToGcj02(lat, lng) {
    if (outOfChina(lat, lng)) return { lat, lng };
    const { dLat, dLng } = gcjDelta(lat, lng);
    return { lat: lat + dLat, lng: lng + dLng };
  }

  function gcj02ToWgs84(lat, lng) {
    if (outOfChina(lat, lng)) return { lat, lng };
    const { dLat, dLng } = gcjDelta(lat, lng);
    return { lat: lat - dLat, lng: lng - dLng };
  }

  /* ---------- 瓦片坐标与 Bortle 采样 ---------- */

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

  function hasLocalLpTile(z, x, y) {
    const b = CONFIG.endpoints.localLpBounds && CONFIG.endpoints.localLpBounds[z];
    if (!b) return false;
    return x >= b[0] && x <= b[1] && y >= b[2] && y <= b[3];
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

  function lorenzPixelToBortle(r, g, b, a) {
    if (a < 25) return 1;
    const { h, s, v } = rgbToHsv(r, g, b);
    if (s < 0.16) {
      if (v > 0.78) return 9;
      if (v > 0.35) return 2;
      return 1;
    }
    if (h >= 195 && h <= 265) return v > 0.65 ? 4 : 3;
    if (h >= 75 && h < 195) return v > 0.65 ? 5 : 4;
    if (h >= 42 && h < 75) return 6;
    if (h >= 18 && h < 42) return 7;
    if (h < 18 || h >= 335) return v > 0.72 ? 8 : 7;
    if (h >= 265 && h < 335) return 9;
    return 5;
  }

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

  function loadImage(url, useCors) {
    if (tileImageCache.has(url)) {
      return tileImageCache.get(url);
    }
    const promise = new Promise((resolve, reject) => {
      const img = new Image();
      if (useCors) img.crossOrigin = 'anonymous';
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

  async function samplePixelFromTile(url, fracX, fracY, useCors) {
    const img = await loadImage(url, useCors);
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
   * 采样任意经纬度的光污染 Bortle 等级
   * 优先顺序：本地中国区 Lorenz 2025 切片 -> 在线 Lorenz 2025 -> 在线 NASA VIIRS -> 默认估算
   */
  async function sampleBortleAt(lat, lng) {
    if (typeof document === 'undefined') {
      return { cls: 6, source: '默认估算' };
    }
    const z = 6;
    const { x, y, fracX, fracY } = latLngToTile(lat, lng, z);

    // 1. 中国区优先读取本地内置切片（国内零延迟、100% 可用）
    if (hasLocalLpTile(z, x, y) && typeof location !== 'undefined' && location.protocol !== 'file:') {
      const localUrl = CONFIG.endpoints.tiles.localLpTiles
        .replace('{z}', z)
        .replace('{x}', x)
        .replace('{y}', y);
      try {
        const [r, g, b, a] = await samplePixelFromTile(localUrl, fracX, fracY, false);
        return {
          cls: lorenzPixelToBortle(r, g, b, a),
          source: 'Lorenz 2025 本地光污染图谱',
        };
      } catch (_) {
        // 如命中纯海面空瓦片（404），返回 Bortle 1；其余异常回退在线
      }
    }

    // 2. 在线 Lorenz 2025
    const lorenzUrl = CONFIG.endpoints.tiles.lorenz2025
      .replace('{z}', z)
      .replace('{x}', x)
      .replace('{y}', y);
    try {
      const [r, g, b, a] = await samplePixelFromTile(lorenzUrl, fracX, fracY, true);
      return {
        cls: lorenzPixelToBortle(r, g, b, a),
        source: 'Lorenz 2025 在线图谱',
      };
    } catch (_) {
      // 3. 在线 NASA VIIRS 备用
      const viirsUrl = CONFIG.endpoints.tiles.nasaViirs
        .replace('{z}', z)
        .replace('{y}', y)
        .replace('{x}', x);
      try {
        const [r, g, b, a] = await samplePixelFromTile(viirsUrl, fracX, fracY, true);
        return {
          cls: viirsPixelToBortle(r, g, b, a),
          source: 'NASA VIIRS 夜光卫星',
        };
      } catch (__) {
        return { cls: 6, source: '离线默认估算' };
      }
    }
  }

  /* ---------- 国内底图工厂与本地优先光污染图层 ---------- */

  function createBasemapGroup(key) {
    const L = window.L;
    if (key === 'amap') {
      return L.tileLayer(CONFIG.endpoints.tiles.amapBasemap, {
        subdomains: ['1', '2', '3', '4'],
        maxZoom: 18,
        className: 'dark-osm-layer',
      });
    }
    if (key === 'arcgis') {
      return L.layerGroup([
        L.tileLayer(CONFIG.endpoints.tiles.arcgisDarkBase, { maxZoom: 16 }),
        L.tileLayer(CONFIG.endpoints.tiles.arcgisDarkRef, { maxZoom: 16, opacity: 0.85 }),
      ]);
    }
    return L.tileLayer(CONFIG.endpoints.tiles.osmBasemap, {
      maxZoom: 18,
      className: 'dark-osm-layer',
    });
  }

  /**
   * 混合 Lorenz 2025 光污染图层：中国及周边 z=3..6 走本地 assets/lp/ 秒开，海外走在线
   */
  function createHybridLorenzLayer(opacity) {
    const L = window.L;
    const HybridLayer = L.TileLayer.extend({
      getTileUrl(coords) {
        const z = this._getZoomForUrl();
        const x = coords.x;
        const y = coords.y;
        if (hasLocalLpTile(z, x, y)) {
          return CONFIG.endpoints.tiles.localLpTiles
            .replace('{z}', z)
            .replace('{x}', x)
            .replace('{y}', y);
        }
        return CONFIG.endpoints.tiles.lorenz2025
          .replace('{z}', z)
          .replace('{x}', x)
          .replace('{y}', y);
      },
    });
    return new HybridLayer('', {
      maxNativeZoom: 6,
      maxZoom: 13,
      opacity,
      errorTileUrl: TRANSPARENT_PNG,
    });
  }

  /* ---------- 界面二：光污染拍星地图控制器 ---------- */

  function createMapController(containerId, options) {
    let map = null;
    let marker = null;
    let basemapKey = 'arcgis'; // 默认 ArcGIS 深灰（国内可直连 + 标准 WGS-84 与光污染图谱 0 米偏移）
    let basemapLayer = null;
    let activeOverlayKey = 'lorenz';
    let overlays = {};
    let currentOpacity = 0.65;
    let lastWgs = { lat: 39.9042, lng: 116.4074 };
    const onPick = options && options.onPick;

    function toMapCoords(lat, lng) {
      return basemapKey === 'amap' ? wgs84ToGcj02(lat, lng) : { lat, lng };
    }

    function fromMapCoords(lat, lng) {
      return basemapKey === 'amap' ? gcj02ToWgs84(lat, lng) : { lat, lng };
    }

    function applyBasemap(key) {
      if (!map) return;
      if (basemapLayer) map.removeLayer(basemapLayer);
      basemapKey = key;
      basemapLayer = createBasemapGroup(key);
      basemapLayer.addTo(map);
      if (basemapLayer.bringToBack) basemapLayer.bringToBack();
      const pt = toMapCoords(lastWgs.lat, lastWgs.lng);
      if (marker) marker.setLatLng([pt.lat, pt.lng]);
      map.panTo([pt.lat, pt.lng], { animate: false });
    }

    function init(lat, lng) {
      lastWgs = { lat, lng };
      if (map) {
        setView(lat, lng);
        return true;
      }
      if (typeof window.L === 'undefined') {
        return false;
      }

      const initPt = toMapCoords(lat, lng);
      map = window.L.map(containerId, {
        center: [initPt.lat, initPt.lng],
        zoom: 6,
        minZoom: 3,
        maxZoom: 13,
        zoomControl: true,
        attributionControl: false,
      });

      basemapLayer = createBasemapGroup(basemapKey);
      basemapLayer.addTo(map);

      overlays.lorenz = createHybridLorenzLayer(currentOpacity);
      overlays.viirs = window.L.tileLayer(CONFIG.endpoints.tiles.nasaViirs, {
        maxNativeZoom: 8,
        maxZoom: 13,
        opacity: currentOpacity,
        crossOrigin: true,
        errorTileUrl: TRANSPARENT_PNG,
      });

      overlays[activeOverlayKey].addTo(map);

      marker = window.L.circleMarker([initPt.lat, initPt.lng], {
        radius: 7,
        color: '#ffffff',
        weight: 2.5,
        fillColor: '#4f9cf9',
        fillOpacity: 1,
      }).addTo(map);

      map.on('click', (e) => {
        const wgs = fromMapCoords(e.latlng.lat, e.latlng.lng);
        const pickedLat = Number(wgs.lat.toFixed(4));
        const pickedLng = Number(wgs.lng.toFixed(4));
        lastWgs = { lat: pickedLat, lng: pickedLng };
        marker.setLatLng([e.latlng.lat, e.latlng.lng]);
        if (typeof onPick === 'function') {
          onPick(pickedLat, pickedLng);
        }
      });

      return true;
    }

    function setView(lat, lng, zoom) {
      lastWgs = { lat, lng };
      if (!map) return;
      const pt = toMapCoords(lat, lng);
      if (marker) marker.setLatLng([pt.lat, pt.lng]);
      map.setView([pt.lat, pt.lng], zoom || Math.max(map.getZoom(), 6), { animate: true });
    }

    function setBasemap(key) {
      if (key === basemapKey) return;
      applyBasemap(key);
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
      setBasemap,
      setOverlay,
      setOpacity,
      invalidateSize,
    };
  }

  /* ---------- 界面一：朝晚霞光路交互地图控制器 ---------- */

  function createAfterglowMapController(containerId, options) {
    const SUN =
      typeof module !== 'undefined' && module.exports
        ? require('./suncalc.js')
        : root.AfterglowSun;

    let map = null;
    let marker = null;
    let basemapKey = 'amap'; // 默认高德暗色（国内毫秒级加载 + 中文地名 + 自动 GCJ-02 纠偏）
    let basemapLayer = null;
    let overlayGroup = null;
    let radarLayer = null;
    let radarEnabled = false;
    let lastWgs = { lat: 39.9042, lng: 116.4074 };
    let lastEventData = null;
    const onPick = options && options.onPick;

    function toMapCoords(lat, lng) {
      return basemapKey === 'amap' ? wgs84ToGcj02(lat, lng) : { lat, lng };
    }

    function fromMapCoords(lat, lng) {
      return basemapKey === 'amap' ? gcj02ToWgs84(lat, lng) : { lat, lng };
    }

    function applyBasemap(key) {
      if (!map) return;
      if (basemapLayer) map.removeLayer(basemapLayer);
      basemapKey = key;
      basemapLayer = createBasemapGroup(key);
      basemapLayer.addTo(map);
      if (basemapLayer.bringToBack) basemapLayer.bringToBack();
      const pt = toMapCoords(lastWgs.lat, lastWgs.lng);
      map.panTo([pt.lat, pt.lng], { animate: false });
      if (lastEventData) {
        updateRayOverlay(lastWgs.lat, lastWgs.lng, lastEventData);
      }
    }

    function init(lat, lng) {
      lastWgs = { lat, lng };
      if (map) {
        setView(lat, lng);
        return true;
      }
      if (typeof window.L === 'undefined') {
        return false;
      }

      const initPt = toMapCoords(lat, lng);
      map = window.L.map(containerId, {
        center: [initPt.lat, initPt.lng],
        zoom: 6,
        minZoom: 3,
        maxZoom: 13,
        zoomControl: true,
        attributionControl: false,
      });

      basemapLayer = createBasemapGroup(basemapKey);
      basemapLayer.addTo(map);

      overlayGroup = window.L.layerGroup().addTo(map);

      marker = window.L.circleMarker([initPt.lat, initPt.lng], {
        radius: 7,
        color: '#ffffff',
        weight: 2.5,
        fillColor: '#e88b3a',
        fillOpacity: 1,
      }).addTo(map);

      map.on('click', (e) => {
        const wgs = fromMapCoords(e.latlng.lat, e.latlng.lng);
        const pickedLat = Number(wgs.lat.toFixed(4));
        const pickedLng = Number(wgs.lng.toFixed(4));
        lastWgs = { lat: pickedLat, lng: pickedLng };
        marker.setLatLng([e.latlng.lat, e.latlng.lng]);
        if (typeof onPick === 'function') {
          onPick(pickedLat, pickedLng);
        }
      });

      return true;
    }

    function setView(lat, lng) {
      lastWgs = { lat, lng };
      if (!map) return;
      const pt = toMapCoords(lat, lng);
      if (marker) marker.setLatLng([pt.lat, pt.lng]);
      map.setView([pt.lat, pt.lng], map.getZoom(), { animate: true });
    }

    function setBasemap(key) {
      if (key === basemapKey) return;
      applyBasemap(key);
    }

    function updateRayOverlay(lat, lng, eventData) {
      lastWgs = { lat, lng };
      lastEventData = eventData;
      if (!map || !overlayGroup || !eventData) return;
      overlayGroup.clearLayers();

      const accent = (eventData.level && eventData.level.color) || '#e88b3a';
      const origin = toMapCoords(lat, lng);
      if (marker) {
        marker.setLatLng([origin.lat, origin.lng]);
        marker.setStyle({ fillColor: accent });
      }

      const bearing = eventData.azimuth ? eventData.azimuth.bearingDeg : 270;

      if (SUN && typeof SUN.destinationPoint === 'function') {
        const leftPt = SUN.destinationPoint(lat, lng, (bearing - 12 + 360) % 360, 255);
        const midPt = SUN.destinationPoint(lat, lng, bearing, 260);
        const rightPt = SUN.destinationPoint(lat, lng, (bearing + 12) % 360, 255);
        const pL = toMapCoords(leftPt.latitude, leftPt.longitude);
        const pM = toMapCoords(midPt.latitude, midPt.longitude);
        const pR = toMapCoords(rightPt.latitude, rightPt.longitude);
        window.L.polygon(
          [
            [origin.lat, origin.lng],
            [pL.lat, pL.lng],
            [pM.lat, pM.lng],
            [pR.lat, pR.lng],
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

      const pts = Array.isArray(eventData.rayPath)
        ? [...eventData.rayPath].sort((a, b) => a.distanceKm - b.distanceKm)
        : [];
      if (pts.length >= 2) {
        const mappedPts = pts.map((p) => {
          const mp = toMapCoords(p.latitude, p.longitude);
          return { ...p, mapLat: mp.lat, mapLng: mp.lng };
        });
        window.L.polyline(
          mappedPts.map((p) => [p.mapLat, p.mapLng]),
          {
            color: accent,
            weight: 2.2,
            dashArray: '5 5',
            opacity: 0.85,
            interactive: false,
          }
        ).addTo(overlayGroup);

        mappedPts.forEach((p) => {
          if (p.distanceKm === 0) return;
          const c = p.blockage >= 65 ? '#df5b5b' : p.blockage >= 35 ? '#e5a94c' : '#5bc979';
          window.L.circleMarker([p.mapLat, p.mapLng], {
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
        const proxy =
          root.AfterglowAPI && typeof root.AfterglowAPI.getActiveProxyBase === 'function'
            ? root.AfterglowAPI.getActiveProxyBase()
            : '';
        const rvUrl = proxy
          ? `${proxy}/rv-api/public/weather-maps.json`
          : 'https://api.rainviewer.com/public/weather-maps.json';
        const res = await fetch(rvUrl);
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
          errorTileUrl: TRANSPARENT_PNG,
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
      setBasemap,
      updateRayOverlay,
      toggleRadar,
      invalidateSize,
    };
  }

  const AfterglowLightMap = {
    wgs84ToGcj02,
    gcj02ToWgs84,
    latLngToTile,
    hasLocalLpTile,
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
