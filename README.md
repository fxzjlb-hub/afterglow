# 霞光（Afterglow）

纯前端静态网页：朝霞/晚霞概率预测 + 光污染地图与拍星预测。

## 快速运行
- 本地直接双击 `index.html`，或启动静态服务（如 `python -m http.server 8080`）
- 算法自检：`node tests/scoring.test.mjs`
- 部署：在 GitHub 仓库 **Settings → Pages** 选择 `Deploy from a branch` → `main` / `/ (root)` 即可免费托管

## 国内网络加速
- 已内置本地 Leaflet 引擎、中国区 `z=3..6` 光污染切片、130+ 中国城市离线词库、两阶段瘦身渐进请求与 SWR 缓存
- 可选边缘反代：将 [proxy/worker.js](./proxy/worker.js) 部署至 Cloudflare Workers（绑自有域名）或 EdgeOne，并在 `js/config.js` 填入 `apiProxyBase`（或地址栏附加 `?proxy=https://你的域名`）即可全局加速

## 维护交接
面向后续开发与 AI Agent 的架构说明、扩展点与约束详见 [AGENTS.md](./AGENTS.md)。
