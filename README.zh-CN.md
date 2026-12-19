<div align="center">

<img src="./public/icon/128.png" width="72" height="72" alt="DOM2API Logo" />

# DOM2API

**点击网页上的任意元素，瞬间反查渲染它的后端 API、SSR 水合状态或 SSE 流与精确 JSONPath。**

*支持 `接口 → 页面` 反向标出 · 敏感头默认脱敏导出 · 站点隔离原地 Mock · 一键导出 MSW v2 & Playwright 测试代码*

<p>
  <strong><a href="#快速开始">快速开始</a></strong> ·
  <a href="#界面与工作流总览">界面总览</a> ·
  <a href="#核心能力">核心能力</a> ·
  <a href="#基准评测与支持边界">基准评测</a> ·
  <a href="#安全与隐私">安全与隐私</a> ·
  <a href="#技术架构">技术架构</a> ·
  <a href="./README.md">English</a>
</p>

<p>
  <a href="https://github.com/Calvin1989/dom2api/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/Calvin1989/dom2api/ci.yml?branch=main&style=flat-square&label=CI%20%28Unit%20%2B%20Eval%20%2B%20E2E%29" alt="CI" /></a>
  <a href="https://github.com/Calvin1989/dom2api/releases"><img src="https://img.shields.io/github/v/tag/Calvin1989/dom2api?style=flat-square&label=release&color=2563EB" alt="Release" /></a>
  <img src="https://img.shields.io/badge/chrome-Manifest%20V3-4285F4?style=flat-square" alt="Chrome Manifest V3" />
  <a href="#基准评测与支持边界"><img src="https://img.shields.io/badge/blind%20eval%20(26%20cases)-82.6%25%20Top--1-10B981?style=flat-square" alt="Blind Holdout 82.6% Top-1" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/github/license/Calvin1989/dom2api?style=flat-square" alt="MIT License" /></a>
</p>

<br />

<img src="./docs/assets/demo.gif" width="860" alt="DOM2API 6 步实操演示：元素溯源、反向标出、SSE 流追踪、脱敏导出、原地 Mock 与 MSW/Playwright 导出" />

</div>

---

## 界面与工作流总览

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="./docs/assets/preview-trace.png" alt="元素到接口溯源与同条上下文消歧" /><br />
      <strong>1. 页面元素 &rarr; 接口与同条数据上下文消歧</strong><br />
      <sub>点选 <code>15k-24k</code> 等格式化文本，自动命中接口、JSONPath 与同条卡片里的全部关联字段。</sub>
    </td>
    <td width="50%" valign="top">
      <img src="./docs/assets/preview-mock.png" alt="通配符原地 Mock 与琥珀色提醒" /><br />
      <strong>2. 站点隔离通配符 <code>[*]</code> 原地 Mock</strong><br />
      <sub>无需改动后端，直接批量改写列表字段、离线旁路返回、模拟弱网延迟或异常状态码，配套琥珀色防忘关提醒。</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="./docs/assets/preview-export.png" alt="一键导出 MSW v2 与 Playwright Mock 代码" />
    </td>
    <td width="50%" valign="middle">
      <h3>3. 将调试期 Mock 一键沉淀为自动化测试</h3>
      <p>把浏览器里验证过的边界用例与 Mock 规则直接导出为标准 TypeScript 代码：</p>
      <ul>
        <li><strong>MSW v2</strong>：生成包含 <code>http.*</code>、<code>HttpResponse</code>、<code>delay</code>、<code>bypass</code> 与 <code>passthrough</code> 的 <code>handlers.ts</code>。</li>
        <li><strong>Playwright</strong>：生成可直接用于 E2E 的 <code>applyDom2ApiMocks(page)</code>（基于 <code>page.route</code> / <code>route.fulfill</code>）。</li>
        <li><strong>按需内联安全改写</strong>：仅在包含 <code>[*]</code> 或索引改字段时内联防原型污染的 <code>patchJsonPath</code> 辅助函数。</li>
      </ul>
    </td>
  </tr>
</table>

---

## 核心能力

<table>
  <tr>
    <td width="50%" valign="top">
      <h4>页面 &rarr; 接口、SSE 与按值反查</h4>
      <ul>
        <li>拾取页面任意元素（<code>Alt+Shift+D</code>，按住 <code>Shift</code> 连续拾取），支持穿透 <strong>Open Shadow DOM</strong> 与 <strong>同源 <code>&lt;iframe&gt;</code></strong>。</li>
        <li>覆盖 <code>fetch</code>、<code>XHR</code>（含 <code>4xx</code>/<code>5xx</code> 非 JSON 错误页与 <code>status: 0</code> 网络异常）、<code>GraphQL</code>（<code>operationName</code>）与 <strong><code>SSE</code> 流式响应（<code>text/event-stream</code> &amp; <code>EventSource</code>）</strong>，自动聚合为可溯源的 <code>$.text</code>。</li>
        <li>自动扫描首屏水合数据：<code>__NEXT_DATA__</code>、<code>__next_f</code> RSC、<code>__NUXT_DATA__</code>、<code>__remixContext</code>、<code>__INITIAL_STATE__</code>、Vue 3 <code>window.__pinia</code> 与 <code>&lt;script data-target="*.embeddedData"&gt;</code>。</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h4>接口 &rarr; 页面反向标出</h4>
      <ul>
        <li>在接口树点击任意请求或字段，直接在页面、Open Shadow DOM 及同源 <code>&lt;iframe&gt;</code> 上框出全部渲染位置。</li>
        <li>自动将数组下标泛化为 <code>[*]</code>（如 <code>list[*]</code>），一键高亮整列或整组列表卡片。</li>
      </ul>
      <h4>默认脱敏导出 &amp; 原生中英双语</h4>
      <ul>
        <li>一键生成 TypeScript <code>interface</code> 及去除浏览器噪音头的 <code>cURL</code> / <code>fetch</code> / <code>Python requests</code>，认证头默认脱敏为 <code>&lt;REDACTED&gt;</code>。</li>
        <li>原生 Chrome <code>_locales</code> 多语言 + 一键切换 <code>EN / 中文</code>，自动识别 HTTP 200 业务失败码。</li>
      </ul>
    </td>
  </tr>
</table>

### 智能格式化还原与匹配

| 页面渲染 | 接口原值 | 自动归一化策略 |
| :--- | :--- | :--- |
| `12k` / `33.8万` / `15k-24k` | `12347` / `338412` / `15000`–`24000` | 四舍五入简写 `[rangeMin, rangeMax]` 范围匹配 & 范围连字符单位换算（`k` / `万` / `亿`） |
| `¥2,580.00` | `258000` | 剥离货币千分位并自动匹配 **分（×100）** |
| `94.6%` | `0.946` | 百分比 &harr; 小数比率自动换算 |
| `09:09` | `549` | `MM:SS` / `HH:MM:SS` 媒体时长换算（含 `±1s` 容差） |
| `<relative-time>` / `yesterday` / `2小时前` / `Mar 25` | `1796905000` / ISO 日期 | 提取 `datetime` 属性、英文月份日期与跨 UTC 日历日相对时间窗口 |
| 第 3 张卡片里的「本科」 | `$.data.list[2].degree` | 完整同级卡片字段上下文打分消歧 |

---

## 快速开始

1. **获取扩展**：前往 [Releases](https://github.com/Calvin1989/dom2api/releases) 下载 `dom2api-*-chrome.zip` 解压 — **或**从源码构建（需 `Node >= 20` 与 `pnpm`）：
   ```bash
   git clone https://github.com/Calvin1989/dom2api.git && cd dom2api
   pnpm install && pnpm build
   ```
2. **加载到 Chrome**：打开 `chrome://extensions/` → 开启右上角 **开发者模式** → **加载已解压的扩展程序** → 选择解压目录（或 `.output/chrome-mv3`）。
3. **30 秒本地演练台**：运行 `pnpm demo` 并访问 `http://127.0.0.1:4173`，本地体验格式化溯源、Open Shadow DOM 拾取、SSE 流式追踪、同源 `<iframe>` 与离线 Mock。

> **快捷键**：`Alt+Shift+D` 开关选取 · `Shift+点击` 连续选取 · `Esc` 退出 · Mock 路径 `[*]` 批量改列表

---

## 基准评测与支持边界

### 持续质量验证与匹配评测

| 检查项 | 命令 | 实测结果 |
| :--- | :--- | :--- |
| 类型检查 | `pnpm typecheck` | 通过（`tsc --noEmit` 严格模式） |
| 单元测试与覆盖率 | `pnpm test:coverage` | **13 个测试文件共 71 条用例**全部通过 · `src/core/` 行覆盖率 **88.18%**、函数覆盖率 **96.29%** |
| 回归基准集 | `pnpm eval` | `eval/dataset.ts` · **52 例**（47 正 + 5 负）· `47/47 (100.0%)` Top-1 · `0/5` 误报 *（防已知模式退化）* |
| **冻结盲测集（未调参）** | `pnpm eval` | `eval/holdout.ts` · **26 例真实陌生站点**（`crates.io`、`hn.algolia.com`、`modrinth.com`）· **Top-1 `19/23 (82.6%)`** · **Top-3 `20/23 (87.0%)`** · MRR `0.8478` · **误报 `0/3`** |
| 真实浏览器扩展 E2E | `pnpm test:e2e` | **15 条 Playwright MV3 用例**全绿 |

> **盲测集公开的 4 个失败案例**：SPDX 表达式拆分短词（`"MIT"` vs `"MIT OR Apache-2.0"`）、格式化登录名误碰撞 `name`（`"serde-rs/publish"`）、`slug` 与 `title` 归一化同分排序（Top-3 第 2 位）、搜索接口未返回的组织别名（`"CaffeineMC"`）。完整明细见 **[docs/BENCHMARKS.md](./docs/BENCHMARKS.md)**。

### 宿主页面开销实测（`pnpm perf`，侧边栏关闭常驻态）

| 压测场景 | 长任务 (`>50ms`) | TBT 增量 | JS Heap 增量（GC 后） | Script Duration 增量 |
| :--- | :---: | ---: | ---: | ---: |
| **合成重型 SPA**（`3,011` 节点、30 接口 ~613 KB、82 KB SSR、iframe） | `0 → 0` | `0.0 ms` | **`+1.75 MB`** *（优化前 `+11.72 MB`，**`-85.1%`**）* | **`+42.5 ms`** *（优化前 `+205.8 ms`，**`-79.3%`**）* |
| **真实公网站点**（`crates.io/crates/serde`，3 轮中位数） | `0 → 0` | `0.0 ms` | `+0.54 MB` | `+13.3 ms` |

通过 `ApiIndex` 惰性建索引显著压低重型页常驻开销（同时 `fallbackMatchCache` 将 3,011 节点反向标出最坏耗时从 `2419.9 ms → 320.6 ms`）。完整 Before &rarr; After 对比表见 **[docs/BENCHMARKS.md](./docs/BENCHMARKS.md)**。

### 捕获支持矩阵

| 能力 | 状态 | 说明 |
| :--- | :---: | :--- |
| `window.fetch` 与 `XMLHttpRequest` | ✅ 支持 | 捕获 JSON、GraphQL（含批量操作）、HTTP `4xx`/`5xx` 错误页及 `status: 0` 网络异常 |
| 流式 `SSE`（`text/event-stream` & `EventSource`） | ✅ 支持 | 基于 `response.body.tee()` 无损分流解析 OpenAI、Anthropic、Gemini 与通用流块，拼接为 `$.text` |
| 首屏 SSR / 水合状态 | ✅ 支持 | `__NEXT_DATA__`、`__next_f` RSC、`__NUXT_DATA__`、`__remixContext`、`__INITIAL_STATE__`、`window.__pinia`、`data-target="*.embeddedData"` |
| Open Shadow DOM 与同源 `<iframe>` | ✅ 支持 | 支持跨帧请求捕获、元素拾取、视口坐标换算高亮与反向标出 |
| 跨域 `<iframe>`、Closed Shadow DOM、`WebSocket` | ❌ 暂缓 | 保持克制范围，等待真实用户 Issue 再决定是否投入 |

---

## 安全与隐私

- **100% 本地运行**：无遥测、不连接第三方服务器。
- **权限最小化**：仅申请 `sidePanel` 与 `storage`（外加调试页面的 `<all_urls>` 内容脚本），**已移除高危 `tabs` 权限**，不读取浏览历史。
- **信任边界与默认脱敏**：隔离世界对来自 MAIN 世界的 `postMessage` 做完整 Schema 校验并拦截原型污染键；全局 Mock 规则不落盘宿主 `localStorage`；认证头默认脱敏。详见 [SECURITY.md](./SECURITY.md) 与 [PRIVACY.md](./PRIVACY.md)。

---

<h2 id="技术架构">技术架构</h2>

<details>
<summary>Manifest V3 双世界架构图与本地开发命令</summary>

```mermaid
flowchart LR
  subgraph HostPage["宿主网页标签页（主文档 + 同源 iframe）"]
    MAIN["MAIN 世界拦截脚本\n(Hook fetch/XHR/EventSource + SSE tee + SSR/Pinia 扫描)"]
    CONTENT["隔离世界 Content Script\n(消息校验 + ApiIndex + 跨帧/Shadow DOM 拾取)"]
  end

  subgraph Extension["Chrome 扩展运行时"]
    SW["Background Service Worker\n(角标计数 + Alt+Shift+D)"]
    PANEL["React 19 侧边栏\n(查来源 / 接口树 / Mock / MSW&PW 导出 / 中英双语)"]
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
pnpm eval           # 运行 52 样本匹配准确率基准评测（Top-1 / Top-3 / MRR）
pnpm build          # 构建 Chrome MV3 产物到 .output/chrome-mv3
pnpm test:e2e       # 运行 Playwright 真实扩展 E2E（15 tests）
pnpm zip            # 打包发行压缩包到 .output/dom2api-*-chrome.zip
```

</details>

---

[MIT License](./LICENSE)
