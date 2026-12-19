# Chrome Web Store Submission Kit (`v1.3.1`)

Ready-to-paste copy, privacy/permission justifications, and asset checklist for submitting **DOM2API** to the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole).

---

## 1. Upload Package & Visual Assets

| Dashboard Field | File | Requirement |
| :--- | :--- | :--- |
| **Extension Package** | `.output/dom2api-1.3.1-chrome.zip` | Built via `pnpm zip` |
| **Store Icon** | `public/icon/128.png` | `128×128` PNG |
| **Screenshot 1 (Trace)** | `docs/store/01-trace-api.png` | `1280×800` PNG (opaque) |
| **Screenshot 2 (Highlight)** | `docs/store/02-reverse-highlight.png` | `1280×800` PNG (opaque) |
| **Screenshot 3 (Mock)** | `docs/store/03-inplace-mock.png` | `1280×800` PNG (opaque) |
| **Screenshot 4 (MSW / PW)** | `docs/store/04-msw-playwright.png` | `1280×800` PNG (opaque) |
| **Small Promo Tile** | `docs/store/promo-tile-440x280.png` | `440×280` PNG (opaque) |

---

## 2. Store Listing Details

- **Name**: `DOM2API — Trace DOM to Backend API & In-Place Mock`
- **Category**: `Developer Tools`
- **Primary Language**: `English` (with native `_locales/zh_CN` localization included)
- **Homepage URL**: `https://github.com/Calvin1989/dom2api`
- **Support URL**: `https://github.com/Calvin1989/dom2api/issues`
- **Privacy Policy URL**: `https://github.com/Calvin1989/dom2api/blob/main/PRIVACY.md`

### Summary (130 / 132 characters)
```text
Click any webpage element to trace its backend API, SSE stream, or SSR state—with reverse highlight, Mock & MSW/Playwright export.
```

### Detailed Description (English)
```text
DOM2API helps frontend engineers, full-stack developers, and QA testers instantly answer one question: "Which backend API and JSON field rendered this element?"

Instead of hunting through hundreds of DevTools Network requests, click any visible text, price, percentage, badge, or timestamp directly on the webpage—DOM2API pinpoints the matching endpoint, JSONPath, raw value, and sibling context fields inside Chrome's Side Panel.

Key Features
• Page → API, SSE & SSR Tracing: Click any element (Alt+Shift+D, hold Shift for continuous pick) or search values directly. Supports fetch, XHR (including HTTP 4xx/5xx HTML and status: 0 network errors), GraphQL (operationName & batches), streaming SSE (text/event-stream & EventSource parsed into $.text), and SSR/hydration payloads (__NEXT_DATA__, __next_f RSC, __NUXT_DATA__, __remixContext, __INITIAL_STATE__, Vue 3 window.__pinia, and <script data-target="*.embeddedData">).
• Smart Format Normalization: Matches formatted display values back to raw JSON—shorthand ranges (15k-24k, 12k, 33.8万), currency cents (¥2,580.00 ↔ 258000), percentages (94.6% ↔ 0.946), media durations (09:09 ↔ 549s), relative dates, and duplicate list items using sibling context.
• Open Shadow DOM & Same-Origin iframe Support: Inspect, pick, and reverse-highlight elements across Open Shadow DOM roots and same-origin embedded frames.
• API → Page Reverse Highlighting: Frame every DOM node fed by an endpoint or single JSONPath (array indices generalize to [*] automatically).
• Origin-Scoped In-Place Mock & Test Export: Patch individual fields (supports [*]), replace full responses, inject latency or status codes (200–599), or bypass the network locally—then export verified rules in 1 click as typed MSW v2 or Playwright page.route() TypeScript handlers.
• Security & Privacy by Design: 100% local-first with zero telemetry. Auth headers (Authorization, X-API-Key, etc.) are redacted as <REDACTED> by default in request details and generated cURL / fetch / Python snippets.
• Bilingual UI: Instant EN / 中文 toggle in the Side Panel toolbar.

Known Boundaries
Cross-origin iframes, Closed Shadow DOM, and WebSocket streams are intentionally not supported.
```

### 详细描述（简体中文）
```text
DOM2API 帮助前端、全栈与测试工程师一键回答：“网页上的这个元素究竟来自哪个后端接口与字段？”

告别在 DevTools Network 上百条请求里肉眼检索：只需打开侧边栏点击页面上的任意文字、价格、百分比、时间或徽标，DOM2API 会自动定位来源接口、精确 JSONPath、原始值以及同条数据的上下文兄弟字段。

核心功能
• 页面 → 接口 / SSE / SSR 溯源：支持元素拾取（Alt+Shift+D，按住 Shift 连续拾取）与按值直查，覆盖 fetch、XHR（含 4xx/5xx 非 JSON 错误页与网络异常）、GraphQL（operationName 及批量请求）、SSE 流式响应（text/event-stream 与 EventSource）以及常见首屏水合状态（__NEXT_DATA__、__next_f RSC、__NUXT_DATA__、__remixContext、__INITIAL_STATE__、window.__pinia 等）。
• 智能格式还原：自动匹配简写与范围（15k-24k、12k、33.8万）、货币分换算（¥2,580.00 ↔ 258000）、百分比（94.6% ↔ 0.946）、媒体时长（09:09 ↔ 549s）、相对时间与列表卡片上下文消歧。
• Open Shadow DOM 与同源 iframe 穿透：支持跨帧请求捕获、拾取与视口坐标换算反向高亮。
• 站点隔离原地 Mock & 一键导出测试代码：支持 [*] 通配符改字段、整包替换、延迟与状态码覆盖、离线直返，并可将 Mock 规则一键导出为 MSW v2 或 Playwright page.route() TypeScript 代码。
• 本地优先与默认脱敏：100% 本地运行，零遥测零上报；Authorization / X-API-Key 等认证头在详情与导出代码中默认脱敏为 <REDACTED>。
```

---

## 3. Privacy Practices Tab (English — Ready to Paste)

### Single Purpose Description
```text
DOM2API is a developer debugging tool that lets users click a webpage element to trace the backend API/JSONPath that rendered it, reverse-highlight matching DOM nodes, and apply origin-scoped in-place response mocks (with optional MSW/Playwright test-code export) strictly inside the user's browser.
```

### Permission Justifications

#### `sidePanel`
```text
Used to render the extension's debugging workspace (Trace results, captured API list, JSON tree explorer, Mock rule editor, and code export modal) inside Chrome's native Side Panel alongside the inspected webpage.
```

#### `storage`
```text
Used exclusively via chrome.storage.local to persist user-configured Mock rules, the global Mock pause toggle, UI theme, and language preference locally on the device. No data is synced or transmitted to external servers.
```

#### Host Permissions / Content Scripts (`<all_urls>`)
```text
DOM2API is a general-purpose developer tool like Chrome DevTools Network/Elements. Developers need to trace APIs and test Mock overrides on arbitrary localhost ports, staging domains, and production web apps they debug.

The extension runs entirely locally with zero remote servers, zero analytics, and zero data collection:
• Captured request records remain solely in memory for the current tab (never written to disk or sent anywhere).
• MAIN-world postMessage payloads are strictly schema-validated and prototype-pollution-guarded in the isolated content script.
• Lazy indexing defers JSON flattening until the user actively traces or inspects a page (verified 0 Long Tasks and 0.0 ms TBT in benchmark suites).
• Sensitive authentication headers (Authorization, X-API-Key, etc.) are redacted as <REDACTED> by default in both the UI and exported snippets.
• Global Mock rules are never cached in host page localStorage; only explicit single-origin rules created by the user for that origin are synced to the active page.
```

### Remote Code Declaration
- **Are you using remote code?** → **No, I am not using remote code.**

### Data Usage Certification
- Check **NONE** of the user data categories (DOM2API does not collect, transmit, sell, or share any personal, browsing, or network data).
- Confirm all three certification boxes (limited use, no sale/transfer, no creditworthiness/lending use).
