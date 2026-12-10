<div align="center">

<img src="./public/icon/128.png" width="76" height="76" alt="DOM2API Logo" />

# DOM2API

**点一下网页上的任意元素，直接反查它来自哪个后端接口与精确 JSONPath。**

*集「页面 ↔ 接口」双向溯源、TypeScript 类型推导与站点隔离原地 Mock 于一体的 Chrome 开发者工具。*

<p>
  <a href="./README.md">English</a> · <strong>简体中文</strong>
</p>

<p>
  <img src="https://img.shields.io/badge/Chrome-Manifest%20V3-2563EB?style=flat-square&logo=googlechrome&logoColor=white" alt="Chrome Manifest V3" />
  <a href="https://github.com/Calvin1989/dom2api/releases/tag/v1.0.0"><img src="https://img.shields.io/badge/release-v1.0.0-059669?style=flat-square" alt="Release v1.0.0" /></a>
  <img src="https://img.shields.io/badge/TypeScript-Strict-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/React-19-149ECA?style=flat-square&logo=react&logoColor=white" alt="React 19" />
  <img src="https://img.shields.io/badge/Vitest-40%20passing-6E9F18?style=flat-square&logo=vitest&logoColor=white" alt="Vitest 40 passing" />
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-4B5563?style=flat-square" alt="MIT License" /></a>
</p>

<p>
  <a href="#为什么做-dom2api">核心痛点</a> ·
  <a href="#核心能力">核心能力</a> ·
  <a href="#技术架构">技术架构</a> ·
  <a href="#快速开始">快速开始</a> ·
  <a href="#权限与隐私说明">权限与隐私</a>
</p>

</div>

---

## 为什么做 DOM2API？

现代前端在把数据画到屏幕前做了大量格式化与拆拼。在 Chrome DevTools 的 Network 里靠 `Ctrl+F` 肉眼找“这个数字是哪个接口吐出来的”，往往非常低效：

| 常见调试痛点 | 传统 DevTools Network | DOM2API |
| :--- | :--- | :--- |
| **前端做过格式换算**<br/>(`15k-24k`、`¥2,580.00`、`94.6%`、`2小时前`) | 直接搜索文字根本搜不到——接口原值可能是 `15000`、`258000`、小数 `0.946` 或时间戳。 | 自动完成简写、千分位、分/元换算、百分比与相对时间归一化，直接对上原始字段。 |
| **列表卡片里有重复字段值**<br/>（比如 10 张卡片都写着「本科」） | 即使搜到字符串，也不知道当前点的是 `list[0]` 还是 `list[7]`。 | **同卡片上下文消歧**：结合同一张 DOM 卡片的相邻字段打分，精准锁定 `$.data.list[2].degree`。 |
| **SSR 水合首屏 & 共用 `/graphql`** | 首屏数据藏在 `<script id="__NEXT_DATA__">` 或全局变量里；GraphQL 所有请求全发往同一个 URL。 | 自动扫描 SSR 水合数据块，并解析 GraphQL 操作名（支持命名/匿名/批处理请求）。 |
| **本地测空态、超长文案、慢网与报错** | 需要改后端代码、另起 Mock 服务，或每次手动拦截重写。 | 选中字段一键生成 **站点隔离 Mock 规则**（改字段 / `[*]` 批量改 / 整包替换 / 离线直返 / 延迟与状态码）。 |

---

## 智能值归一化引擎

核心倒排索引引擎（[`normalizer.ts`](./src/core/normalizer.ts) 与 [`indexer.ts`](./src/core/indexer.ts)）在本地完成以下值域对齐：

| 页面渲染内容（DOM） | 接口 JSON 原值 | 匹配策略 |
| :--- | :--- | :--- |
| `15k-24k` / `1.5万` | `15000` / `24000` | 区分范围连字符与负号，换算 `k` / `万` / `w` / `亿` 量级 |
| `¥2,580.00` / `$12.50` | `258000` / `1250` | 剥离货币符号与千分位，自动尝试 **分（×100）** 换算 |
| `94.6%` | `0.946` | 百分比 ↔ 小数比率双向识别 |
| `2小时前` / `3 days ago` | `1796905000` / ISO 时间串 | 相对时间窗口 ↔ 秒/毫秒级时间戳与 ISO 日期匹配 |
| `https://cdn.example.com/a.png?w=64` | `/a.png` 或完整 URL | 忽略 query 参数的 URL 与路径归一化（匹配 `img.src` / `a.href`） |
| `杭州 · 15k-24k · 本科` | `"杭州"`, `15000`, `"本科"` | 复合分隔符拆词 + 同条数据相邻字段上下文加权消歧 |

---

## 核心能力

### 1. 查来源（页面 → 接口）与「按值直查」
* **网页吸管拾取（`Alt+Shift+D`）**：悬停显示平滑跟随高亮框，点击任意可见元素即可定位所属请求、精确 `JSONPath`、接口原值以及匹配依据说明。按住 `Shift` 可连续选取多个元素。
* **按值直查（顶部吸顶搜索栏）**：遇到 `<canvas>` 图表数字、鼠标移走就消失的 Tooltip，或者从控制台/日志里复制来的 ID 时，无需点击页面元素，直接输入即可用同一套归一化索引反查来源接口。
* **完整数据源覆盖**：同时拦截 `fetch`（含 `Request` 对象）、`XMLHttpRequest`、GraphQL 操作与首屏内嵌 SSR 数据（`__NEXT_DATA__`、`__NUXT_DATA__`、`js-initialData`、`application/ld+json`、`window.__INITIAL_STATE__` 等）。

### 2. 反向标出（接口 → 页面）
* 在溯源结果或 JSON 字段树里点一下 **页面标出**，直接在网页上框出该接口或该字段渲染出的全部 DOM 节点（数组下标自动按 `[*]` 泛化，点第 0 项即可一次标出列表全部卡片的对应字段）。

### 3. 可交互字段树、业务失败识别与代码导出
* **识别假 200 业务失败**：自动识别 HTTP 状态码为 `200` 但业务 `code` / `errcode` 非零或 `success: false` 的隐性报错请求，并在接口列表中醒目标红筛选。
* **可点字段树**：在接口详情中点击任意 JSON 叶子节点，即可复制 `JSONPath`、在页面上标出或直接生成 Mock。
* **代码与 TypeScript 类型导出**：一键生成干净的 `cURL`、`TypeScript fetch` 与 `Python requests` 代码（自动剥离 `Cookie`、`User-Agent`、`sec-ch-ua*` 等浏览器噪音头），并根据真实响应（含多元素数组缺字段合并）推导 TypeScript `interface`。

### 4. 站点隔离的原地 Mock
* **三种改写模式**：按 `JSONPath` 改单个字段（支持 `[*]` 批量改列表每一项）、以真实响应为底稿 **整包替换 JSON**、或仅注入 **慢网延迟与 HTTP 状态码（200–599）**。
* **跳过真实网络，本地直接返回**：接口未联调好或服务端报错时，`fetch` 与 `XHR` 均可本地直接秒回并正常响应 `abort` / `AbortSignal`。
* **防忘关与安全隔离**：规则默认绑定当前站点 Origin（仅将该站点规则同步至页面），支持规则导入导出、单条命中次数统计、总开关一键暂停，以及开启 Mock 时图标自动变为 **琥珀色** 提醒。

---

## 技术架构

为确保从 `document_start` 起无遗漏抓包并严格隔离扩展权限，项目采用 Manifest V3 双上下文协同架构：

```mermaid
flowchart LR
  subgraph HostPage["宿主网页标签页"]
    MAIN["MAIN 世界拦截脚本\n(Hook fetch/XHR + SSR 扫描 + localStorage 缓存)"]
    CONTENT["隔离世界 Content Script\n(ApiIndex 索引 + Shadow DOM 遮罩层)"]
  end

  subgraph Extension["Chrome 扩展运行时"]
    SW["Background Service Worker\n(扩展角标 + Alt+Shift+D 快捷键)"]
    PANEL["React 19 侧边栏工作台\n(查来源 / 接口树 / Mock / 代码导出)"]
  end

  MAIN -- "window.postMessage\n(双向就绪握手 + 环形缓冲)" --> CONTENT
  CONTENT -- "DOM2API_SYNC_MOCKS\n(仅同步当前站点规则)" --> MAIN
  CONTENT <-- "runtime.Port & sendMessage" --> PANEL
  CONTENT -- "API_COUNT_UPDATE" --> SW
```

* **双向握手零丢包**：利用 `DOM2API_MAIN_READY` / `DOM2API_CONTENT_READY` 双向确认 + 100 条环形队列，解决 `MAIN` 与隔离世界在 `document_start` 启动先后不确定的问题。
* **首屏同步 Mock 无闪烁**：已启用的站点规则会镜像一份到当前站点 `localStorage`，在异步读取 `chrome.storage.local` 完成前即可同步命中首屏请求。

---

## 快速开始

### 方式一：直接加载发行包（推荐试用）
1. 前往 [GitHub Releases](https://github.com/Calvin1989/dom2api/releases) 下载 `dom2api-1.0.0-chrome.zip` 并解压。
2. Chrome 地址栏打开 `chrome://extensions/`。
3. 打开右上角 **开发者模式** → 点击 **加载已解压的扩展程序** → 选择解压出来的文件夹。
4. 点击浏览器右上角 **DOM2API** 图标（或按 `Alt+Shift+D`）打开侧边栏即可使用。

### 方式二：本地源码构建
环境要求：**Node.js >= 20**、**pnpm**：

```bash
git clone https://github.com/Calvin1989/dom2api.git
cd dom2api
pnpm install
pnpm build
```

之后在 `chrome://extensions/` 加载项目生成的 `.output/chrome-mv3` 目录即可。

### 内置演练台（30 秒完整验证全部功能）

项目自带零依赖演示站，不依赖任何外部网站即可跑通全流程：

```bash
pnpm demo
# Chrome 打开 http://127.0.0.1:4173
```

1. **体验溯源**：点「选取网页元素」，依次点击页面上的 `15k-24k`、`¥2,580.00`、`94.6%`、`2小时前`、SSR 横幅、GraphQL 标签，以及第 3 张卡片的 `本科`（验证同卡片上下文消歧）。
2. **体验反向标出**：在溯源结果中点「页面标出」，三张卡片的对应字段会同时被框出。
3. **体验离线 Mock**：切到「接口」打开 `/api/jobs` → 「改响应」→ 把 `list` 改为 `[]` 并勾选「跳过真实网络请求，本地直接返回」→ 保存并刷新页面，服务端不会收到请求，页面渲染空状态。

### 快捷键与小技巧

| 快捷键 / 语法 | 作用 |
| :--- | :--- |
| `Alt + Shift + D` | 打开侧边栏并开启 / 关闭页面元素选取 |
| `Shift + 点击` | 选取元素后保持吸管开启，方便连续排查多个字段 |
| `Esc` | 退出元素选取状态，或关闭代码导出弹窗 |
| `[*]`（Mock JSONPath） | 批量修改数组里每一项，例如 `$.data.list[*].degree` |

---

## 权限与隐私说明

DOM2API **完全在本地运行**：无任何遥测埋点、不请求任何第三方服务器、不上传页面与接口数据。

| 权限 | 用途说明 |
| :--- | :--- |
| `sidePanel` | 在浏览器右侧提供不遮挡网页内容的调试侧边栏。 |
| `storage` | 通过 `chrome.storage.local` 在本地持久化 Mock 规则、主题与全局开关状态。 |
| `tabs` | 获取当前活动标签页以建立通信端口，及响应用户手动点击的页面刷新操作。 |
| `<all_urls>` 内容脚本 | 在调试网页的 `MAIN` 世界采集 `fetch`/`XHR`/SSR 数据，并在 Shadow DOM 中绘制拾取与反向框选遮罩。桥接前会按当前页面的 `origin` 严格过滤 Mock 规则。 |

---

## 项目结构与开发命令

```text
dom2api/
├── src/core/                  # 纯 TypeScript 核心引擎（框架无关，全量单测覆盖）
│   ├── types.ts               # 数据结构与跨上下文桥接协议
│   ├── normalizer.ts          # 文本、千分位/简写数字、金额分值、相对时间、URL 归一化
│   ├── graphql.ts             # GraphQL operationName / 匿名查询 / 批处理提取
│   ├── ssrScanner.ts          # SSR 水合脚本与全局状态安全扫描（防循环引用与 DOM 克隆异常）
│   ├── indexer.ts             # JSON 展平、倒排索引、按值直查与同卡片上下文消歧
│   ├── businessStatus.ts      # HTTP 200 响应里的业务失败码识别
│   ├── reverseHighlight.ts    # JSONPath 通配符匹配与页面可见 DOM 反向标出
│   ├── mockEngine.ts          # 站点隔离、JSONPath Patch、离线旁路、延迟注入与状态码覆盖
│   ├── codegen.ts             # cURL / TypeScript fetch / Python requests 生成器
│   └── tsTypeGen.ts           # 基于实时 JSON 响应的 TypeScript interface 推导器
├── entrypoints/
│   ├── interceptor.content.ts # MAIN 世界拦截 Fetch/XHR、SSR 扫描与 Mock 执行
│   ├── content.ts             # 隔离世界索引维护、GPU 合成动画遮罩与通信枢纽
│   ├── background.ts          # MV3 Service Worker（侧边栏行为、角标计数、快捷键）
│   └── sidepanel/             # React 19 + Tailwind CSS v4 侧边栏工作台
├── tests/                     # 9 组 Vitest 单元测试（40 个测试用例）
└── demo/                      # 本地 Node 演示服务与测试接口
```

```bash
pnpm dev        # 启动 WXT 开发热更新模式
pnpm test       # 运行全套 Vitest 核心引擎单元测试（40 tests）
pnpm typecheck  # 严格 TypeScript 类型检查（tsc --noEmit）
pnpm build      # 构建 Chrome MV3 产物到 .output/chrome-mv3
pnpm zip        # 打包发行压缩包到 .output/dom2api-1.0.0-chrome.zip
```

---

## License

基于 [MIT License](./LICENSE) 开源。
