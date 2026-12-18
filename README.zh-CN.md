<div align="center">

<img src="./public/icon/128.png" width="76" height="76" alt="DOM2API Logo" />

# DOM2API

**点一下网页上的任意元素，直接反查它来自哪个后端接口与精确 JSONPath。**

*支持 `接口 → 页面` 反向标出、Open Shadow DOM 穿透、脱敏代码导出与站点隔离原地 Mock。*

<p>
  <strong><a href="#快速开始">快速开始</a></strong> ·
  <a href="#核心功能">核心功能</a> ·
  <a href="#基准评测与测试验证">基准评测</a> ·
  <a href="#安全与隐私">安全与隐私</a> ·
  <a href="#技术架构">技术架构</a> ·
  <a href="./README.md">English</a>
</p>

<p>
  <a href="https://github.com/Calvin1989/dom2api/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/Calvin1989/dom2api/ci.yml?branch=main&label=CI%20%28Unit%20%2B%20Eval%20%2B%20E2E%29" alt="CI" /></a>
  <a href="https://github.com/Calvin1989/dom2api/releases"><img src="https://img.shields.io/github/v/tag/Calvin1989/dom2api?label=version&color=2563EB" alt="version" /></a>
  <img src="https://img.shields.io/badge/chrome-Manifest%20V3-4285F4" alt="Chrome Manifest V3" />
  <img src="https://img.shields.io/badge/i18n-EN%20%7C%20%E4%B8%AD%E6%96%87-0EA5E9" alt="Bilingual EN | ZH" />
  <a href="./LICENSE"><img src="https://img.shields.io/github/license/Calvin1989/dom2api" alt="MIT License" /></a>
</p>

<br />

<img src="./docs/assets/demo.gif" width="820" alt="DOM2API 实时演示：元素溯源、反向标出、脱敏代码导出与原地 Mock" />

</div>

---

## 核心功能

- **页面 → 接口溯源 & 按值直查**：选取网页元素（`Alt+Shift+D`，按住 `Shift` 连续拾取）——支持穿透 **Open Shadow DOM** 与 **同源 `<iframe>` 子页面**——或直接在顶部输入数值/ID（适合 Canvas 图表、Tooltip）。可定位 `fetch`、`XHR`（含 HTTP `4xx`/`5xx` 非 JSON 错误页与 `status: 0` 网络异常）、`GraphQL`（`operationName`）、**`SSE` 流式响应（`text/event-stream` 与 `EventSource`，自动提取 OpenAI/Anthropic/Gemini/通用增量拼接为 `$.text`）**及首屏 SSR 数据（`__NEXT_DATA__`、Next.js App Router `__next_f` RSC、`__NUXT_DATA__`、`__remixContext`、`__INITIAL_STATE__`、`window.__pinia` 以及 `<script data-target="*.embeddedData">`）。
- **接口 → 页面反向标出**：一键在网页（含 Open Shadow DOM 与同源 `<iframe>`）上框出整个接口或单个字段渲染的全部节点（数组按 `[*]` 泛化，一次标出列表全部行）。
- **字段树、假 200 识别与默认脱敏导出**：可点击的 JSON 树；自动标记 HTTP 200 里的业务失败码；生成 TypeScript `interface` 及去除浏览器噪音头的 `cURL` / `fetch` / `Python requests`，其中 `Authorization`、`X-API-Key` 等认证头默认脱敏为 `<REDACTED>`（需显式勾选才导出明文）。
- **站点隔离原地 Mock & 测试代码导出**：支持改字段（含 `[*]` 批量改列表）、改整包响应、发包前延迟/状态码覆盖（`200–599`）以及 `fetch`/`XHR` 离线旁路直返（配套总开关与琥珀色角标防忘关），并支持**一键将 Mock 规则导出为 MSW v2（`http.*`）或 Playwright（`page.route()`）测试代码**。
- **原生中英双语（`EN` / `中文`）**：配置 Chrome `_locales` 多语言清单并在侧边栏右上角支持一键实时切换。

| 页面渲染 | 接口原值 | 自动归一化策略 |
| :--- | :--- | :--- |
| `12k` / `33.8万` / `15k-24k` | `12347` / `338412` / `15000`–`24000` | 四舍五入简写 `[rangeMin, rangeMax]` 范围匹配 & 范围连字符单位换算（`k`/`万`/`亿`） |
| `¥2,580.00` | `258000` | 剥离货币千分位并自动匹配 **分（×100）** |
| `94.6%` | `0.946` | 百分比 ↔ 小数比率自动换算 |
| `09:09` | `549` | `MM:SS` / `HH:MM:SS` 媒体时长换算（含 `±1s` 容差） |
| `<relative-time>` / `yesterday` / `2小时前` / `Mar 25` | `1796905000` / ISO 日期 | 提取 `datetime` 属性、英文月份日期与跨 UTC 日历日相对时间窗口 |
| 第 3 张卡片里的「本科」 | `$.data.list[2].degree` | 完整同级卡片字段上下文打分消歧 |

<details>
<summary>界面截图：元素溯源与通配符原地 Mock</summary>

<p align="center">
  <img src="./docs/assets/preview-trace.png" width="820" alt="DOM2API 溯源结果截图" /><br/>
  <img src="./docs/assets/preview-mock.png" width="820" alt="DOM2API 原地 Mock 截图" />
</p>

</details>

---

## 快速开始

1. 前往 [Releases](https://github.com/Calvin1989/dom2api/releases) 下载 `dom2api-*-chrome.zip` 解压 — **或**从源码构建（需 `Node >= 20` 与 `pnpm`）：
   ```bash
   git clone https://github.com/Calvin1989/dom2api.git && cd dom2api
   pnpm install && pnpm build
   ```
2. Chrome 打开 `chrome://extensions/` → 开启右上角 **开发者模式** → **加载已解压的扩展程序** → 选择解压目录（或 `.output/chrome-mv3`）。
3. **内置 30 秒演练台**：运行 `pnpm demo` 并访问 `http://127.0.0.1:4173`，即可本地体验格式换算溯源、Open Shadow DOM 拾取、反向标出与离线 Mock。

> **快捷键**：`Alt+Shift+D` 开关选取 · `Shift+点击` 连续选取 · `Esc` 退出 · Mock 路径 `[*]` 批量改列表

---

## 基准评测与测试验证

- **单元测试与覆盖率（`pnpm test:coverage`）**：**13 个测试文件共 69 条用例**全部通过，`src/core/` 行覆盖率 **88.2%**、函数覆盖率 **96.15%**。
- **匹配准确率评测基准（`pnpm eval`）**：在 **52 条真实场景脱敏样本**（覆盖真实站点正样本 47 条 + 静态/正文误匹配负对照 5 条）上实测：
  - **Top-1 准确率**：`47/47 (100.0%)` · **Top-3 准确率**：`47/47 (100.0%)` · **MRR**：`1.0000`
  - **负样本误报**：`0/5`
  - **平均查询延迟**：`0.26ms`（P95 `0.96ms`）
- **Playwright 真实扩展 E2E（`pnpm test:e2e`）**：**15 条端到端用例**直接在 Chromium 中加载 `.output/chrome-mv3` 运行（覆盖首屏抓包、格式化拾取、`Shift+点击`、Shadow DOM 与同源 `<iframe>` 穿透/高亮、`[*]` 与离线 `bypassNetwork` Mock、MSW/Playwright Mock 导出、SSE 流式溯源、502/网络 `ERR` 捕获、XHR 实例复用安全、畸形桥接消息校验、敏感头脱敏以及中英双语切换）。

### 当前支持边界

- **支持**：同文档及**同源 `<iframe>`** `window.fetch`、`XMLHttpRequest`、GraphQL（含批量操作）、**`SSE`（`text/event-stream` 与 `EventSource`）**、SSR/RSC/Pinia 水合数据、**Open Shadow DOM**。
- **暂不支持**：跨域 `<iframe>`、Closed Shadow DOM 与 `WebSocket`。

---

## 安全与隐私

- **100% 本地运行**：无遥测、不连接第三方服务器。
- **权限最小化**：仅申请 `sidePanel` 与 `storage` 权限（外加调试页面的 `<all_urls>` 内容脚本），**已移除高危 `tabs` 权限**，不读取浏览历史。
- **信任边界与默认脱敏**：隔离世界对来自 MAIN 世界的 `postMessage` 做完整 Schema 校验并拦截原型污染键；全局 Mock 规则不落盘宿主 `localStorage`；请求详情与代码导出默认隐藏/脱敏认证头。详见 [SECURITY.md](./SECURITY.md) 与 [PRIVACY.md](./PRIVACY.md)。

---

<h2 id="技术架构">技术架构</h2>

<details>
<summary>Manifest V3 双世界架构图与本地开发命令</summary>

```mermaid
flowchart LR
  subgraph HostPage["宿主网页标签页"]
    MAIN["MAIN 世界拦截脚本\n(Hook fetch/XHR + SSR/RSC 扫描 + 站点级缓存)"]
    CONTENT["隔离世界 Content Script\n(消息校验 + ApiIndex + Open Shadow DOM 拾取)"]
  end

  subgraph Extension["Chrome 扩展运行时"]
    SW["Background Service Worker\n(角标计数 + Alt+Shift+D)"]
    PANEL["React 19 侧边栏\n(查来源 / 接口树 / Mock / 脱敏导出 / 中英双语)"]
  end

  MAIN -- "origin 校验 postMessage" --> CONTENT
  CONTENT -- "按站点过滤后的 Mock 规则" --> MAIN
  CONTENT <-- "runtime.Port & sendMessage" --> PANEL
  CONTENT -- "角标更新" --> SW
```

```bash
pnpm dev            # 启动 WXT 开发热更新
pnpm typecheck      # tsc --noEmit 类型检查
pnpm test:coverage  # 运行 Vitest 单元测试与覆盖率门槛检查
pnpm eval           # 运行匹配准确率基准评测（Top-1 / Top-3 / MRR）
pnpm build          # 构建 Chrome MV3 产物到 .output/chrome-mv3
pnpm test:e2e       # 运行 Playwright 真实扩展 E2E（15 tests）
pnpm zip            # 打包发行压缩包到 .output/dom2api-*-chrome.zip
```

</details>

---

[MIT License](./LICENSE)
