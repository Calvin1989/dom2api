# DOM2API — 网页元素接口溯源器

点一下网页上的任意元素，瞬间反查出返回它的**后端 API（Fetch / XHR / GraphQL）或首屏 SSR 数据**与精确 **JSONPath**；支持**反向框选同源元素**、**导出请求代码与 TypeScript 类型**，以及**按站点隔离的原地 Mock**。

---

## 能做什么

1. **查来源（页面 → 接口）**
   点「选取网页元素」（或按 `Alt+Shift+D`），再点页面上的文字、数字、图片，侧边栏告诉你它来自哪个请求的哪个字段，并说明是怎么对上的（例如 “15k” 换算后等于 15000）。
   - 支持 fetch（含 `Request` 对象）、XHR、GraphQL（显示操作名）和首屏内嵌数据（`__NEXT_DATA__`、`__NUXT__`、`window.__INITIAL_STATE__`、ld+json 等）。
   - 能对上被格式化过的值：千分位、`15k` / `1.5万`、金额“分”、`94.6%` ↔ `0.946`、`2小时前` ↔ 时间戳。
   - **按值直查**：遇到 Canvas 图表数字、鼠标移走即消失的 Tooltip 或从日志复制的值时，在「查来源」顶部直接输入即可定位接口与 `JSONPath`。
   - 列表页里多条数据有同样的值（如多条“本科”）时，用同一张卡片里的其他字段判断是哪一条。
2. **在页面上标出（接口 → 页面）**
   对整个接口，或某一个字段（列表里每一项的这个字段都会标出），在网页上框出它渲染的位置。
3. **接口列表与字段树**
   接口详情里是可点的 JSON 字段树，点任意值即可复制 JSONPath、在页面上找到它、或直接 Mock 它。可按“失败”“被 Mock”筛选。
4. **Mock**
   - 改一个字段（支持 `[*]` 改列表里每一项）、改整个响应（以真实返回为底稿编辑）、只改网络（延迟、状态码）。
   - **不发真实请求，直接返回**：接口还没开发好、或服务器挂了的时候用。fetch 和 XHR 都支持。
   - 规则可编辑、可导入导出；每条规则显示本页命中次数，排查“为什么没生效”。
   - 总开关一键暂停全部 Mock；本页有接口被 Mock 时，侧边栏顶部和插件图标（变琥珀色）都会提示，避免忘了关。
   - 默认只在创建规则的网站上生效，并且只把该网站的规则交给该网页。
5. **请求代码与 TS 类型**：cURL / fetch / Python requests（去掉浏览器自带的请求头），以及从返回数据推导的 TypeScript interface。

---

## 目录结构

```text
src/core/
├── types.ts              # 数据模型与跨上下文桥接协议
├── normalizer.ts         # 文本、千分位/简写数字、金额分值、相对时间、URL 归一化
├── graphql.ts            # GraphQL operationName / 匿名查询 / 批处理请求提取
├── ssrScanner.ts         # SSR 水合脚本与全局状态安全扫描（防循环引用与 DOM 克隆异常）
├── indexer.ts            # JSON 递归展平、倒排索引、同卡片上下文消歧引擎
├── codegen.ts            # cURL / TS fetch / Python requests 生成器
├── tsTypeGen.ts          # JSON 响应到 TypeScript interface 自动推导器
├── mockEngine.ts         # 站点隔离、JSONPath Patch、延迟注入与状态码覆盖引擎
├── businessStatus.ts     # HTTP 200 响应里的业务失败码识别
└── reverseHighlight.ts   # API 叶子节点到页面可见 DOM 的反向匹配（含格式归一化）

entrypoints/
├── interceptor.content.ts  # MAIN 世界拦截 Fetch/XHR、SSR 扫描、同步 Mock 缓存与 SPA 路由监听
├── content.ts              # 隔离世界：索引构建、Shadow DOM 遮罩层、防穿透吸管与反向框选
├── background.ts           # Side Panel 行为注册、角标计数与 Mock 规则广播
└── sidepanel/              # React + Tailwind CSS 侧边栏工作台（浅色/深色双主题）
```

---

## 本地开发与加载进 Chrome

### 1. 安装依赖与构建

```bash
pnpm install    # 会自动执行 wxt prepare
pnpm test       # 运行 Vitest 核心算法单测
pnpm typecheck  # TypeScript 类型检查
pnpm build      # 构建扩展产物到 .output/chrome-mv3
pnpm zip        # 打包 Chrome 发行压缩包到 .output/dom2api-1.0.0-chrome.zip
```

### 2. 加载到 Chrome

1. 打开 `chrome://extensions/`
2. 打开右上角 **开发者模式**
3. 点击 **加载已解压的扩展程序**，选择项目下的 `.output/chrome-mv3`
4. 点击浏览器右上角 **DOM2API** 图标即可打开侧边栏

### 3. 使用内置演练台验证全部能力

```bash
pnpm demo
```

浏览器访问 `http://127.0.0.1:4173`：
- 点 **「选取网页元素」**，分别点页面上的 SSR 横幅、GraphQL 标签、`15k-24k`、`¥2,580.00`、`94.6%`、`2小时前`，以及第 3 张卡片的 `本科`。
- 在结果里点 **「在页面上标出」**，三张卡片的薪资都会被框出。
- 在 **接口** 里打开 `/api/jobs`，点 **「改整个响应」**，把 `list` 改成 `[]` 并勾选“不发真实请求”，保存后刷新：页面显示空状态，且服务器收不到请求。再试试延迟 `3s` 和状态码 `500`。

---

## License

MIT
