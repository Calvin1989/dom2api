<div align="center">

<img src="./public/icon/128.png" width="72" height="72" alt="DOM2API Logo" />

# DOM2API

**Click any element on a webpage to pinpoint the backend API, SSR state, or SSE stream that rendered it.**

*Reverse `API → DOM` highlighting · Redacted code & TS export · In-place Mocking · 1-click MSW v2 & Playwright export*

<p>
  <strong><a href="#quick-start">Quick Start</a></strong> ·
  <a href="#visual-tour">Visual Tour</a> ·
  <a href="#features">Features</a> ·
  <a href="#benchmarks--support">Benchmarks</a> ·
  <a href="#security--privacy">Security</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="./README.zh-CN.md">简体中文</a>
</p>

<p>
  <a href="https://github.com/Calvin1989/dom2api/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/Calvin1989/dom2api/ci.yml?branch=main&style=flat-square&label=CI%20%28Unit%20%2B%20Eval%20%2B%20E2E%29" alt="CI" /></a>
  <a href="https://github.com/Calvin1989/dom2api/releases"><img src="https://img.shields.io/github/v/tag/Calvin1989/dom2api?style=flat-square&label=release&color=2563EB" alt="Release" /></a>
  <img src="https://img.shields.io/badge/chrome-Manifest%20V3-4285F4?style=flat-square" alt="Chrome Manifest V3" />
  <a href="#benchmarks--support"><img src="https://img.shields.io/badge/blind%20eval%20(26%20cases)-82.6%25%20Top--1-10B981?style=flat-square" alt="Blind Holdout 82.6% Top-1" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/github/license/Calvin1989/dom2api?style=flat-square" alt="MIT License" /></a>
</p>

<br />

<img src="./docs/assets/demo.gif" width="860" alt="DOM2API 6-step walkthrough: Trace, Highlight, SSE, Redacted CodeGen, Mock, and MSW/Playwright Export" />

</div>

---

## Visual Tour

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="./docs/assets/preview-trace.png" alt="Element-to-API tracing with sibling context" /><br />
      <strong>1. Element &rarr; API + Sibling Disambiguation</strong><br />
      <sub>Click formatted display values like <code>15k-24k</code> to locate the exact endpoint, JSONPath, and sibling fields inside the same item.</sub>
    </td>
    <td width="50%" valign="top">
      <img src="./docs/assets/preview-mock.png" alt="Wildcard in-place Mock with amber reminder" /><br />
      <strong>2. Origin-Scoped Wildcard <code>[*]</code> Mock</strong><br />
      <sub>Patch list items across every row, bypass the real network, or simulate HTTP errors &amp; slow responses without touching backend code.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="./docs/assets/preview-export.png" alt="1-Click MSW v2 and Playwright test export" />
    </td>
    <td width="50%" valign="middle">
      <h3>3. Turn Live Debug Mocks into Automated Tests</h3>
      <p>Export verified in-place Mock rules into standalone TypeScript handlers with zero manual rewriting:</p>
      <ul>
        <li><strong>MSW v2</strong>: emits <code>http.*</code>, <code>HttpResponse</code>, <code>delay</code>, <code>bypass</code>, and <code>passthrough</code> handlers ready for Vitest / Storybook.</li>
        <li><strong>Playwright</strong>: emits <code>applyDom2ApiMocks(page)</code> using <code>page.route()</code>, <code>route.fetch()</code>, and <code>route.fulfill()</code>.</li>
        <li><strong>Wildcard Safe</strong>: auto-inlines a prototype-pollution-guarded <code>patchJsonPath</code> helper only when <code>[*]</code> or indexed field patches are used.</li>
      </ul>
    </td>
  </tr>
</table>

---

## Features

<table>
  <tr>
    <td width="50%" valign="top">
      <h4>Page &rarr; API, SSE &amp; Direct Search</h4>
      <ul>
        <li>Pick any DOM node (<code>Alt+Shift+D</code>, hold <code>Shift</code> to continuous-pick), including nodes inside <strong>Open Shadow DOM</strong> and <strong>same-origin <code>&lt;iframe&gt;</code></strong> frames.</li>
        <li>Inspect <code>fetch</code>, <code>XHR</code> (including <code>4xx</code>/<code>5xx</code> HTML &amp; <code>status: 0</code> network errors), <code>GraphQL</code> (<code>operationName</code>), and <strong><code>SSE</code> (<code>text/event-stream</code> &amp; <code>EventSource</code>)</strong> chunks parsed into searchable <code>$.text</code>.</li>
        <li>Auto-scans <code>__NEXT_DATA__</code>, Next.js <code>__next_f</code> RSC, <code>__NUXT_DATA__</code>, <code>__remixContext</code>, <code>__INITIAL_STATE__</code>, Vue 3 <code>window.__pinia</code>, and <code>&lt;script data-target="*.embeddedData"&gt;</code>.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h4>API &rarr; Page Reverse Highlight</h4>
      <ul>
        <li>Click any endpoint or JSON leaf to frame every matching DOM element across the page, Open Shadow DOM, and same-origin <code>&lt;iframe&gt;</code> documents.</li>
        <li>Automatically generalizes array indices (<code>list[0]</code> &rarr; <code>list[*]</code>) to highlight an entire rendered column or card list at once.</li>
      </ul>
      <h4>Redacted CodeGen &amp; Bilingual UI</h4>
      <ul>
        <li>Exports inferred TypeScript <code>interface</code>s and clean <code>cURL</code> / <code>fetch</code> / <code>Python requests</code> with sensitive auth headers masked as <code>&lt;REDACTED&gt;</code> by default.</li>
        <li>Native Chrome <code>_locales</code> i18n with a 1-click <code>EN / 中文</code> toggle and automatic HTTP-200 business error code detection.</li>
      </ul>
    </td>
  </tr>
</table>

### Smart Display-to-JSON Normalization

| Rendered on Page | Raw JSON Value | Matching Strategy |
| :--- | :--- | :--- |
| `12k` / `33.8万` / `15k-24k` | `12347` / `338412` / `15000`–`24000` | Rounded shorthand `[rangeMin, rangeMax]` bounds & range-dash unit scaling (`k` / `万` / `亿`) |
| `¥2,580.00` | `258000` | Currency symbol & separator stripping with automatic cents (`×100`) lookup |
| `94.6%` | `0.946` | Percentage &harr; decimal ratio conversion |
| `09:09` | `549` | `MM:SS` / `HH:MM:SS` media duration parsing with `±1s` tolerance |
| `<relative-time>` / `yesterday` / `2小时前` / `Mar 25` | `1796905000` / ISO date | `datetime` attribute extraction, English month dates & UTC-safe relative-time windows |
| Duplicate `本科` in card #3 | `$.data.list[2].degree` | Full sibling-field context scoring across repeated list items |

---

## Quick Start

1. **Install**: Download `dom2api-*-chrome.zip` from [Releases](https://github.com/Calvin1989/dom2api/releases) and unzip it — **or** build from source (`Node >= 20`, `pnpm`):
   ```bash
   git clone https://github.com/Calvin1989/dom2api.git && cd dom2api
   pnpm install && pnpm build
   ```
2. **Load in Chrome**: Open `chrome://extensions/`, enable **Developer mode**, click **Load unpacked**, and select the unzipped folder (or `.output/chrome-mv3`).
3. **Try the 30s Demo**: Run `pnpm demo` and open `http://127.0.0.1:4173` to test `15k-24k`, Open Shadow DOM, SSE streaming, same-origin `<iframe>`, and wildcard Mock in action.

> **Shortcuts**: `Alt+Shift+D` toggle picker · `Shift+Click` continuous pick · `Esc` cancel · `[*]` wildcard array Mock

---

## Benchmarks & Support

### Continuous Verification & Benchmarks

| Check | Command | Latest Result |
| :--- | :--- | :--- |
| Type Check | `pnpm typecheck` | Passed (`tsc --noEmit`, strict mode) |
| Unit & Coverage | `pnpm test:coverage` | **71 tests across 13 suites** · `88.18%` line coverage · `96.29%` function coverage |
| Regression Suite | `pnpm eval` | `eval/dataset.ts` · **52 cases** (47 pos + 5 neg) · `47/47 (100.0%)` Top-1 · `0/5` FP *(guards known patterns)* |
| **Frozen Blind Holdout** | `pnpm eval` | `eval/holdout.ts` · **26 unseen real-site cases** (`crates.io`, `hn.algolia.com`, `modrinth.com`) · **`19/23 (82.6%)` Top-1** · **`20/23 (87.0%)` Top-3** · MRR `0.8478` · **`0/3` FP** |
| Browser Extension E2E | `pnpm test:e2e` | **15 Playwright MV3 tests** passing in Chromium |

> **Known Blind-Holdout Failure Modes** (un-tuned, 4 misses): split SPDX tokens (`"MIT"` vs `"MIT OR Apache-2.0"`), formatted org login collision (`"serde-rs/publish"` → `name`), `slug` vs `title` exact tie-breaking (`rank=2`), and display aliases absent from the search API (`"CaffeineMC"`). Full breakdown in **[docs/BENCHMARKS.md](./docs/BENCHMARKS.md)**.

### Host-Page Overhead (`pnpm perf`, Panel Closed)

| Workload | Long Tasks (`>50ms`) | TBT Delta | JS Heap Delta (post-GC) | Script Duration Delta |
| :--- | :---: | ---: | ---: | ---: |
| **Heavy Synthetic SPA** (`3,011` DOM nodes, 30 APIs ~613 KB, 82 KB SSR, iframe) | `0 → 0` | `0.0 ms` | **`+1.75 MB`** *(was `+11.72 MB`, **`-85.1%`**)* | **`+42.5 ms`** *(was `+205.8 ms`, **`-79.3%`**)* |
| **Live Public Site** (`crates.io/crates/serde`, 3 runs median) | `0 → 0` | `0.0 ms` | `+0.54 MB` | `+13.3 ms` |

Lazy indexing in `ApiIndex` eliminated most passive cost on heavy pages (and `fallbackMatchCache` cut 3,011-node reverse-highlight worst-case from `2419.9 ms → 320.6 ms`). Full Before &rarr; After table in **[docs/BENCHMARKS.md](./docs/BENCHMARKS.md)**.

### Capture Support Matrix

| Capability | Status | Scope & Notes |
| :--- | :---: | :--- |
| `window.fetch` & `XMLHttpRequest` | ✅ Supported | Captures JSON, GraphQL (`operationName` + batches), HTTP `4xx`/`5xx`, and `status: 0` network errors |
| Streaming `SSE` (`text/event-stream` & `EventSource`) | ✅ Supported | Non-destructive `response.body.tee()` stream capture parsing OpenAI, Anthropic, Gemini & generic chunks into `$.text` |
| SSR / Hydration State | ✅ Supported | `__NEXT_DATA__`, `__next_f` RSC, `__NUXT_DATA__`, `__remixContext`, `__INITIAL_STATE__`, `window.__pinia`, `data-target="*.embeddedData"` |
| Open Shadow DOM & Same-Origin `<iframe>` | ✅ Supported | Full request capture, element picking, coordinate-translated hover & reverse highlighting |
| Cross-Origin `<iframe>`, Closed Shadow DOM, `WebSocket` | ❌ Deferred | Intentionally out of scope until real user issues justify complexity |

---

## Security & Privacy

- **100% Local-First**: Zero telemetry, zero external servers, zero analytics.
- **Minimal Permissions**: Requests only `sidePanel` and `storage` (plus `<all_urls>` content scripts for pages you inspect) — **no `tabs` permission** and no browsing history access.
- **Hardened Trust Boundary**: MAIN-world `postMessage` payloads are schema-validated and prototype-pollution-guarded in `content.ts`, global Mock rules are never written to host `localStorage`, and auth headers (`Authorization`, `X-API-Key`, etc.) are redacted by default. See [SECURITY.md](./SECURITY.md) and [PRIVACY.md](./PRIVACY.md).

---

<h2 id="architecture">Architecture</h2>

<details>
<summary>Dual-world Chrome MV3 architecture diagram &amp; development commands</summary>

```mermaid
flowchart LR
  subgraph HostPage["Host Webpage Tab (Top + Same-Origin iframes)"]
    MAIN["MAIN World Interceptor\n(fetch / XHR / EventSource + SSE tee + SSR/Pinia scan)"]
    CONTENT["Isolated Content Script\n(Payload Validator + ApiIndex + Cross-Frame & Shadow DOM Picker)"]
  end

  subgraph Extension["Chrome Extension Runtime"]
    SW["Background Service Worker\n(Action Badge + Alt+Shift+D)"]
    PANEL["React 19 Side Panel\n(Trace / APIs / Mock / MSW & PW Export / Redacted CodeGen)"]
  end

  MAIN -- "origin-checked postMessage" --> CONTENT
  CONTENT -- "origin-scoped Mock rules" --> MAIN
  CONTENT <-- "runtime.Port & sendMessage" --> PANEL
  CONTENT -- "badge counts" --> SW
```

```bash
pnpm dev            # WXT dev mode with HMR
pnpm typecheck      # tsc --noEmit
pnpm test:coverage  # Vitest unit suites + V8 coverage thresholds
pnpm eval           # 52-case matching benchmark (Top-1 / Top-3 / MRR)
pnpm build          # Production Chrome MV3 bundle -> .output/chrome-mv3
pnpm test:e2e       # Playwright real-browser MV3 extension E2E (15 tests)
pnpm zip            # Release archive -> .output/dom2api-*-chrome.zip
```

</details>

---

[MIT License](./LICENSE)
