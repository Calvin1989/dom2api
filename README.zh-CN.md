<div align="center">

<img src="./public/icon/128.png" width="76" height="76" alt="DOM2API Logo" />

# DOM2API

**点一下网页上的任意元素，直接反查它来自哪个后端接口与精确 JSONPath。**

*支持 `接口 → 页面` 反向标出、TypeScript 类型推导与站点隔离原地 Mock。*

<p>
  <strong><a href="#快速开始">快速开始</a></strong> ·
  <a href="#核心功能">核心功能</a> ·
  <a href="#隐私与权限">隐私与权限</a> ·
  <a href="#技术架构">技术架构</a> ·
  <a href="./README.md">English</a>
</p>

<p>
  <a href="https://github.com/Calvin1989/dom2api/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/Calvin1989/dom2api/ci.yml?branch=main&label=tests" alt="tests" /></a>
  <a href="https://github.com/Calvin1989/dom2api/releases"><img src="https://img.shields.io/github/v/tag/Calvin1989/dom2api?label=version&color=2563EB" alt="version" /></a>
  <img src="https://img.shields.io/badge/chrome-Manifest%20V3-4285F4" alt="Chrome Manifest V3" />
  <a href="./LICENSE"><img src="https://img.shields.io/github/license/Calvin1989/dom2api" alt="MIT License" /></a>
</p>

</div>

---

## 核心功能

- **页面 → 接口溯源 & 按值直查**：选取网页元素（`Alt+Shift+D`，按住 `Shift` 连续拾取），或直接在顶部输入数值/ID（适合 Canvas 图表、Tooltip、日志值），自动定位 `fetch`、`XHR`、`GraphQL`（`operationName`）或首屏 SSR 数据（`__NEXT_DATA__`、`__INITIAL_STATE__` 等）与精确 `JSONPath`。
- **接口 → 页面反向标出**：一键在网页上框出整个接口或单个字段渲染的全部节点（数组按 `[*]` 泛化，一次标出列表全部行）。
- **字段树、假 200 报错识别与代码导出**：可点击的 JSON 树；自动标记 HTTP 200 里的业务失败码；生成去除浏览器噪音头的 `cURL` / `fetch` / `Python requests` 与推导 TypeScript `interface`。
- **站点隔离原地 Mock**：支持改字段（含 `[*]` 批量改列表）、改整包响应、延迟/状态码覆盖（`200–599`）以及 `fetch`/`XHR` 离线旁路直返，配套总开关与琥珀色角标防忘关。

| 页面渲染 | 接口原值 | 自动归一化策略 |
| :--- | :--- | :--- |
| `15k-24k` | `15000` / `24000` | 区分范围连字符与负号，换算 `k` / `万` / `亿` |
| `¥2,580.00` | `258000` | 剥离货币千分位并自动匹配 **分（×100）** |
| `94.6%` | `0.946` | 百分比 ↔ 小数比率自动换算 |
| `2小时前` / `3 days ago` | `1796905000` | 相对时间窗口 ↔ 时间戳与 ISO 日期 |
| 第 3 张卡片里的「本科」 | `$.data.list[2].degree` | 利用同卡片相邻字段上下文打分消歧 |

---

## 快速开始

1. 前往 [Releases](https://github.com/Calvin1989/dom2api/releases) 下载 `dom2api-1.0.0-chrome.zip` 解压 — **或**从源码构建（需 `Node >= 20` 与 `pnpm`）：
   ```bash
   git clone https://github.com/Calvin1989/dom2api.git && cd dom2api
   pnpm install && pnpm build
   ```
2. Chrome 打开 `chrome://extensions/` → 开启右上角 **开发者模式** → **加载已解压的扩展程序** → 选择解压目录（或 `.output/chrome-mv3`）。
3. **内置 30 秒演练台**：运行 `pnpm demo` 并访问 `http://127.0.0.1:4173`，即可本地体验格式换算溯源、反向标出与离线 Mock。

> **快捷键**：`Alt+Shift+D` 开关选取 · `Shift+点击` 连续选取 · `Esc` 退出 · Mock 路径 `[*]` 批量改列表

---

## 隐私与权限

100% 本地运行，无遥测、不连接第三方服务器。申请 `sidePanel`（侧边栏工作台）、`storage`（本地保存 Mock 规则与偏好）、`tabs`（连接当前页并按需刷新），以及按 `window.location.origin` 严格隔离规则的网页内容脚本权限。

---

<h2 id="技术架构">技术架构</h2>

<details>
<summary>Manifest V3 双世界架构图与本地开发命令</summary>

```mermaid
flowchart LR
  subgraph HostPage["宿主网页标签页"]
    MAIN["MAIN 世界拦截脚本\n(Hook fetch/XHR + SSR 扫描 + localStorage 缓存)"]
    CONTENT["隔离世界 Content Script\n(ApiIndex + Shadow DOM 遮罩层)"]
  end

  subgraph Extension["Chrome 扩展运行时"]
    SW["Background Service Worker\n(角标计数 + Alt+Shift+D)"]
    PANEL["React 19 侧边栏\n(查来源 / 接口树 / Mock / 代码导出)"]
  end

  MAIN -- "postMessage 双向握手" --> CONTENT
  CONTENT -- "按站点过滤后的 Mock 规则" --> MAIN
  CONTENT <-- "runtime.Port & sendMessage" --> PANEL
  CONTENT -- "角标更新" --> SW
```

```bash
pnpm dev        # 启动 WXT 开发热更新
pnpm test       # 运行 Vitest 单元测试（40 tests）
pnpm typecheck  # tsc --noEmit 类型检查
pnpm build      # 构建 Chrome MV3 产物到 .output/chrome-mv3
pnpm zip        # 打包发行压缩包到 .output/dom2api-1.0.0-chrome.zip
```

</details>

---

[MIT License](./LICENSE)
