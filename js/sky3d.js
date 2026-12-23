/**
 * 霞光（Afterglow）零依赖 3D 星空/星云星座渲染与天文坐标引擎
 * - 纯原生 Canvas 2D 3D 球面透视投影，兼容离线/双击 file:// 打开与 Node.js 单测
 * - 实时计算指定经纬度与分钟级时刻的当地恒星时（LST）及天体地平坐标（方位角/高度角）
 * - 全天球连续大气光影渐变（过地平线零突变）、真实月相、光学星芒、多层次银河与差异化星云形态
 */
(function (root) {
  'use strict';

  const CATALOG =
    typeof module !== 'undefined' && module.exports
      ? require('./sky-catalog.js')
      : root.AfterglowSkyCatalog;
  const SUN =
    typeof module !== 'undefined' && module.exports
      ? require('./suncalc.js')
      : root.AfterglowSun;

  const PI = Math.PI;
  const RAD = PI / 180;
  const DEG = 180 / PI;
  const DAY_MS = 86400000;
  const J1970 = 2440588;
  const J2000 = 2451545;

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function lerpRGB(c1, c2, t) {
    const k = clamp(t, 0, 1);
    return [
      Math.round(lerp(c1[0], c2[0], k)),
      Math.round(lerp(c1[1], c2[1], k)),
      Math.round(lerp(c1[2], c2[2], k)),
    ];
  }

  function rgbStr(c, a) {
    return a === undefined
      ? `rgb(${c[0]}, ${c[1]}, ${c[2]})`
      : `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${a})`;
  }

  function normDeg(d) {
    return ((d % 360) + 360) % 360;
  }

  function shortestAngleDelta(fromDeg, toDeg) {
    let diff = ((toDeg - fromDeg + 540) % 360) - 180;
    if (diff < -180) diff += 360;
    return diff;
  }

  /**
   * 计算给定 UTC Date 与东经（lngDeg）的当地恒星时（度，0~360）
   */
  function getLocalSiderealTimeDeg(date, lngDeg) {
    const jd = date.valueOf() / DAY_MS - 0.5 + J1970;
    const d = jd - J2000;
    const gmst = 280.46061837 + 360.98564736629 * d;
    return normDeg(gmst + lngDeg);
  }

  /**
   * 赤道坐标 (raHours, decDeg) -> 地平坐标 (azDeg: 0°=北/90°=东/180°=南/270°=西, altDeg)
   */
  function equatorialToHorizontal(raHours, decDeg, latDeg, lstDeg) {
    const raDeg = raHours * 15;
    const haRad = (lstDeg - raDeg) * RAD;
    const decRad = decDeg * RAD;
    const latRad = latDeg * RAD;

    const sinAlt =
      Math.sin(decRad) * Math.sin(latRad) +
      Math.cos(decRad) * Math.cos(latRad) * Math.cos(haRad);
    const altRad = Math.asin(clamp(sinAlt, -1, 1));

    const y = -Math.sin(haRad) * Math.cos(decRad);
    const x =
      Math.sin(decRad) * Math.cos(latRad) -
      Math.cos(decRad) * Math.sin(latRad) * Math.cos(haRad);
    const azDeg = normDeg(Math.atan2(y, x) * DEG);

    return {
      azDeg,
      altDeg: altRad * DEG,
    };
  }

  /**
   * 地平坐标 -> 3D 单位向量（x=东, y=天顶, z=北）
   */
  function horizontalToVec(azDeg, altDeg) {
    const az = azDeg * RAD;
    const alt = altDeg * RAD;
    const cosAlt = Math.cos(alt);
    return {
      x: cosAlt * Math.sin(az),
      y: Math.sin(alt),
      z: cosAlt * Math.cos(az),
    };
  }

  function formatRA(raHours) {
    const totalMin = Math.round((((raHours % 24) + 24) % 24) * 60);
    const h = Math.floor(totalMin / 60) % 24;
    const m = totalMin % 60;
    return `${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m`;
  }

  function formatDec(decDeg) {
    const sign = decDeg >= 0 ? '+' : '−';
    const absMin = Math.round(Math.abs(decDeg) * 60);
    const d = Math.floor(absMin / 60);
    const m = absMin % 60;
    return `${sign}${String(d).padStart(2, '0')}° ${String(m).padStart(2, '0')}′`;
  }

  function formatLST(lstDeg) {
    return formatRA(lstDeg / 15);
  }

  function bvToColor(bv) {
    if (bv < -0.1) return '#9ec5ff';
    if (bv < 0.15) return '#d6e6ff';
    if (bv < 0.45) return '#f6f8ff';
    if (bv < 0.85) return '#fff0cf';
    if (bv < 1.3) return '#ffce96';
    return '#ffa66b';
  }

  const SENSOR_PRESETS = [
    { key: 'ff', label: '全画幅 (36×24mm)', shortLabel: '全画幅', w: 36.0, h: 24.0, crop: 1.0 },
    { key: 'apsc', label: 'APS-C (23.5×15.6mm)', shortLabel: 'APS-C', w: 23.5, h: 15.6, crop: 1.53 },
    { key: 'apsc_canon', label: 'APS-C 佳能 (22.3×14.9mm)', shortLabel: 'APS-C(佳能)', w: 22.3, h: 14.9, crop: 1.61 },
    { key: 'm43', label: 'M4/3 (17.3×13.0mm)', shortLabel: 'M4/3', w: 17.3, h: 13.0, crop: 2.0 },
    { key: 'inch1', label: '1英寸 (13.2×8.8mm)', shortLabel: '1英寸', w: 13.2, h: 8.8, crop: 2.73 },
    { key: 'mf', label: '中画幅 (43.8×32.9mm)', shortLabel: '中画幅', w: 43.8, h: 32.9, crop: 0.79 },
  ];

  function getSensorPreset(key) {
    for (let i = 0; i < SENSOR_PRESETS.length; i++) {
      if (SENSOR_PRESETS[i].key === key) return SENSOR_PRESETS[i];
    }
    return SENSOR_PRESETS[0];
  }

  /**
   * 计算相机水平/垂直视场角（度）、等效 35mm 焦距及防星轨参考快门
   */
  function computeCameraFOV(sensorKey, focalLengthMm, orientation) {
    const sensor = getSensorPreset(sensorKey);
    const fl = clamp(Number(focalLengthMm) || 50, 8, 2500);
    const isPortrait = orientation === 'portrait';
    const sw = isPortrait ? sensor.h : sensor.w;
    const sh = isPortrait ? sensor.w : sensor.h;
    const hfovDeg = 2 * Math.atan(sw / (2 * fl)) * DEG;
    const vfovDeg = 2 * Math.atan(sh / (2 * fl)) * DEG;
    const eqFocalMm = fl * sensor.crop;
    // 简化 300/等效焦距 作为现代高像素无拖尾安全快门参考
    const safeShutterSec = Math.max(0.2, Math.round((300 / eqFocalMm) * 10) / 10);
    return {
      sensor,
      focalLength: fl,
      orientation: isPortrait ? 'portrait' : 'landscape',
      hfovDeg,
      vfovDeg,
      eqFocalMm: Math.round(eqFocalMm),
      safeShutterSec,
    };
  }

  const STANDARD_FOCALS = [14, 20, 24, 35, 50, 85, 135, 200, 250, 300, 400, 500, 600, 800, 1000, 1200, 1500];

  function snapStandardFocal(mm) {
    let best = STANDARD_FOCALS[0];
    let bestDiff = Infinity;
    for (let i = 0; i < STANDARD_FOCALS.length; i++) {
      const diff = Math.abs(STANDARD_FOCALS[i] - mm);
      if (diff < bestDiff) {
        bestDiff = diff;
        best = STANDARD_FOCALS[i];
      }
    }
    return best;
  }

  /**
   * 根据目标真实摄影角跨度 (framingDeg) 与传感器画幅自动计算最适焦段
   * 目标占据画面短边约 52%（留出呼吸感与背景星野）
   */
  function computeOptimalFocal(framingDeg, sensorKey) {
    const sensor = getSensorPreset(sensorKey);
    const shortMm = Math.min(sensor.w, sensor.h);
    const spanDeg = clamp(Number(framingDeg) || 2.5, 0.3, 75);
    const desiredShortFov = clamp(spanDeg / 0.52, 0.55, 105);
    const exactMm = clamp(shortMm / (2 * Math.tan((desiredShortFov * 0.5) * RAD)), 12, 2000);
    const recommendedMm = snapStandardFocal(exactMm);
    const minMm = snapStandardFocal(clamp(exactMm * 0.72, 12, 1800));
    const maxMm = snapStandardFocal(clamp(exactMm * 1.32, 14, 2000));
    const rangeText = minMm === maxMm ? `${recommendedMm}mm` : `${minMm}–${maxMm}mm`;
    return {
      exactMm: Math.round(exactMm),
      recommendedMm,
      minMm,
      maxMm,
      rangeText,
      targetSpanDeg: spanDeg,
    };
  }

  /**
   * 计算北极星相对天北极的极轴镜钟面时刻（12 小时制，直视极轴镜方位）
   */
  function getPolarisClockText(lstDeg) {
    const polaris = CATALOG && CATALOG.starMap ? CATALOG.starMap.polaris : { ra: 2.5303 };
    const haDeg = normDeg(lstDeg - polaris.ra * 15);
    const clockHours = ((12 - haDeg / 30) % 12 + 12) % 12;
    let hh = Math.floor(clockHours);
    let mm = Math.round((clockHours - hh) * 60);
    if (mm === 60) {
      mm = 0;
      hh = (hh + 1) % 12;
    }
    const displayH = hh === 0 ? 12 : hh;
    return `${String(displayH).padStart(2, '0')}:${String(mm).padStart(2, '0')} 方向`;
  }

  /**
   * 根据太阳高度角连续计算大气配色（无任何阶跃跳变）
   */
  function computeAtmospherePalette(sunAltDeg, atmosphereOn) {
    if (!atmosphereOn) {
      return {
        zenith: [3, 6, 15],
        midSky: [6, 12, 26],
        horizon: [11, 20, 40],
        subHorizon: [6, 10, 20],
        nadir: [3, 5, 11],
        starAlpha: 1,
        twilightGlow: 0,
        phaseText: '无大气深空',
      };
    }

    let phaseText = '天文黑夜';
    if (sunAltDeg > 0) phaseText = '白昼模拟';
    else if (sunAltDeg > -6) phaseText = '民用暮光';
    else if (sunAltDeg > -12) phaseText = '航海暮光';
    else if (sunAltDeg > -18) phaseText = '天文暮光';

    // 0 = 天文黑夜 (<= -18°), 0.5 = 暮光 (-4°), 1 = 白昼 (>= +10°)
    const nightToTwilight = clamp((sunAltDeg + 18) / 14, 0, 1);
    const twilightToDay = clamp((sunAltDeg + 4) / 14, 0, 1);

    const zenithNight = [4, 7, 17];
    const zenithTwil = [14, 26, 54];
    const zenithDay = [21, 52, 98];

    const midNight = [7, 13, 28];
    const midTwil = [24, 39, 72];
    const midDay = [35, 76, 126];

    const horNight = [14, 25, 48];
    const horTwil = [62, 52, 74];
    const horDay = [68, 106, 146];

    const subNight = [7, 11, 22];
    const subDay = [16, 26, 42];

    const nadirNight = [3, 5, 11];
    const nadirDay = [8, 13, 22];

    const zenith = lerpRGB(lerpRGB(zenithNight, zenithTwil, nightToTwilight), zenithDay, twilightToDay);
    const midSky = lerpRGB(lerpRGB(midNight, midTwil, nightToTwilight), midDay, twilightToDay);
    const horizon = lerpRGB(lerpRGB(horNight, horTwil, nightToTwilight), horDay, twilightToDay);
    const subHorizon = lerpRGB(subNight, subDay, clamp((sunAltDeg + 18) / 28, 0, 1));
    const nadir = lerpRGB(nadirNight, nadirDay, clamp((sunAltDeg + 18) / 28, 0, 1));

    const starAlpha = lerp(1.0, 0.56, clamp((sunAltDeg + 14) / 22, 0, 1));
    // 太阳在 -14° ~ +6° 之间产生柔和霞光暮光散射
    const twilightGlow = Math.exp(-Math.pow((sunAltDeg + 3) / 7.5, 2));

    return {
      zenith,
      midSky,
      horizon,
      subHorizon,
      nadir,
      starAlpha,
      twilightGlow,
      phaseText,
    };
  }

  /**
   * 给定任意仰角 altDeg (-90 ~ +90)，精确贴合 0° 地平线平滑采样天空/地下穹顶颜色
   */
  function sampleDomeColor(altDeg, pal) {
    if (altDeg >= 30) {
      return lerpRGB(pal.midSky, pal.zenith, (altDeg - 30) / 60);
    }
    if (altDeg >= 0) {
      const t = Math.pow(altDeg / 30, 0.72);
      return lerpRGB(pal.horizon, pal.midSky, t);
    }
    if (altDeg >= -4.5) {
      // 紧贴 0° 地平线下方 4.5° 内平滑收敛，既无硬切又绝不偏离地平线
      const t = -altDeg / 4.5;
      const smooth = t * t * (3 - 2 * t);
      return lerpRGB(pal.horizon, pal.subHorizon, smooth);
    }
    const t = clamp((-altDeg - 4.5) / 85.5, 0, 1);
    return lerpRGB(pal.subHorizon, pal.nadir, t);
  }

  /**
   * 创建 3D 星空画布控制器
   */
  function createSkyController(canvasId, options) {
    const opts = options || {};
    let canvas = null;
    let ctx = null;
    let width = 800;
    let height = 540;
    let dpr = 1;
    let initialized = false;
    let rafId = null;

    // 观测状态
    let lat = 39.9042;
    let lng = 116.4074;
    let dateTime = new Date();

    // 3D 相机视角（默认朝南仰角 30°）
    let camAz = 180;
    let camAlt = 30;
    let fov = 66;
    let targetAz = 180;
    let targetAlt = 30;
    let targetFov = 66;
    let animatingCamera = false;

    // 拖拽惯性
    let dragging = false;
    let pointerMoved = false;
    let lastX = 0;
    let lastY = 0;
    let velAz = 0;
    let velAlt = 0;

    // 图层显示开关
    const layers = {
      constellations: true,
      nebulae: true,
      milkyWay: true,
      grid: true,
      labels: true,
      atmosphere: true,
      polarAxis: true,
    };

    // 离屏 3D 天空穹顶缓冲（逐像素按真实 3D 射线计算仰角，彻底消除弯曲地平线光影偏移）
    const DOME_W = 96;
    const DOME_H = 64;
    let domeCanvas = null;
    let domeCtx = null;
    let domeImg = null;

    let selectedId = null;
    let hitItems = [];
    let dirty = true;

    // 拍摄构图红框配置
    const framing = {
      enabled: false,
      targetId: 'm42', // 'camera' 或星云/亮星/日月 id
      sensorKey: 'ff',
      focalLength: 85,
      orientation: 'landscape',
    };

    function buildCameraBasis() {
      const az = camAz * RAD;
      const alt = camAlt * RAD;
      const cosAlt = Math.cos(alt);

      const fx = cosAlt * Math.sin(az);
      const fy = Math.sin(alt);
      const fz = cosAlt * Math.cos(az);

      const rx = Math.cos(az);
      const ry = 0;
      const rz = -Math.sin(az);

      // up = forward x right（指向天顶上方）
      const ux = fy * rz - fz * ry;
      const uy = fz * rx - fx * rz;
      const uz = fx * ry - fy * rx;

      const focal = (Math.min(width, height) * 0.5) / Math.tan(fov * 0.5 * RAD);

      return { fx, fy, fz, rx, ry, rz, ux, uy, uz, focal };
    }

    function projectVec(v, cam) {
      const zCam = v.x * cam.fx + v.y * cam.fy + v.z * cam.fz;
      if (zCam <= 0.04) return null;
      const xCam = v.x * cam.rx + v.y * cam.ry + v.z * cam.rz;
      const yCam = v.x * cam.ux + v.y * cam.uy + v.z * cam.uz;
      const scale = cam.focal / zCam;
      return {
        x: width * 0.5 + xCam * scale,
        y: height * 0.5 - yCam * scale,
        zCam,
        scale,
      };
    }

    function projectHoriz(azDeg, altDeg, cam) {
      return projectVec(horizontalToVec(azDeg, altDeg), cam);
    }

    function ensureDomeBuffer() {
      if (domeCanvas) return true;
      if (typeof document === 'undefined') return false;
      domeCanvas = document.createElement('canvas');
      domeCanvas.width = DOME_W;
      domeCanvas.height = DOME_H;
      domeCtx = domeCanvas.getContext('2d');
      if (!domeCtx) return false;
      domeImg = domeCtx.createImageData(DOME_W, DOME_H);
      return true;
    }

    /**
     * 物理精确的 3D 天空穹顶：对离屏网格每个像素做真实 3D 射线投影，
     * 严格沿着弯曲的 3D 地平线过渡光影，拖动任意角度零偏移
     */
    function drawBackground(cam, sunPos) {
      const pal = computeAtmospherePalette(sunPos.altitudeDeg, layers.atmosphere);
      if (!ensureDomeBuffer()) return pal;

      const data = domeImg.data;
      const sunVec = horizontalToVec(sunPos.bearingDeg, clamp(sunPos.altitudeDeg, -14, 18));
      const doTwilight = layers.atmosphere && pal.twilightGlow > 0.03;
      const twStrength = pal.twilightGlow;
      const invFocal = 1 / cam.focal;

      let ptr = 0;
      for (let py = 0; py < DOME_H; py++) {
        const yCam = (0.5 - (py + 0.5) / DOME_H) * height * invFocal;
        const baseX = cam.fx + yCam * cam.ux;
        const baseY = cam.fy + yCam * cam.uy;
        const baseZ = cam.fz + yCam * cam.uz;

        for (let px = 0; px < DOME_W; px++) {
          const xCam = ((px + 0.5) / DOME_W - 0.5) * width * invFocal;
          const rx = baseX + xCam * cam.rx;
          const ry = baseY + xCam * cam.ry;
          const rz = baseZ + xCam * cam.rz;
          const invLen = 1 / (Math.hypot(rx, ry, rz) || 1);
          const ny = ry * invLen;
          const altDeg = Math.asin(clamp(ny, -1, 1)) * DEG;

          const col = sampleDomeColor(altDeg, pal);
          let r = col[0];
          let g = col[1];
          let b = col[2];

          if (doTwilight && altDeg > -8) {
            const dotSun = (rx * sunVec.x + ry * sunVec.y + rz * sunVec.z) * invLen;
            if (dotSun > 0.1) {
              const angFactor = Math.pow(dotSun, 3.2);
              const altFade = altDeg < 0 ? clamp(1 + altDeg / 8, 0, 1) : Math.exp(-altDeg / 26);
              const w = angFactor * altFade * twStrength * 0.65;
              r = Math.min(255, Math.round(r + 220 * w));
              g = Math.min(255, Math.round(g + 112 * w));
              b = Math.min(255, Math.round(b + 64 * w));
            }
          }

          data[ptr++] = r;
          data[ptr++] = g;
          data[ptr++] = b;
          data[ptr++] = 255;
        }
      }

      domeCtx.putImageData(domeImg, 0, 0);
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(domeCanvas, 0, 0, width, height);
      ctx.restore();

      return pal;
    }

    function drawMilkyWay(cam, lstDeg, starAlpha) {
      if (!layers.milkyWay) return;

      // 第一层：柔和发光银河云气与暖金银心
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const baseAlpha = Math.max(0.55, starAlpha);
      for (let i = 0; i < CATALOG.milkyWayNodes.length; i++) {
        const node = CATALOG.milkyWayNodes[i];
        if (node.isDark) continue;
        const hz = equatorialToHorizontal(node.ra, node.dec, lat, lstDeg);
        const p = projectHoriz(hz.azDeg, hz.altDeg, cam);
        if (!p || p.x < -260 || p.x > width + 260 || p.y < -260 || p.y > height + 260) continue;

        const rPx = clamp(node.widthDeg * RAD * p.scale, 22, 240);
        const belowScale = hz.altDeg < 0 ? 0.62 : 1;
        const alpha = node.intensity * 0.125 * baseAlpha * belowScale;
        const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, rPx);
        if (node.warm) {
          grad.addColorStop(0, `rgba(255, 212, 166, ${(alpha * 1.15).toFixed(3)})`);
          grad.addColorStop(0.42, `rgba(154, 174, 240, ${(alpha * 0.68).toFixed(3)})`);
          grad.addColorStop(1, 'rgba(54, 82, 158, 0)');
        } else {
          grad.addColorStop(0, `rgba(148, 184, 248, ${alpha.toFixed(3)})`);
          grad.addColorStop(0.52, `rgba(88, 126, 206, ${(alpha * 0.42).toFixed(3)})`);
          grad.addColorStop(1, 'rgba(42, 68, 136, 0)');
        }
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(p.x, p.y, rPx, 0, PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // 第二层：银心与天鹅座暗尘埃裂隙（Great Rift），增强立体层次感
      ctx.save();
      for (let i = 0; i < CATALOG.milkyWayNodes.length; i++) {
        const node = CATALOG.milkyWayNodes[i];
        if (!node.isDark) continue;
        const hz = equatorialToHorizontal(node.ra, node.dec, lat, lstDeg);
        const p = projectHoriz(hz.azDeg, hz.altDeg, cam);
        if (!p || p.x < -160 || p.x > width + 160 || p.y < -160 || p.y > height + 160) continue;

        const rPx = clamp(node.widthDeg * RAD * p.scale, 14, 110);
        const alpha = node.intensity * 0.24 * (hz.altDeg < 0 ? 0.6 : 1);
        const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, rPx);
        grad.addColorStop(0, `rgba(4, 7, 16, ${alpha.toFixed(3)})`);
        grad.addColorStop(1, 'rgba(4, 7, 16, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(p.x, p.y, rPx, 0, PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    function drawGridAndHorizon(cam, lstDeg) {
      ctx.save();

      if (layers.grid) {
        ctx.lineWidth = 0.85;

        // 全天球高度角纬圈
        [-75, -60, -45, -30, -15, 15, 30, 45, 60, 75].forEach((alt) => {
          const isBelow = alt < 0;
          ctx.strokeStyle = isBelow
            ? 'rgba(130, 162, 212, 0.08)'
            : 'rgba(156, 188, 238, 0.11)';
          ctx.setLineDash(isBelow ? [3, 5] : []);
          ctx.beginPath();
          let started = false;
          for (let az = 0; az <= 360; az += 5) {
            const p = projectHoriz(az, alt, cam);
            if (p && p.x > -200 && p.x < width + 200 && p.y > -200 && p.y < height + 200) {
              if (!started) {
                ctx.moveTo(p.x, p.y);
                started = true;
              } else {
                ctx.lineTo(p.x, p.y);
              }
            } else {
              started = false;
            }
          }
          ctx.stroke();

          const lp = projectHoriz(camAz, alt, cam);
          if (lp && lp.x > 34 && lp.x < width - 34 && lp.y > 28 && lp.y < height - 28) {
            ctx.fillStyle = isBelow
              ? 'rgba(148, 176, 216, 0.36)'
              : 'rgba(176, 204, 246, 0.44)';
            ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
            ctx.fillText(`${alt > 0 ? '+' : ''}${alt}°`, lp.x + 6, lp.y - 4);
          }
        });
        ctx.setLineDash([]);

        // 全天球方位经线
        for (let az = 0; az < 360; az += 30) {
          ctx.strokeStyle = 'rgba(156, 188, 238, 0.10)';
          ctx.setLineDash([]);
          ctx.beginPath();
          let started = false;
          for (let alt = 0; alt <= 90; alt += 5) {
            const p = projectHoriz(az, alt, cam);
            if (p && p.x > -200 && p.x < width + 200 && p.y > -200 && p.y < height + 200) {
              if (!started) {
                ctx.moveTo(p.x, p.y);
                started = true;
              } else {
                ctx.lineTo(p.x, p.y);
              }
            } else {
              started = false;
            }
          }
          ctx.stroke();

          ctx.strokeStyle = 'rgba(130, 162, 212, 0.075)';
          ctx.setLineDash([3, 5]);
          ctx.beginPath();
          started = false;
          for (let alt = -90; alt <= 0; alt += 5) {
            const p = projectHoriz(az, alt, cam);
            if (p && p.x > -200 && p.x < width + 200 && p.y > -200 && p.y < height + 200) {
              if (!started) {
                ctx.moveTo(p.x, p.y);
                started = true;
              } else {
                ctx.lineTo(p.x, p.y);
              }
            } else {
              started = false;
            }
          }
          ctx.stroke();
        }
        ctx.setLineDash([]);

        // 黄道面细虚线（淡金色，展现日月行星运行轨道）
        if (CATALOG.eclipticNodes && CATALOG.eclipticNodes.length > 2) {
          ctx.strokeStyle = 'rgba(246, 192, 118, 0.18)';
          ctx.lineWidth = 1;
          ctx.setLineDash([5, 6]);
          ctx.beginPath();
          let started = false;
          for (let i = 0; i <= CATALOG.eclipticNodes.length; i++) {
            const n = CATALOG.eclipticNodes[i % CATALOG.eclipticNodes.length];
            const hz = equatorialToHorizontal(n.ra, n.dec, lat, lstDeg);
            const p = projectHoriz(hz.azDeg, hz.altDeg, cam);
            if (p && p.x > -200 && p.x < width + 200 && p.y > -200 && p.y < height + 200) {
              if (!started) {
                ctx.moveTo(p.x, p.y);
                started = true;
              } else {
                ctx.lineTo(p.x, p.y);
              }
            } else {
              started = false;
            }
          }
          ctx.stroke();
          ctx.setLineDash([]);
        }

        // 天顶 (+90°) 与天底 (-90°)
        [
          [90, '天顶 +90°'],
          [-90, '天底 -90°'],
        ].forEach(([poleAlt, poleLabel]) => {
          const zp = projectHoriz(0, poleAlt, cam);
          if (zp && zp.x > 0 && zp.x < width && zp.y > 0 && zp.y < height) {
            ctx.strokeStyle = poleAlt > 0 ? 'rgba(156, 204, 255, 0.45)' : 'rgba(148, 178, 218, 0.36)';
            ctx.beginPath();
            ctx.moveTo(zp.x - 5, zp.y);
            ctx.lineTo(zp.x + 5, zp.y);
            ctx.moveTo(zp.x, zp.y - 5);
            ctx.lineTo(zp.x, zp.y + 5);
            ctx.stroke();
            ctx.fillStyle = poleAlt > 0 ? 'rgba(186, 216, 255, 0.68)' : 'rgba(156, 184, 224, 0.54)';
            ctx.font = '10.5px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
            ctx.fillText(poleLabel, zp.x + 8, zp.y + 4);
          }
        });
      }

      // 地平线柔和光带 + 精密刻度标尺
      ctx.strokeStyle = 'rgba(160, 206, 255, 0.46)';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      let started = false;
      for (let az = 0; az <= 360; az += 3) {
        const p = projectHoriz(az, 0, cam);
        if (p && p.x > -200 && p.x < width + 200 && p.y > -200 && p.y < height + 200) {
          if (!started) {
            ctx.moveTo(p.x, p.y);
            started = true;
          } else {
            ctx.lineTo(p.x, p.y);
          }
        } else {
          started = false;
        }
      }
      ctx.stroke();

      // 地平线精密方位刻度（每 15° 一小刻度）
      ctx.strokeStyle = 'rgba(184, 216, 255, 0.35)';
      ctx.lineWidth = 1;
      for (let az = 0; az < 360; az += 15) {
        const p0 = projectHoriz(az, 0, cam);
        const p1 = projectHoriz(az, az % 45 === 0 ? 1.4 : 0.75, cam);
        if (p0 && p1 && p0.x > -20 && p0.x < width + 20 && p0.y > -20 && p0.y < height + 20) {
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.stroke();
        }
      }

      // 八方位罗盘标注
      const compass = [
        [0, '北 N', true],
        [45, '东北 NE', false],
        [90, '东 E', true],
        [135, '东南 SE', false],
        [180, '南 S', true],
        [225, '西南 SW', false],
        [270, '西 W', true],
        [315, '西北 NW', false],
      ];
      ctx.textAlign = 'center';
      compass.forEach(([az, label, major]) => {
        const p = projectHoriz(az, 0, cam);
        if (!p || p.x < -40 || p.x > width + 40 || p.y < -20 || p.y > height + 20) return;
        ctx.fillStyle = major ? 'rgba(246, 178, 114, 0.94)' : 'rgba(180, 204, 238, 0.68)';
        ctx.font = major
          ? '600 11.5px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif'
          : '10px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
        ctx.fillText(label, p.x, p.y + 16);
      });
      ctx.textAlign = 'start';
      ctx.restore();
    }

    /**
     * 差异化绘制深空天体形态（旋涡星系 / 发射星云 / 行星状星云 / 昴星团 / 银心）
     */
    function paintNebulaMorphology(neb, x, y, r, alpha) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = alpha;

      if (neb.type === 'galaxy') {
        // 旋涡星系：倾斜椭圆星盘 + 明亮暖白星系核
        ctx.translate(x, y);
        ctx.rotate(neb.id === 'm31' ? -0.52 : 0.38);
        ctx.scale(neb.id === 'm31' ? 1.85 : 1.25, neb.id === 'm31' ? 0.52 : 0.85);
        const outer = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 1.15);
        outer.addColorStop(0, 'rgba(255, 246, 224, 0.95)');
        outer.addColorStop(0.22, neb.color);
        outer.addColorStop(0.58, neb.secondaryColor);
        outer.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = outer;
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.15, 0, PI * 2);
        ctx.fill();
      } else if (neb.id === 'm57') {
        // 环状星云：青绿外环 + 橙红边缘 + 中心白矮星
        const ring = ctx.createRadialGradient(x, y, r * 0.25, x, y, r * 0.85);
        ring.addColorStop(0, 'rgba(84, 200, 210, 0.25)');
        ring.addColorStop(0.55, neb.color);
        ring.addColorStop(0.82, neb.secondaryColor);
        ring.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = ring;
        ctx.beginPath();
        ctx.arc(x, y, r * 0.85, 0, PI * 2);
        ctx.fill();
        ctx.fillStyle = '#e8f6ff';
        ctx.beginPath();
        ctx.arc(x, y, 1.4, 0, PI * 2);
        ctx.fill();
      } else if (neb.id === 'm45') {
        // 昴星团：蓝色丝绒反射星云 + 七姊妹亮蓝星群
        const bg = ctx.createRadialGradient(x, y, 0, x, y, r * 1.1);
        bg.addColorStop(0, 'rgba(132, 198, 255, 0.62)');
        bg.addColorStop(0.55, 'rgba(92, 162, 245, 0.28)');
        bg.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.arc(x, y, r * 1.1, 0, PI * 2);
        ctx.fill();

        const offsets = [
          [0, 0, 2.2], [-0.36, -0.22, 1.8], [0.34, -0.14, 1.7],
          [-0.22, 0.28, 1.6], [0.24, 0.30, 1.5], [-0.52, 0.12, 1.4], [0.12, -0.42, 1.5],
        ];
        ctx.fillStyle = '#dff0ff';
        offsets.forEach(([ox, oy, sr]) => {
          ctx.beginPath();
          ctx.arc(x + ox * r * 0.72, y + oy * r * 0.72, sr, 0, PI * 2);
          ctx.fill();
        });
      } else {
        // 发射星云 / 银河核心：多瓣非对称云丝 + 内腔亮核
        const lobes = [
          [0, 0, 1.0, neb.color, neb.secondaryColor],
          [0.34, -0.22, 0.72, neb.secondaryColor, 'rgba(0,0,0,0)'],
          [-0.30, 0.24, 0.68, neb.color, 'rgba(0,0,0,0)'],
          [-0.18, -0.28, 0.56, neb.secondaryColor, 'rgba(0,0,0,0)'],
        ];
        for (let k = 0; k < lobes.length; k++) {
          const [ox, oy, scaleR, c0, c1] = lobes[k];
          const lx = x + ox * r * 0.65;
          const ly = y + oy * r * 0.65;
          const lr = r * scaleR;
          const g = ctx.createRadialGradient(lx, ly, 0, lx, ly, lr);
          g.addColorStop(0, c0);
          g.addColorStop(0.52, c1);
          g.addColorStop(1, 'rgba(0, 0, 0, 0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(lx, ly, lr, 0, PI * 2);
          ctx.fill();
        }
        // 星云内部新生恒星点
        if (neb.type === 'emission') {
          ctx.fillStyle = 'rgba(255, 244, 248, 0.85)';
          ctx.beginPath();
          ctx.arc(x + r * 0.08, y - r * 0.05, 1.3, 0, PI * 2);
          ctx.arc(x - r * 0.14, y + r * 0.09, 1.0, 0, PI * 2);
          ctx.fill();
        }
      }

      ctx.restore();
    }

    function drawNebulae(cam, lstDeg, starAlpha) {
      if (!layers.nebulae) return;
      ctx.save();

      for (let i = 0; i < CATALOG.nebulae.length; i++) {
        const neb = CATALOG.nebulae[i];
        const hz = equatorialToHorizontal(neb.ra, neb.dec, lat, lstDeg);
        const p = projectHoriz(hz.azDeg, hz.altDeg, cam);
        if (!p || p.x < -140 || p.x > width + 140 || p.y < -140 || p.y > height + 140) continue;

        const below = hz.altDeg < 0;
        const visAlpha = (below ? 0.66 : 0.96) * Math.max(0.66, starAlpha);
        const baseRadius = clamp(neb.sizeDeg * RAD * p.scale * 0.82, 13, 86);

        paintNebulaMorphology(neb, p.x, p.y, baseRadius, visAlpha);

        const isSel = selectedId === neb.id;
        ctx.save();
        ctx.globalAlpha = isSel ? 0.98 : below ? 0.45 : 0.56;
        ctx.strokeStyle = isSel ? '#f6a256' : 'rgba(218, 232, 255, 0.68)';
        ctx.lineWidth = isSel ? 1.5 : 0.9;
        const ringR = Math.max(9, baseRadius * 0.46);
        if (isSel) {
          // 选中态精密四角准星圈
          ctx.beginPath();
          ctx.arc(p.x, p.y, ringR, 0, PI * 2);
          ctx.stroke();
          const tick = 5;
          ctx.beginPath();
          ctx.moveTo(p.x - ringR - tick, p.y);
          ctx.lineTo(p.x - ringR + 2, p.y);
          ctx.moveTo(p.x + ringR - 2, p.y);
          ctx.lineTo(p.x + ringR + tick, p.y);
          ctx.moveTo(p.x, p.y - ringR - tick);
          ctx.lineTo(p.x, p.y - ringR + 2);
          ctx.moveTo(p.x, p.y + ringR - 2);
          ctx.lineTo(p.x, p.y + ringR + tick);
          ctx.stroke();
        } else {
          ctx.setLineDash([2.5, 3.5]);
          ctx.beginPath();
          ctx.arc(p.x, p.y, ringR, 0, PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        if (layers.labels || isSel) {
          ctx.fillStyle = isSel
            ? '#ffd6a8'
            : below
              ? 'rgba(192, 212, 242, 0.72)'
              : 'rgba(226, 238, 255, 0.88)';
          ctx.font = isSel
            ? '600 12px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif'
            : '10.5px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
          const labelY = p.y - ringR - 5;
          ctx.fillText(`${neb.name} (${neb.code})`, p.x + 8, labelY);
          if (isSel) {
            ctx.fillStyle = 'rgba(255, 224, 184, 0.92)';
            ctx.font = '10.5px ui-monospace, SFMono-Regular, Menlo, monospace';
            ctx.fillText(
              `方位 ${hz.azDeg.toFixed(1)}° · 仰角 ${hz.altDeg >= 0 ? '+' : ''}${hz.altDeg.toFixed(1)}°`,
              p.x + 8,
              labelY + 14
            );
          }
        }
        ctx.restore();

        hitItems.push({
          id: neb.id,
          kind: 'nebula',
          name: neb.name,
          code: neb.code,
          typeLabel: neb.typeLabel,
          constellation: neb.constellation,
          ra: neb.ra,
          dec: neb.dec,
          mag: neb.mag,
          desc: neb.desc,
          azDeg: hz.azDeg,
          altDeg: hz.altDeg,
          x: p.x,
          y: p.y,
          hitR: Math.max(18, baseRadius * 0.52),
        });
      }

      ctx.restore();
    }

    function drawConstellationsAndStars(cam, lstDeg, starAlpha) {
      const starProj = {};
      for (let i = 0; i < CATALOG.stars.length; i++) {
        const s = CATALOG.stars[i];
        const hz = equatorialToHorizontal(s.ra, s.dec, lat, lstDeg);
        const p = projectHoriz(hz.azDeg, hz.altDeg, cam);
        starProj[s.id] = { s, hz, p };
      }

      // 1. 精致柔和星座连线（端点缩进 6px，不遮盖星点）
      if (layers.constellations) {
        ctx.save();
        ctx.lineWidth = 1;
        const baseAlpha = Math.max(0.65, starAlpha);
        for (let i = 0; i < CATALOG.constellations.length; i++) {
          const c = CATALOG.constellations[i];
          for (let j = 0; j < c.lines.length; j++) {
            const a = starProj[c.lines[j][0]];
            const b = starProj[c.lines[j][1]];
            if (!a || !b || !a.p || !b.p) continue;
            const dx = b.p.x - a.p.x;
            const dy = b.p.y - a.p.y;
            const dist = Math.hypot(dx, dy);
            if (dist < 14) continue;
            const pad = Math.min(6, dist * 0.2);
            const ux = dx / dist;
            const uy = dy / dist;
            const bothBelow = a.hz.altDeg < 0 && b.hz.altDeg < 0;
            ctx.strokeStyle = bothBelow
              ? `rgba(124, 168, 232, ${(0.22 * baseAlpha).toFixed(3)})`
              : `rgba(148, 192, 255, ${(0.34 * baseAlpha).toFixed(3)})`;
            ctx.setLineDash(bothBelow ? [3, 4] : []);
            ctx.beginPath();
            ctx.moveTo(a.p.x + ux * pad, a.p.y + uy * pad);
            ctx.lineTo(b.p.x - ux * pad, b.p.y - uy * pad);
            ctx.stroke();
          }
          ctx.setLineDash([]);

          if (layers.labels && typeof c.centerRa === 'number') {
            const chz = equatorialToHorizontal(c.centerRa, c.centerDec, lat, lstDeg);
            const cp = projectHoriz(chz.azDeg, chz.altDeg, cam);
            if (cp && cp.x > 24 && cp.x < width - 48 && cp.y > 24 && cp.y < height - 24) {
              ctx.fillStyle = `rgba(168, 206, 255, ${(chz.altDeg < 0 ? 0.42 : 0.64).toFixed(2)})`;
              ctx.font = '500 10.5px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
              ctx.fillText(c.name, cp.x - 14, cp.y);
            }
          }
        }
        ctx.restore();
      }

      // 2. 繁密背景暗星（1,450 颗全天球分布）
      ctx.save();
      const fieldBase = Math.max(0.55, starAlpha);
      for (let i = 0; i < CATALOG.fieldStars.length; i++) {
        const fs = CATALOG.fieldStars[i];
        const hz = equatorialToHorizontal(fs.ra, fs.dec, lat, lstDeg);
        const p = projectHoriz(hz.azDeg, hz.altDeg, cam);
        if (!p || p.x < 0 || p.x > width || p.y < 0 || p.y > height) continue;
        const r = clamp((6.4 - fs.mag) * 0.36, 0.45, 1.35);
        const belowScale = hz.altDeg < 0 ? 0.58 : 1;
        ctx.globalAlpha = clamp((6.6 - fs.mag) * 0.25, 0.12, 0.72) * fieldBase * belowScale;
        ctx.fillStyle = bvToColor(fs.bv);
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // 3. 真实亮星 + 光学衍射星芒
      ctx.save();
      for (let i = 0; i < CATALOG.stars.length; i++) {
        const item = starProj[CATALOG.stars[i].id];
        if (!item || !item.p) continue;
        const { s, hz, p } = item;
        if (p.x < -24 || p.x > width + 24 || p.y < -24 || p.y > height + 24) continue;
        const below = hz.altDeg < 0;
        const r = clamp((4.3 - s.mag) * 0.78, 1.05, 3.8);
        const col = bvToColor(s.bv);
        const isSel = selectedId === s.id;
        const alpha = (below ? 0.64 : 0.98) * Math.max(0.64, starAlpha);

        ctx.globalAlpha = alpha;

        // 多层空气光晕
        if (s.mag < 2.2) {
          const haloR = r * (s.mag < 0.8 ? 5.2 : 3.6) * (below ? 0.78 : 1);
          const halo = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, haloR);
          halo.addColorStop(0, col);
          halo.addColorStop(0.32, `${col}66`);
          halo.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = halo;
          ctx.beginPath();
          ctx.arc(p.x, p.y, haloR, 0, PI * 2);
          ctx.fill();
        }

        // 一等亮星精致十字光学衍射星芒
        if (s.mag <= 1.25 && !below) {
          const spikeLen = clamp((2.0 - s.mag) * 7.5, 7, 19);
          ctx.save();
          ctx.strokeStyle = col;
          ctx.lineWidth = 0.8;
          ctx.globalAlpha = alpha * 0.45;
          ctx.beginPath();
          ctx.moveTo(p.x - spikeLen, p.y);
          ctx.lineTo(p.x + spikeLen, p.y);
          ctx.moveTo(p.x, p.y - spikeLen);
          ctx.lineTo(p.x, p.y + spikeLen);
          ctx.stroke();
          ctx.restore();
        }

        // 炽热纯白核心 + 外缘色温
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, PI * 2);
        ctx.fill();
        if (r > 1.6) {
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(p.x, p.y, r * 0.52, 0, PI * 2);
          ctx.fill();
        }

        if (isSel) {
          ctx.strokeStyle = '#f6a256';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(p.x, p.y, r + 6.5, 0, PI * 2);
          ctx.stroke();
        }

        if ((layers.labels && s.mag <= 1.35) || isSel) {
          ctx.fillStyle = isSel
            ? '#ffd6a8'
            : below
              ? 'rgba(204, 218, 244, 0.66)'
              : 'rgba(238, 245, 255, 0.86)';
          ctx.font = '10.5px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
          ctx.fillText(s.name, p.x + r + 5, p.y + 3.5);
        }

        if (s.mag <= 2.6) {
          hitItems.push({
            id: s.id,
            kind: 'star',
            name: s.name,
            code: s.en,
            typeLabel: '恒星',
            constellation: '',
            ra: s.ra,
            dec: s.dec,
            mag: s.mag,
            desc: `视星等 ${s.mag.toFixed(2)} 等恒星（B-V 色指数 ${s.bv.toFixed(2)}）。`,
            azDeg: hz.azDeg,
            altDeg: hz.altDeg,
            x: p.x,
            y: p.y,
            hitR: Math.max(12, r + 7),
          });
        }
      }
      ctx.restore();
    }

    /**
     * 绘制带真实月相盈亏阴影的月球与太阳
     */
    function drawSunAndMoon(cam, sunPos) {
      if (!SUN) return;
      const moonPos = SUN.getMoonPosition(dateTime, lat, lng);
      const moonIllum = SUN.getMoonIllumination(dateTime);

      // 太阳
      const sp = projectHoriz(sunPos.bearingDeg, sunPos.altitudeDeg, cam);
      if (sp && sp.x > -60 && sp.x < width + 60 && sp.y > -60 && sp.y < height + 60) {
        const below = sunPos.altitudeDeg < 0;
        ctx.save();
        ctx.globalAlpha = below ? 0.56 : 0.98;
        ctx.globalCompositeOperation = 'screen';
        const sg = ctx.createRadialGradient(sp.x, sp.y, 2, sp.x, sp.y, 34);
        sg.addColorStop(0, '#fffdf0');
        sg.addColorStop(0.24, 'rgba(255, 212, 128, 0.92)');
        sg.addColorStop(0.55, 'rgba(246, 152, 74, 0.36)');
        sg.addColorStop(1, 'rgba(246, 120, 52, 0)');
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, 34, 0, PI * 2);
        ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = '#fff9df';
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, 6.2, 0, PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffe5ad';
        ctx.font = '600 11px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
        ctx.fillText('太阳', sp.x + 11, sp.y + 4);
        ctx.restore();

        hitItems.push({
          id: 'sun',
          kind: 'solar',
          name: '太阳',
          code: 'Sun',
          typeLabel: '太阳系天体',
          constellation: '',
          ra: null,
          dec: null,
          mag: -26.7,
          desc: `当前高度角 ${sunPos.altitudeDeg.toFixed(1)}°，方位 ${SUN.bearingToCompass(sunPos.bearingDeg)}。`,
          azDeg: sunPos.bearingDeg,
          altDeg: sunPos.altitudeDeg,
          x: sp.x,
          y: sp.y,
          hitR: 18,
        });
      }

      // 月球（真实月相明暗面 + 柔和月华晕）
      const mp = projectHoriz(moonPos.bearingDeg, moonPos.altitudeDeg, cam);
      if (mp && mp.x > -50 && mp.x < width + 50 && mp.y > -50 && mp.y < height + 50) {
        const below = moonPos.altitudeDeg < 0;
        const mr = 7.2;
        ctx.save();
        ctx.globalAlpha = below ? 0.58 : 0.98;

        // 柔和月华
        const haloR = 16 + moonIllum.fraction * 14;
        const mg = ctx.createRadialGradient(mp.x, mp.y, mr * 0.6, mp.x, mp.y, haloR);
        mg.addColorStop(0, `rgba(224, 236, 255, ${(0.35 + moonIllum.fraction * 0.4).toFixed(2)})`);
        mg.addColorStop(1, 'rgba(160, 196, 255, 0)');
        ctx.fillStyle = mg;
        ctx.beginPath();
        ctx.arc(mp.x, mp.y, haloR, 0, PI * 2);
        ctx.fill();

        // 暗面底盘
        ctx.fillStyle = '#1b263b';
        ctx.beginPath();
        ctx.arc(mp.x, mp.y, mr, 0, PI * 2);
        ctx.fill();

        // 亮面（按月相 phase 0=新月, 0.25=上弦, 0.5=满月, 0.75=下弦 精确绘制）
        const phase = moonIllum.phase;
        ctx.save();
        ctx.beginPath();
        ctx.arc(mp.x, mp.y, mr, 0, PI * 2);
        ctx.clip();
        if (phase >= 0.47 && phase <= 0.53) {
          // 满月：完整亮盘
          ctx.fillStyle = '#f2f6ff';
          ctx.fillRect(mp.x - mr, mp.y - mr, mr * 2, mr * 2);
        } else if (phase > 0.03 && phase < 0.97) {
          const waxing = phase < 0.5;
          const k = Math.cos(phase * 2 * PI); // +1 新月, 0 弦月, -1 满月
          // 先画亮侧半圆
          ctx.fillStyle = '#f2f6ff';
          ctx.beginPath();
          if (waxing) {
            ctx.arc(mp.x, mp.y, mr, -PI * 0.5, PI * 0.5, false);
          } else {
            ctx.arc(mp.x, mp.y, mr, PI * 0.5, -PI * 0.5, false);
          }
          ctx.closePath();
          ctx.fill();
          // 再用椭圆补亮（凸月 k<0）或遮暗（娥眉/残月 k>0）
          ctx.fillStyle = k < 0 ? '#f2f6ff' : '#1b263b';
          ctx.beginPath();
          ctx.ellipse(mp.x, mp.y, Math.abs(k) * mr, mr, 0, 0, PI * 2);
          ctx.fill();
        }
        ctx.restore();

        // 极细月盘轮廓
        ctx.strokeStyle = 'rgba(218, 232, 255, 0.45)';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.arc(mp.x, mp.y, mr, 0, PI * 2);
        ctx.stroke();

        ctx.fillStyle = '#dbe7ff';
        ctx.font = '600 11px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
        ctx.fillText(`月球 · ${moonIllum.phaseName}`, mp.x + mr + 6, mp.y + 4);
        ctx.restore();

        hitItems.push({
          id: 'moon',
          kind: 'lunar',
          name: '月球',
          code: moonIllum.phaseName,
          typeLabel: `照度 ${moonIllum.illuminationPct}%`,
          constellation: '',
          ra: null,
          dec: null,
          mag: -12.0,
          desc: `当前月相 ${moonIllum.phaseName}（照度 ${moonIllum.illuminationPct}%），对深空拍星有一定影响。`,
          azDeg: moonPos.bearingDeg,
          altDeg: moonPos.altitudeDeg,
          x: mp.x,
          y: mp.y,
          hitR: 18,
        });
      }
    }

    /**
     * 绘制相机拍摄范围红框（按 3D 球面真实切平面投影，支持广角弧边与长焦精确定位）
     */
    function drawFramingOverlay(cam) {
      if (!framing.enabled) return;

      const fovInfo = computeCameraFOV(framing.sensorKey, framing.focalLength, framing.orientation);
      let centerAz = normDeg(camAz);
      let centerAlt = camAlt;
      let targetName = '当前镜头中心';

      if (framing.targetId && framing.targetId !== 'camera') {
        const targetObj = getTargetById(framing.targetId);
        if (targetObj) {
          centerAz = targetObj.azDeg;
          centerAlt = targetObj.altDeg;
          targetName = targetObj.name;
        }
      }

      // 构建以拍摄目标为法向的 3D 球面正交基 (F, R, U)
      const az = centerAz * RAD;
      const alt = centerAlt * RAD;
      const cosAlt = Math.cos(alt);
      const fx = cosAlt * Math.sin(az);
      const fy = Math.sin(alt);
      const fz = cosAlt * Math.cos(az);

      const rx = Math.cos(az);
      const ry = 0;
      const rz = -Math.sin(az);

      const ux = fy * rz - fz * ry;
      const uy = fz * rx - fx * rz;
      const uz = fx * ry - fy * rx;

      const halfW = Math.tan((fovInfo.hfovDeg * 0.5) * RAD);
      const halfH = Math.tan((fovInfo.vfovDeg * 0.5) * RAD);

      function projectFrameUV(u, v) {
        const vx = fx + u * halfW * rx + v * halfH * ux;
        const vy = fy + u * halfW * ry + v * halfH * uy;
        const vz = fz + u * halfW * rz + v * halfH * uz;
        const len = Math.hypot(vx, vy, vz) || 1;
        return projectVec({ x: vx / len, y: vy / len, z: vz / len }, cam);
      }

      // 沿四条边细分采样（保证广角时也能贴合球面透视）
      const segs = 14;
      const ringPts = [];
      for (let i = 0; i < segs; i++) ringPts.push(projectFrameUV(-1 + (2 * i) / segs, 1));
      for (let i = 0; i < segs; i++) ringPts.push(projectFrameUV(1, 1 - (2 * i) / segs));
      for (let i = 0; i < segs; i++) ringPts.push(projectFrameUV(1 - (2 * i) / segs, -1));
      for (let i = 0; i < segs; i++) ringPts.push(projectFrameUV(-1, -1 + (2 * i) / segs));

      const validPts = ringPts.filter(Boolean);
      if (validPts.length < 4) return;

      ctx.save();

      // 淡红取景区域高亮填充
      if (validPts.length === ringPts.length) {
        ctx.beginPath();
        ctx.moveTo(ringPts[0].x, ringPts[0].y);
        for (let i = 1; i < ringPts.length; i++) {
          ctx.lineTo(ringPts[i].x, ringPts[i].y);
        }
        ctx.closePath();
        ctx.fillStyle = 'rgba(255, 74, 90, 0.06)';
        ctx.fill();
      }

      // 主红色取景边框
      ctx.strokeStyle = 'rgba(255, 77, 92, 0.94)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      let penDown = false;
      for (let i = 0; i <= ringPts.length; i++) {
        const p = ringPts[i % ringPts.length];
        if (p && p.x > -width && p.x < width * 2 && p.y > -height && p.y < height * 2) {
          if (!penDown) {
            ctx.moveTo(p.x, p.y);
            penDown = true;
          } else {
            ctx.lineTo(p.x, p.y);
          }
        } else {
          penDown = false;
        }
      }
      ctx.stroke();

      // 三分法淡辅助线（当红框足够大时显示）
      const tl = projectFrameUV(-1, 1);
      const tr = projectFrameUV(1, 1);
      const bl = projectFrameUV(-1, -1);
      const br = projectFrameUV(1, -1);
      if (tl && tr && bl && br) {
        const boxW = Math.hypot(tr.x - tl.x, tr.y - tl.y);
        const boxH = Math.hypot(bl.x - tl.x, bl.y - tl.y);
        if (boxW > 70 && boxH > 50) {
          ctx.strokeStyle = 'rgba(255, 110, 122, 0.24)';
          ctx.lineWidth = 0.85;
          ctx.setLineDash([3, 4]);
          [-1 / 3, 1 / 3].forEach((t) => {
            const pA = projectFrameUV(t, 1);
            const pB = projectFrameUV(t, -1);
            const pC = projectFrameUV(-1, t);
            const pD = projectFrameUV(1, t);
            if (pA && pB) {
              ctx.beginPath();
              ctx.moveTo(pA.x, pA.y);
              ctx.lineTo(pB.x, pB.y);
              ctx.stroke();
            }
            if (pC && pD) {
              ctx.beginPath();
              ctx.moveTo(pC.x, pC.y);
              ctx.lineTo(pD.x, pD.y);
              ctx.stroke();
            }
          });
          ctx.setLineDash([]);
        }

        // 四角加粗取景角标
        const cornerLen = clamp(Math.min(boxW, boxH) * 0.14, 6, 16);
        ctx.strokeStyle = '#ff4d5c';
        ctx.lineWidth = 2.6;
        [
          [tl, tr, bl],
          [tr, tl, br],
          [bl, tl, br],
          [br, tr, bl],
        ].forEach(([c, a, b]) => {
          const d1 = Math.hypot(a.x - c.x, a.y - c.y) || 1;
          const d2 = Math.hypot(b.x - c.x, b.y - c.y) || 1;
          ctx.beginPath();
          ctx.moveTo(c.x + ((a.x - c.x) / d1) * cornerLen, c.y + ((a.y - c.y) / d1) * cornerLen);
          ctx.lineTo(c.x, c.y);
          ctx.lineTo(c.x + ((b.x - c.x) / d2) * cornerLen, c.y + ((b.y - c.y) / d2) * cornerLen);
          ctx.stroke();
        });
      }

      // 中心红色微型十字
      const cp = projectFrameUV(0, 0);
      if (cp && cp.x > 0 && cp.x < width && cp.y > 0 && cp.y < height) {
        ctx.strokeStyle = 'rgba(255, 92, 106, 0.85)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(cp.x - 6, cp.y);
        ctx.lineTo(cp.x + 6, cp.y);
        ctx.moveTo(cp.x, cp.y - 6);
        ctx.lineTo(cp.x, cp.y + 6);
        ctx.stroke();
      }

      ctx.restore();
    }

    /**
     * 高亮绘制天球极轴点（北天极 NCP / 南天极 SCP）与极轴镜参考圈，方便赤道仪校准
     */
    function drawPolarAxis(cam, lstDeg) {
      if (!layers.polarAxis) return;

      const poles = [
        {
          id: 'ncp',
          name: '天北极 (极轴)',
          code: 'NCP',
          dec: 90,
          azDeg: 0,
          altDeg: lat,
          isLocal: lat >= 0,
        },
        {
          id: 'scp',
          name: '天南极 (极轴)',
          code: 'SCP',
          dec: -90,
          azDeg: 180,
          altDeg: -lat,
          isLocal: lat < 0,
        },
      ];

      poles.forEach((pole) => {
        const p = projectHoriz(pole.azDeg, pole.altDeg, cam);
        if (!p || p.x < -80 || p.x > width + 80 || p.y < -80 || p.y > height + 80) return;

        const isSel = selectedId === pole.id;
        const alpha = pole.isLocal ? 0.96 : 0.42;

        ctx.save();
        ctx.globalAlpha = alpha;

        const haloR = pole.isLocal ? 26 : 16;
        const glow = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, haloR);
        glow.addColorStop(0, 'rgba(52, 232, 196, 0.55)');
        glow.addColorStop(0.48, 'rgba(52, 232, 196, 0.16)');
        glow.addColorStop(1, 'rgba(52, 232, 196, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(p.x, p.y, haloR, 0, PI * 2);
        ctx.fill();

        const innerR = pole.isLocal ? 10 : 7;
        const outerR = pole.isLocal ? 18 : 12;
        ctx.strokeStyle = isSel ? '#ffd166' : '#34e8c4';
        ctx.lineWidth = isSel ? 1.8 : 1.4;
        ctx.beginPath();
        ctx.arc(p.x, p.y, innerR, 0, PI * 2);
        ctx.stroke();

        ctx.setLineDash([3, 3]);
        ctx.lineWidth = 1;
        ctx.strokeStyle = isSel ? 'rgba(255, 209, 102, 0.85)' : 'rgba(52, 232, 196, 0.68)';
        ctx.beginPath();
        ctx.arc(p.x, p.y, outerR, 0, PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.strokeStyle = isSel ? '#ffd166' : '#6ff7dc';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(p.x - outerR - 5, p.y);
        ctx.lineTo(p.x - 4, p.y);
        ctx.moveTo(p.x + 4, p.y);
        ctx.lineTo(p.x + outerR + 5, p.y);
        ctx.moveTo(p.x, p.y - outerR - 5);
        ctx.lineTo(p.x, p.y - 4);
        ctx.moveTo(p.x, p.y + 4);
        ctx.lineTo(p.x, p.y + outerR + 5);
        ctx.stroke();

        ctx.fillStyle = '#a8ffed';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2.2, 0, PI * 2);
        ctx.fill();

        let clockStr = '';
        if (pole.id === 'ncp' && pole.isLocal && CATALOG.starMap.polaris) {
          clockStr = getPolarisClockText(lstDeg);
          const pol = CATALOG.starMap.polaris;
          const phz = equatorialToHorizontal(pol.ra, pol.dec, lat, lstDeg);
          const pp = projectHoriz(phz.azDeg, phz.altDeg, cam);
          if (pp) {
            ctx.strokeStyle = 'rgba(52, 232, 196, 0.55)';
            ctx.lineWidth = 1;
            ctx.setLineDash([2, 2]);
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(pp.x, pp.y);
            ctx.stroke();
            ctx.setLineDash([]);
          }
        }

        ctx.fillStyle = isSel ? '#ffe29a' : '#7efae0';
        ctx.font = '600 11.5px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
        ctx.fillText(pole.isLocal ? `极轴 ${pole.code}` : pole.code, p.x + outerR + 7, p.y - 2);
        if (pole.isLocal) {
          ctx.fillStyle = 'rgba(176, 252, 236, 0.88)';
          ctx.font = '10.5px ui-monospace, SFMono-Regular, Menlo, monospace';
          const infoLine = clockStr
            ? `仰角 ${pole.altDeg.toFixed(1)}° · 北极星 ${clockStr}`
            : `仰角 ${pole.altDeg.toFixed(1)}° · 方位 ${pole.azDeg.toFixed(1)}°`;
          ctx.fillText(infoLine, p.x + outerR + 7, p.y + 12);
        }

        ctx.restore();

        hitItems.push({
          id: pole.id,
          kind: 'pole',
          name: pole.name,
          code: pole.code,
          typeLabel: '赤道仪极轴点',
          constellation: pole.id === 'ncp' ? '小熊座附近' : '南极座附近',
          ra: 0,
          dec: pole.dec,
          mag: null,
          desc:
            pole.id === 'ncp'
              ? `赤道仪对极轴基准点（真北 0.0°，仰角等于当地纬度 ${lat.toFixed(2)}°）。此刻北极星位于极轴镜 ${clockStr || getPolarisClockText(lstDeg)}。`
              : `南半球赤道仪极轴基准点（真南 180.0°，仰角等于当地南纬 ${Math.abs(lat).toFixed(2)}°）。`,
          azDeg: pole.azDeg,
          altDeg: pole.altDeg,
          x: p.x,
          y: p.y,
          hitR: 24,
        });
      });
    }

    /**
     * 画布中心极淡精密天文瞄准十字
     */
    function drawCenterReticle() {
      const cx = width * 0.5;
      const cy = height * 0.5;
      ctx.save();
      ctx.strokeStyle = 'rgba(210, 228, 255, 0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx - 10, cy);
      ctx.lineTo(cx - 4, cy);
      ctx.moveTo(cx + 4, cy);
      ctx.lineTo(cx + 10, cy);
      ctx.moveTo(cx, cy - 10);
      ctx.lineTo(cx, cy - 4);
      ctx.moveTo(cx, cy + 4);
      ctx.lineTo(cx, cy + 10);
      ctx.stroke();
      ctx.restore();
    }

    function renderFrame() {
      if (!ctx) return;
      hitItems = [];
      const lstDeg = getLocalSiderealTimeDeg(dateTime, lng);
      const sunPos = SUN
        ? SUN.getPosition(dateTime, lat, lng)
        : { altitudeDeg: -24, bearingDeg: 270 };
      const cam = buildCameraBasis();

      const pal = drawBackground(cam, sunPos);
      drawMilkyWay(cam, lstDeg, pal.starAlpha);
      drawGridAndHorizon(cam, lstDeg);
      drawConstellationsAndStars(cam, lstDeg, pal.starAlpha);
      drawNebulae(cam, lstDeg, pal.starAlpha);
      drawSunAndMoon(cam, sunPos);
      drawPolarAxis(cam, lstDeg);
      drawFramingOverlay(cam);
      drawCenterReticle();

      if (typeof opts.onFrame === 'function') {
        opts.onFrame({
          camAz: normDeg(camAz),
          camAlt,
          fov,
          lstText: formatLST(lstDeg),
          phaseText: pal.phaseText,
          sunAltDeg: sunPos.altitudeDeg,
        });
      }
    }

    function tick() {
      let needMore = false;

      if (animatingCamera) {
        const dAz = shortestAngleDelta(camAz, targetAz);
        const dAlt = targetAlt - camAlt;
        const dFov = targetFov - fov;
        camAz = normDeg(camAz + dAz * 0.16);
        camAlt = clamp(camAlt + dAlt * 0.16, -89, 89);
        fov = clamp(fov + dFov * 0.16, 10, 110);
        if (Math.abs(dAz) < 0.08 && Math.abs(dAlt) < 0.08 && Math.abs(dFov) < 0.08) {
          camAz = normDeg(targetAz);
          camAlt = clamp(targetAlt, -89, 89);
          fov = clamp(targetFov, 10, 110);
          animatingCamera = false;
        } else {
          needMore = true;
        }
        dirty = true;
      } else if (!dragging && (Math.abs(velAz) > 0.02 || Math.abs(velAlt) > 0.02)) {
        camAz = normDeg(camAz + velAz);
        camAlt = clamp(camAlt + velAlt, -89, 89);
        velAz *= 0.88;
        velAlt *= 0.88;
        dirty = true;
        needMore = true;
      }

      if (dirty) {
        dirty = false;
        renderFrame();
      }

      if (needMore) {
        rafId = requestAnimationFrame(tick);
      } else {
        rafId = null;
      }
    }

    function requestDraw() {
      dirty = true;
      if (!rafId && initialized) {
        rafId = requestAnimationFrame(tick);
      }
    }

    /**
     * 尺寸变更守卫：仅当实际像素尺寸改变时才重置 canvas.width/height，并立刻同步重绘，彻底消除闪屏
     */
    function resize() {
      if (!canvas || !ctx) return;
      const rect = canvas.parentElement
        ? canvas.parentElement.getBoundingClientRect()
        : canvas.getBoundingClientRect();
      if (!rect || rect.width < 10 || rect.height < 10) return;

      const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
      const nextW = Math.round(rect.width);
      const nextH = Math.round(rect.height);
      const targetPixelW = Math.round(nextW * nextDpr);
      const targetPixelH = Math.round(nextH * nextDpr);

      if (canvas.width !== targetPixelW || canvas.height !== targetPixelH || dpr !== nextDpr) {
        dpr = nextDpr;
        width = nextW;
        height = nextH;
        canvas.width = targetPixelW;
        canvas.height = targetPixelH;
        canvas.style.width = `${width}px`;
        canvas.style.height = `${height}px`;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        // 尺寸变化后立即同步重绘，避免浏览器合成空帧闪烁
        dirty = false;
        renderFrame();
      }
    }

    function handlePick(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      let best = null;
      let bestDist = Infinity;

      for (let i = 0; i < hitItems.length; i++) {
        const item = hitItems[i];
        const d = Math.hypot(item.x - x, item.y - y);
        const weight = item.kind === 'nebula' ? 0.78 : 1;
        if (d <= item.hitR && d * weight < bestDist) {
          bestDist = d * weight;
          best = item;
        }
      }

      selectedId = best ? best.id : null;
      requestDraw();
      if (typeof opts.onSelect === 'function') {
        opts.onSelect(best);
      }
    }

    function bindCanvasEvents() {
      const activePointers = new Map();
      let pinchStartDist = 0;
      let pinchStartFov = fov;
      let hadMultiTouch = false;

      function getPinchDistance() {
        const pts = Array.from(activePointers.values());
        if (pts.length < 2) return 0;
        return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      }

      canvas.addEventListener('pointerdown', (e) => {
        activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        animatingCamera = false;
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch (_) {}

        if (activePointers.size === 1) {
          dragging = true;
          pointerMoved = false;
          hadMultiTouch = false;
          velAz = 0;
          velAlt = 0;
          lastX = e.clientX;
          lastY = e.clientY;
        } else if (activePointers.size === 2) {
          dragging = false;
          pointerMoved = true;
          hadMultiTouch = true;
          velAz = 0;
          velAlt = 0;
          pinchStartDist = Math.max(10, getPinchDistance());
          pinchStartFov = fov;
        }
      });

      canvas.addEventListener('pointermove', (e) => {
        if (!activePointers.has(e.pointerId)) return;
        activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

        // 双指捏合缩放 FOV（张开放大、捏合缩小）
        if (activePointers.size >= 2) {
          const curDist = getPinchDistance();
          if (curDist > 10 && pinchStartDist > 10) {
            fov = clamp(pinchStartFov * (pinchStartDist / curDist), 10, 110);
            requestDraw();
          }
          return;
        }

        if (!dragging) return;
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        if (Math.hypot(dx, dy) > 3) pointerMoved = true;
        lastX = e.clientX;
        lastY = e.clientY;

        const degPerPx = fov / Math.max(240, Math.min(width, height));
        const dAz = -dx * degPerPx;
        const dAlt = dy * degPerPx;
        camAz = normDeg(camAz + dAz);
        camAlt = clamp(camAlt + dAlt, -89, 89);
        velAz = dAz * 0.65;
        velAlt = dAlt * 0.65;
        requestDraw();
      });

      function endPointer(e, isCancel) {
        if (!activePointers.has(e.pointerId)) return;
        activePointers.delete(e.pointerId);
        try {
          canvas.releasePointerCapture(e.pointerId);
        } catch (_) {}

        if (activePointers.size === 1) {
          // 双指松开一指后平滑切回单指拖拽，避免视角跳动
          const remaining = Array.from(activePointers.values())[0];
          lastX = remaining.x;
          lastY = remaining.y;
          dragging = true;
          velAz = 0;
          velAlt = 0;
          return;
        }

        if (activePointers.size === 0) {
          const wasDragging = dragging;
          dragging = false;
          if (isCancel) {
            velAz = 0;
            velAlt = 0;
            return;
          }
          if (wasDragging && !pointerMoved && !hadMultiTouch) {
            handlePick(e.clientX, e.clientY);
          } else {
            requestDraw();
          }
        }
      }

      canvas.addEventListener('pointerup', (e) => endPointer(e, false));
      canvas.addEventListener('pointercancel', (e) => endPointer(e, true));

      canvas.addEventListener(
        'wheel',
        (e) => {
          e.preventDefault();
          animatingCamera = false;
          const step = fov < 24 ? 1.8 : 4.5;
          fov = clamp(fov + (e.deltaY > 0 ? step : -step), 10, 110);
          requestDraw();
        },
        { passive: false }
      );

      window.addEventListener('resize', resize);
    }

    function init(initLat, initLng, initDate) {
      if (typeof initLat === 'number') lat = initLat;
      if (typeof initLng === 'number') lng = initLng;
      if (initDate instanceof Date) dateTime = new Date(initDate.getTime());

      if (!initialized) {
        canvas = document.getElementById(canvasId);
        if (!canvas) return false;
        ctx = canvas.getContext('2d');
        if (!ctx) return false;
        initialized = true;
        bindCanvasEvents();
      }
      resize();
      requestDraw();
      return true;
    }

    function setLocation(newLat, newLng) {
      if (typeof newLat === 'number') lat = newLat;
      if (typeof newLng === 'number') lng = newLng;
      requestDraw();
    }

    function setDateTime(newDate) {
      if (newDate instanceof Date && !Number.isNaN(newDate.getTime())) {
        dateTime = new Date(newDate.getTime());
        requestDraw();
      }
    }

    function setLayer(key, enabled) {
      if (key in layers) {
        layers[key] = Boolean(enabled);
        requestDraw();
      }
    }

    function lookAtDirection(azDeg, altDeg, nextFov) {
      targetAz = normDeg(azDeg);
      targetAlt = clamp(altDeg, -89, 89);
      targetFov = typeof nextFov === 'number' ? clamp(nextFov, 10, 110) : fov;
      animatingCamera = true;
      requestDraw();
    }

    function getTargetById(targetId) {
      if (!targetId) return null;
      const lstDeg = getLocalSiderealTimeDeg(dateTime, lng);

      if (targetId === 'ncp' || targetId === 'scp') {
        const isNorth = targetId === 'ncp';
        const clockStr = isNorth ? getPolarisClockText(lstDeg) : '';
        return {
          id: targetId,
          kind: 'pole',
          name: isNorth ? '天北极 (极轴)' : '天南极 (极轴)',
          code: isNorth ? 'NCP' : 'SCP',
          typeLabel: '赤道仪极轴点',
          constellation: isNorth ? '小熊座附近' : '南极座附近',
          ra: 0,
          dec: isNorth ? 90 : -90,
          mag: null,
          framingDeg: 3.0,
          desc: isNorth
            ? `赤道仪对极轴基准点（真北 0.0°，仰角等于当地纬度 ${lat.toFixed(2)}°）。此刻北极星位于极轴镜 ${clockStr}。`
            : `南半球赤道仪极轴基准点（真南 180.0°，仰角等于当地南纬 ${Math.abs(lat).toFixed(2)}°）。`,
          azDeg: isNorth ? 0 : 180,
          altDeg: isNorth ? lat : -lat,
        };
      }

      if (targetId === 'sun' && SUN) {
        const sunPos = SUN.getPosition(dateTime, lat, lng);
        return {
          id: 'sun',
          kind: 'solar',
          name: '太阳',
          code: 'Sun',
          typeLabel: '太阳系天体',
          constellation: '',
          ra: null,
          dec: null,
          mag: -26.7,
          framingDeg: 0.54,
          desc: `当前高度角 ${sunPos.altitudeDeg.toFixed(1)}°，方位 ${SUN.bearingToCompass(sunPos.bearingDeg)}。`,
          azDeg: sunPos.bearingDeg,
          altDeg: sunPos.altitudeDeg,
        };
      }

      if (targetId === 'moon' && SUN) {
        const moonPos = SUN.getMoonPosition(dateTime, lat, lng);
        const moonIllum = SUN.getMoonIllumination(dateTime);
        return {
          id: 'moon',
          kind: 'lunar',
          name: '月球',
          code: moonIllum.phaseName,
          typeLabel: `照度 ${moonIllum.illuminationPct}%`,
          constellation: '',
          ra: null,
          dec: null,
          mag: -12.0,
          framingDeg: 0.53,
          desc: `当前月相 ${moonIllum.phaseName}（照度 ${moonIllum.illuminationPct}%），对深空拍星有一定影响。`,
          azDeg: moonPos.bearingDeg,
          altDeg: moonPos.altitudeDeg,
        };
      }

      const neb = CATALOG.nebulae.find((n) => n.id === targetId);
      if (neb) {
        const hz = equatorialToHorizontal(neb.ra, neb.dec, lat, lstDeg);
        return {
          id: neb.id,
          kind: 'nebula',
          name: neb.name,
          code: neb.code,
          typeLabel: neb.typeLabel,
          constellation: neb.constellation,
          ra: neb.ra,
          dec: neb.dec,
          mag: neb.mag,
          framingDeg: neb.framingDeg || neb.sizeDeg || 2.5,
          desc: neb.desc,
          azDeg: hz.azDeg,
          altDeg: hz.altDeg,
        };
      }

      const star = CATALOG.starMap[targetId];
      if (star) {
        const hz = equatorialToHorizontal(star.ra, star.dec, lat, lstDeg);
        return {
          id: star.id,
          kind: 'star',
          name: star.name,
          code: star.en,
          typeLabel: '亮星',
          constellation: '',
          ra: star.ra,
          dec: star.dec,
          mag: star.mag,
          framingDeg: 10.0,
          desc: `视星等 ${star.mag.toFixed(2)} 等亮星。`,
          azDeg: hz.azDeg,
          altDeg: hz.altDeg,
        };
      }
      return null;
    }

    function focusTarget(targetId) {
      const target = getTargetById(targetId);
      if (!target) return false;
      selectedId = target.id;
      lookAtDirection(target.azDeg, clamp(target.altDeg, -89, 89), Math.min(fov, 58));
      if (typeof opts.onSelect === 'function') {
        opts.onSelect(target);
      }
      return true;
    }

    function getSelectedTargetSnapshot() {
      return selectedId ? getTargetById(selectedId) : null;
    }

    function focusPolarAxis() {
      layers.polarAxis = true;
      const poleId = lat >= 0 ? 'ncp' : 'scp';
      const target = getTargetById(poleId);
      if (!target) return false;
      selectedId = poleId;
      lookAtDirection(target.azDeg, clamp(target.altDeg, -89, 89), 18);
      if (typeof opts.onSelect === 'function') {
        opts.onSelect(target);
      }
      return true;
    }

    function getNebulaeSnapshot(sensorKey) {
      const lstDeg = getLocalSiderealTimeDeg(dateTime, lng);
      const useSensor = sensorKey || framing.sensorKey || 'ff';
      return CATALOG.nebulae
        .map((neb) => {
          const hz = equatorialToHorizontal(neb.ra, neb.dec, lat, lstDeg);
          const optimal = computeOptimalFocal(neb.framingDeg || neb.sizeDeg || 2.5, useSensor);
          return {
            id: neb.id,
            code: neb.code,
            name: neb.name,
            typeLabel: neb.typeLabel,
            constellation: neb.constellation,
            raText: formatRA(neb.ra),
            decText: formatDec(neb.dec),
            azDeg: hz.azDeg,
            altDeg: hz.altDeg,
            compass: SUN ? SUN.bearingToCompass(hz.azDeg) : '',
            visible: hz.altDeg > 0,
            selected: selectedId === neb.id,
            optimalFocalMm: optimal.recommendedMm,
            optimalRangeText: optimal.rangeText,
          };
        })
        .sort((a, b) => b.altDeg - a.altDeg);
    }

    function getFramingSnapshot() {
      const fovInfo = computeCameraFOV(framing.sensorKey, framing.focalLength, framing.orientation);
      let centerAz = normDeg(camAz);
      let centerAlt = camAlt;
      let targetName = '当前镜头中心';
      let targetCode = '';
      let framingDeg = 12.0;

      if (framing.targetId && framing.targetId !== 'camera') {
        const targetObj = getTargetById(framing.targetId);
        if (targetObj) {
          centerAz = targetObj.azDeg;
          centerAlt = targetObj.altDeg;
          targetName = targetObj.name;
          targetCode = targetObj.code || '';
          if (typeof targetObj.framingDeg === 'number') {
            framingDeg = targetObj.framingDeg;
          }
        }
      }

      const optimal = computeOptimalFocal(framingDeg, framing.sensorKey);

      return {
        enabled: framing.enabled,
        targetId: framing.targetId,
        targetName,
        targetCode,
        azDeg: centerAz,
        altDeg: centerAlt,
        compass: SUN ? SUN.bearingToCompass(centerAz) : '',
        aboveHorizon: centerAlt >= 0,
        optimal,
        ...fovInfo,
      };
    }

    function setFraming(patch, options) {
      if (patch) {
        if ('enabled' in patch) framing.enabled = Boolean(patch.enabled);
        if ('targetId' in patch && patch.targetId) framing.targetId = patch.targetId;
        if ('sensorKey' in patch && patch.sensorKey) framing.sensorKey = patch.sensorKey;
        if ('focalLength' in patch && Number.isFinite(Number(patch.focalLength))) {
          framing.focalLength = clamp(Number(patch.focalLength), 8, 2500);
        }
        if ('orientation' in patch && (patch.orientation === 'landscape' || patch.orientation === 'portrait')) {
          framing.orientation = patch.orientation;
        }
      }

      const snap = getFramingSnapshot();
      if (options && options.autoFocus && framing.enabled && framing.targetId !== 'camera') {
        selectedId = framing.targetId;
        const maxFrameDeg = Math.max(snap.hfovDeg, snap.vfovDeg);
        const idealFov = clamp(maxFrameDeg * 1.75, 14, 102);
        lookAtDirection(snap.azDeg, snap.altDeg, idealFov);
      } else {
        requestDraw();
      }
      return snap;
    }

    return {
      init,
      resize,
      setLocation,
      setDateTime,
      setLayer,
      lookAtDirection,
      focusTarget,
      focusPolarAxis,
      setFraming,
      getFramingSnapshot,
      getSelectedTargetSnapshot,
      getNebulaeSnapshot,
    };
  }

  /**
   * 无限滚动时间刻度滚轮控制器（精确到 1 分钟，跨 00:00 / 24:00 自动切换上/下一天）
   * 桌面端竖向滚轮，移动端（宽 > 高）自动切换横向滚轮
   */
  function createTimeWheelController(canvasId, options) {
    const opts = options || {};
    let canvas = null;
    let ctx = null;
    let width = 136;
    let height = 320;
    let dpr = 1;
    let initialized = false;
    let rafId = null;

    let currentMinFloat = Math.floor(Date.now() / 60000);
    let lastEmittedMin = Math.round(currentMinFloat);
    let velocity = 0;
    let dragging = false;
    let lastCoord = 0;
    const PX_PER_MIN = 2.6;

    function isHorizontal() {
      return width > height * 1.15;
    }

    function readThemeColors() {
      const st = getComputedStyle(document.documentElement);
      return {
        text: (st.getPropertyValue('--text') || '#eef1f5').trim(),
        secondary: (st.getPropertyValue('--text-secondary') || '#a2afbe').trim(),
        muted: (st.getPropertyValue('--text-muted') || '#768496').trim(),
        accent: (st.getPropertyValue('--accent') || '#d96b43').trim(),
        border: (st.getPropertyValue('--border') || 'rgba(128,128,128,0.18)').trim(),
      };
    }

    function emitIfChanged() {
      const snapped = Math.round(currentMinFloat);
      if (snapped !== lastEmittedMin) {
        lastEmittedMin = snapped;
        if (typeof opts.onChange === 'function') {
          opts.onChange(new Date(snapped * 60000));
        }
      }
    }

    function draw() {
      if (!ctx || !canvas) return;
      const colors = readThemeColors();
      const horiz = isHorizontal();

      ctx.clearRect(0, 0, width, height);

      const center = horiz ? width * 0.5 : height * 0.5;
      const spanPx = horiz ? width : height;
      const halfSpanMin = Math.ceil((spanPx * 0.5) / PX_PER_MIN) + 5;
      const centerMin = currentMinFloat;
      const startMin = Math.floor(centerMin - halfSpanMin);
      const endMin = Math.ceil(centerMin + halfSpanMin);

      // 中心选中指示槽
      ctx.save();
      ctx.fillStyle = colors.accent;
      ctx.globalAlpha = 0.13;
      if (horiz) {
        ctx.fillRect(center - 14, 0, 28, height);
      } else {
        ctx.fillRect(0, center - 13, width, 26);
      }
      ctx.restore();

      for (let m = startMin; m <= endMin; m++) {
        const offsetPx = (m - centerMin) * PX_PER_MIN;
        const pos = center + offsetPx;
        const normDist = Math.min(1, Math.abs(offsetPx) / (spanPx * 0.5));
        const fade = Math.max(0.06, Math.cos(normDist * PI * 0.5));

        const dt = new Date(m * 60000);
        const minuteOfHour = dt.getMinutes();
        const hour = dt.getHours();
        const isMidnight = hour === 0 && minuteOfHour === 0;
        const isHour = minuteOfHour === 0;
        const isQuarter = minuteOfHour % 15 === 0;
        const isFive = minuteOfHour % 5 === 0;

        ctx.save();
        ctx.globalAlpha = fade * (isMidnight ? 1 : isHour ? 0.92 : isQuarter ? 0.65 : isFive ? 0.42 : 0.22);

        if (isMidnight) {
          ctx.strokeStyle = colors.accent;
          ctx.lineWidth = 1.6;
        } else if (isHour) {
          ctx.strokeStyle = colors.text;
          ctx.lineWidth = 1.3;
        } else {
          ctx.strokeStyle = colors.muted;
          ctx.lineWidth = 1;
        }

        if (horiz) {
          const tickLen = isMidnight ? 22 : isHour ? 18 : isQuarter ? 12 : isFive ? 8 : 5;
          ctx.beginPath();
          ctx.moveTo(pos, height - 4);
          ctx.lineTo(pos, height - 4 - tickLen);
          ctx.stroke();

          if (isHour) {
            ctx.fillStyle = isMidnight ? colors.accent : colors.text;
            ctx.font = isMidnight
              ? '600 10.5px ui-monospace, SFMono-Regular, Menlo, monospace'
              : '500 10.5px ui-monospace, SFMono-Regular, Menlo, monospace';
            ctx.textAlign = 'center';
            const label = isMidnight
              ? `${dt.getMonth() + 1}/${dt.getDate()}`
              : `${String(hour).padStart(2, '0')}:00`;
            ctx.fillText(label, pos, 16);
          }
        } else {
          const tickLen = isMidnight ? 28 : isHour ? 22 : isQuarter ? 14 : isFive ? 9 : 5;
          const rightEdge = width - 6;
          ctx.beginPath();
          ctx.moveTo(rightEdge, pos);
          ctx.lineTo(rightEdge - tickLen, pos);
          ctx.stroke();

          if (isHour) {
            ctx.fillStyle = isMidnight ? colors.accent : colors.text;
            ctx.font = isMidnight
              ? '600 11px ui-monospace, SFMono-Regular, Menlo, monospace'
              : '500 11px ui-monospace, SFMono-Regular, Menlo, monospace';
            ctx.textAlign = 'right';
            ctx.textBaseline = 'middle';
            const label = isMidnight
              ? `${String(dt.getMonth() + 1).padStart(2, '0')}/${String(dt.getDate()).padStart(2, '0')} 00:00`
              : `${String(hour).padStart(2, '0')}:00`;
            ctx.fillText(label, rightEdge - tickLen - 6, pos);
          }
        }
        ctx.restore();
      }

      // 中心指针线
      ctx.save();
      ctx.strokeStyle = colors.accent;
      ctx.lineWidth = 2;
      ctx.beginPath();
      if (horiz) {
        ctx.moveTo(center, 0);
        ctx.lineTo(center, height);
      } else {
        ctx.moveTo(4, center);
        ctx.lineTo(width - 4, center);
      }
      ctx.stroke();
      ctx.restore();
    }

    function stepAnimation() {
      let active = false;
      if (!dragging) {
        if (Math.abs(velocity) > 0.04) {
          currentMinFloat += velocity;
          velocity *= 0.89;
          emitIfChanged();
          active = true;
        } else {
          const target = Math.round(currentMinFloat);
          const diff = target - currentMinFloat;
          if (Math.abs(diff) > 0.01) {
            currentMinFloat += diff * 0.25;
            active = true;
          } else {
            currentMinFloat = target;
            velocity = 0;
          }
        }
      }
      draw();
      if (active) {
        rafId = requestAnimationFrame(stepAnimation);
      } else {
        rafId = null;
      }
    }

    function ensureAnimating() {
      if (!rafId && initialized) {
        rafId = requestAnimationFrame(stepAnimation);
      }
    }

    function resize() {
      if (!canvas || !ctx) return;
      const rect = canvas.parentElement
        ? canvas.parentElement.getBoundingClientRect()
        : canvas.getBoundingClientRect();
      if (!rect || rect.width < 10 || rect.height < 10) return;

      const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
      const nextW = Math.round(rect.width);
      const nextH = Math.round(rect.height);
      const targetPixelW = Math.round(nextW * nextDpr);
      const targetPixelH = Math.round(nextH * nextDpr);

      if (canvas.width !== targetPixelW || canvas.height !== targetPixelH || dpr !== nextDpr) {
        dpr = nextDpr;
        width = nextW;
        height = nextH;
        canvas.width = targetPixelW;
        canvas.height = targetPixelH;
        canvas.style.width = `${width}px`;
        canvas.style.height = `${height}px`;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        draw();
      }
    }

    function bindEvents() {
      canvas.addEventListener('pointerdown', (e) => {
        dragging = true;
        velocity = 0;
        lastCoord = isHorizontal() ? e.clientX : e.clientY;
        canvas.setPointerCapture(e.pointerId);
        if (typeof opts.onInteract === 'function') opts.onInteract();
      });

      canvas.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const coord = isHorizontal() ? e.clientX : e.clientY;
        const deltaPx = coord - lastCoord;
        lastCoord = coord;
        const dMin = -deltaPx / PX_PER_MIN;
        currentMinFloat += dMin;
        velocity = dMin * 0.72;
        emitIfChanged();
        draw();
      });

      const endDrag = (e) => {
        if (!dragging) return;
        dragging = false;
        try {
          canvas.releasePointerCapture(e.pointerId);
        } catch (_) {}
        ensureAnimating();
      };

      canvas.addEventListener('pointerup', endDrag);
      canvas.addEventListener('pointercancel', endDrag);

      canvas.addEventListener(
        'wheel',
        (e) => {
          e.preventDefault();
          if (typeof opts.onInteract === 'function') opts.onInteract();
          const rawDelta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
          const stepMin = clamp(rawDelta / 24, -18, 18);
          const adjusted = Math.abs(stepMin) < 1 ? (rawDelta > 0 ? 1 : -1) : stepMin;
          currentMinFloat += adjusted;
          velocity = adjusted * 0.28;
          emitIfChanged();
          ensureAnimating();
        },
        { passive: false }
      );

      window.addEventListener('resize', resize);
    }

    function init(initialDate) {
      if (initialDate instanceof Date) {
        currentMinFloat = Math.round(initialDate.getTime() / 60000);
        lastEmittedMin = currentMinFloat;
      }
      if (!initialized) {
        canvas = document.getElementById(canvasId);
        if (!canvas) return false;
        ctx = canvas.getContext('2d');
        if (!ctx) return false;
        initialized = true;
        bindEvents();
      }
      resize();
      draw();
      return true;
    }

    function setDate(date) {
      if (!(date instanceof Date) || Number.isNaN(date.getTime())) return;
      const targetMinFloat = date.getTime() / 60000;
      if (!dragging && Math.abs(currentMinFloat - targetMinFloat) > 0.005) {
        currentMinFloat = targetMinFloat;
        lastEmittedMin = Math.round(targetMinFloat);
        velocity = 0;
        draw();
      }
    }

    return {
      init,
      resize,
      setDate,
      redraw: draw,
    };
  }

  const AfterglowSky3D = {
    createSkyController,
    createTimeWheelController,
    computeCameraFOV,
    computeOptimalFocal,
    getPolarisClockText,
    sensorPresets: SENSOR_PRESETS,
    getLocalSiderealTimeDeg,
    equatorialToHorizontal,
    formatRA,
    formatDec,
    formatLST,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = AfterglowSky3D;
  } else {
    root.AfterglowSky3D = AfterglowSky3D;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
