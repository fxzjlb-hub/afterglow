# AGENTS.md — 霞光（Afterglow）项目交接与维护指南

本文件供后续维护者或 AI Agent 在下载源码后快速接手、排查和扩展功能。

## 1. 技术形态与核心约束
- **零构建 / 零后端 / 零 API Key**：纯静态 HTML + CSS + 经典 `defer` 脚本（UMD 兼容，同时支持浏览器全局对象 `window.Afterglow*` 与 Node.js `require()` 单测）。
- **勿轻易改为 `<script type="module">`**，除非明确放弃双击 `file://` 直接打开的兼容性。
- **脚本加载顺序**（`index.html` 底部）：`leaflet` → `config.js` → `suncalc.js` → `api.js` → `scoring.js` → `stargazing.js` → `lightmap.js` → `charts.js` → `app.js`。

## 2. 模块职责图
| 文件 | 全局命名空间 | 职责 |
| :--- | :--- | :--- |
| `js/config.js` | `AfterglowConfig` | 默认城市（北京）、内置常用城市、API 端点、瓦片地址、缓存键、评分等级、Bortle 1–9 色标、WMO 天气码 |
| `js/suncalc.js` | `AfterglowSun` | 纯本地太阳/月球天文计算（日出日落、金色/蓝调/天文曙暮光、月升月落、月相照度、方位角、球面大圆坐标推算） |
| `js/api.js` | `AfterglowAPI` | Open-Meteo 10 日预报（7 点批量光路采样）+ CAMS 气溶胶（6 日）+ 中文城市检索 + **三级容灾**（`Open-Meteo` → `Open-Meteo GFS` → `wttr.in`）+ `localStorage` 15 分钟缓存 |
| `js/scoring.js` | `AfterglowScoring` | 朝霞/晚霞评分（高中云幕布 42% + 0/60/150/250 km 光路通透 36% + 大气显色 14% + 降水趋势 8%）、10 日云晴占比与日月时刻汇总、结构化报文 `buildBulletinObject` |
| `js/stargazing.js` | `AfterglowStargazing` | 拍星 10 晚预测（夜间云量 40% + Bortle 光污染 20% + 降水 15% + 月光在空干扰 13% + 250/300 hPa 急流视宁度 7% + 透明度 5%） |
| `js/lightmap.js` | `AfterglowLightMap` | 双 Leaflet 地图控制器：① 拍星光污染地图（暗色 OSM + Lorenz 2025 / NASA VIIRS 切换 + Canvas 像素采样 Bortle 1–9）；② 朝晚霞光路地图（太阳方位角扇区 + 60/150/250 km 遮挡节点 + RainViewer 降雨雷达） |
| `js/charts.js` | `AfterglowCharts` | 全部纯 SVG/HTML 图表：光路剖面 SVG、云占比迷你饼图、横向 10 日图表（竖向统一刻度温差条，按 `afterglow`/`stargazing` 模式按需显示）、24 小时逐时气象矩阵（左右物理双栏 `.mx-split` 杜绝穿模 + 日月高度曲线及升落标注） |
| `js/app.js` | (IIFE) | 全局状态 `state`、双界面切换（`霞光`/`拍星`）、搜索弹层、定位、滚轮横向滚动、主题切换与 DOM 渲染 |
| `css/styles.css` | — | CSS 变量深浅主题、通栏吸顶顶栏（`z-index: 500`，高于 Leaflet `400`，低于搜索弹层 `1000`）、桌面端（`>=1080px`）双栏 Bento 布局与手机端竖向单列布局 |
| `tests/scoring.test.mjs` | — | Node.js 自检脚本（天文、大圆距离、4 场景霞光评分、`wttr.in` 降级、月球历表、视宁度、Bortle 映射） |

## 3. 常见维护与扩展点
- **新增 Open-Meteo 逐小时字段**：
  1. 在 `js/api.js` 的 `weatherHourlyVars` 中追加字段；
  2. 同步递增 `js/config.js` 中的 `storageKeys.forecastCachePrefix`（当前 `afterglow:cache:v4:`），避免旧缓存缺少新字段。
- **调整评分权重或阈值**：
  - 朝晚霞权重与分段曲线：`js/scoring.js`（`scoreCanvas` / `scoreLightPath` / `scoreClarity` / `scorePrecipitationTrend`）；
  - 拍星权重与急流视宁度分级：`js/stargazing.js`（`evaluateSeeing` / `evaluateNight`）。
- **新增地图图层或备用气象源**：
  - 瓦片 URL 集中配置在 `js/config.js` 的 `endpoints.tiles`（需确保支持 HTTPS + `Access-Control-Allow-Origin: *`，无 API Key 水印）；
  - 备用气象源接入点在 `js/api.js` 的 `fetchCityForecast()` 降级链 `chain`。
- **气溶胶时效说明**：Open-Meteo 空气质量 API 基于 Copernicus CAMS Global，物理预报上限约 120 小时（5–6 个本地自然日），超出时效后矩阵显示 `-`，评分自动降级至能见度+湿度，属正常行为。

## 4. 验证命令
```bash
# 运行核心算法单元测试
node tests/scoring.test.mjs

# 检查全部脚本语法
for f in js/*.js; do node --check "$f"; done
```
