# 霞光（Afterglow）

纯前端静态网页：朝霞/晚霞概率预测 + 光污染地图与拍星预测。

## 快速运行
- 本地直接双击 `index.html`，或启动静态服务（如 `python -m http.server 8080`）
- 算法自检：`node tests/scoring.test.mjs`
- 部署：在 GitHub 仓库 **Settings → Pages** 选择 `Deploy from a branch` → `main` / `/ (root)` 即可免费托管

## 维护交接
面向后续开发与 AI Agent 的架构说明、扩展点与约束详见 [AGENTS.md](./AGENTS.md)。
