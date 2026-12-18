<div align="center">

<img src="./public/icon/128.png" width="76" height="76" alt="DOM2API Logo" />

# DOM2API

**Click any element on a webpage to trace the exact backend API & JSONPath that rendered it.**

*Reverse `API → DOM` highlighting, TypeScript interface inference, and origin-scoped in-place Mocking.*

<p>
  <strong><a href="#quick-start">Quick Start</a></strong> ·
  <a href="#features">Features</a> ·
  <a href="#benchmarks--verification">Benchmarks</a> ·
  <a href="#security--privacy">Security & Privacy</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="./README.zh-CN.md">中文</a>
</p>

<p>
  <a href="https://github.com/Calvin1989/dom2api/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/Calvin1989/dom2api/ci.yml?branch=main&label=CI%20%28Unit%20%2B%20Eval%20%2B%20E2E%29" alt="CI" /></a>
  <a href="https://github.com/Calvin1989/dom2api/releases"><img src="https://img.shields.io/github/v/tag/Calvin1989/dom2api?label=version&color=2563EB" alt="version" /></a>
  <img src="https://img.shields.io/badge/chrome-Manifest%20V3-4285F4" alt="Chrome Manifest V3" />
  <img src="https://img.shields.io/badge/i18n-EN%20%7C%20%E4%B8%AD%E6%96%87-0EA5E9" alt="Bilingual EN | ZH" />
  <a href="./LICENSE"><img src="https://img.shields.io/github/license/Calvin1989/dom2api" alt="MIT License" /></a>
</p>

<br />

<img src="./docs/assets/demo.gif" width="820" alt="DOM2API Live Walkthrough: Trace, Reverse Highlight, Redacted Code Export, and In-Place Mock" />

</div>

---

## Features

- **Page → API & Direct Value Search**: Pick any element (`Alt+Shift+D`, hold `Shift` for continuous pick)—including nodes inside **Open Shadow DOM** and **same-origin `<iframe>` frames**—or type a value/ID directly for `<canvas>` charts and tooltips. Pinpoints `fetch`, `XHR` (including HTTP `4xx`/`5xx` HTML & `status: 0` network errors), `GraphQL` (`operationName`), **`SSE` (`text/event-stream` & `EventSource`, extracting OpenAI/Anthropic/Gemini/generic `$.text` streams)**, and SSR payloads (`__NEXT_DATA__`, Next.js App Router `__next_f` RSC flight chunks, `__NUXT_DATA__`, `__remixContext`, `__INITIAL_STATE__`, `window.__pinia` (Vue 3 Pinia), and `<script data-target="*.embeddedData">`).
- **API → Page Reverse Highlighting**: Highlight every DOM node (across Open Shadow DOM and same-origin `<iframe>` documents) fed by an endpoint or single field (`[*]` matches all rows in a list).
- **JSON Tree, Business Errors & Redacted Code Export**: Interactive JSON explorer with HTTP-200 business error detection, inferred TypeScript `interface` export, and noise-stripped `cURL` / `fetch` / `Python requests` with sensitive auth headers (`Authorization`, `X-API-Key`, etc.) **redacted as `<REDACTED>` by default** (explicit opt-in to reveal plaintext).
- **Origin-Scoped In-Place Mock & Test Code Export**: Patch a field (supports `[*]`), rewrite the whole response, inject pre-send latency / status (`200–599`), or bypass the network completely for `fetch` & `XHR` (with global pause and an amber badge reminder), and **export rules in 1 click as typed MSW v2 (`http.*`) or Playwright (`page.route()`) handlers**.
- **Bilingual UI (`EN` / `中文`)**: Native Chrome `_locales` manifest localization plus a 1-click language toggle in the Side Panel toolbar.

| On Page (DOM) | Raw JSON | How DOM2API Matches It |
| :--- | :--- | :--- |
| `12k` / `33.8万` / `15k-24k` | `12347` / `338412` / `15000`–`24000` | Rounded shorthand `[rangeMin, rangeMax]` bounds & range-dash unit scaling (`k` / `万` / `亿`) |
| `¥2,580.00` | `258000` | Currency stripping + automatic cents (`×100`) lookup |
| `94.6%` | `0.946` | Percentage ↔ decimal ratio conversion |
| `09:09` | `549` | `MM:SS` / `HH:MM:SS` media duration parsing with `±1s` tolerance |
| `<relative-time>` / `yesterday` / `2小时前` / `Mar 25` | `1796905000` / ISO date | `datetime` attr extraction, English month dates & UTC-safe relative-time windows |
| Duplicate `本科` in row 3 | `$.data.list[2].degree` | Full-row sibling context disambiguation across list items |

<details>
<summary>Screenshots: DOM-to-API Tracing & Wildcard In-Place Mocking</summary>

<p align="center">
  <img src="./docs/assets/preview-trace.png" width="820" alt="DOM2API Trace Result" /><br/>
  <img src="./docs/assets/preview-mock.png" width="820" alt="DOM2API Wildcard In-Place Mock" />
</p>

</details>

---

## Quick Start

1. Download `dom2api-*-chrome.zip` from [Releases](https://github.com/Calvin1989/dom2api/releases) and unzip it — **or** build from source (`Node >= 20`, `pnpm`):
   ```bash
   git clone https://github.com/Calvin1989/dom2api.git && cd dom2api
   pnpm install && pnpm build
   ```
2. Open `chrome://extensions/`, enable **Developer mode**, click **Load unpacked**, and select the unzipped folder (or `.output/chrome-mv3`).
3. **Optional 30s Demo**: Run `pnpm demo` and visit `http://127.0.0.1:4173` to test formatted tracing, Open Shadow DOM picking, reverse highlighting, and offline empty-state Mocking locally.

> **Shortcuts**: `Alt+Shift+D` toggle picker · `Shift+Click` continuous pick · `Esc` cancel · `[*]` wildcard array Mock

---

## Benchmarks & Verification

- **Unit Tests & Coverage (`pnpm test:coverage`)**: **69 tests across 13 suites** (`88.2%` line coverage, `96.15%` function coverage across `src/core/`).
- **Matching Accuracy Benchmark (`pnpm eval`)**: Evaluated on **52 labeled real-world style cases** (47 positive across real-site categories + 5 negative static/prose controls):
  - **Top-1 Accuracy**: `47/47 (100.0%)` · **Top-3 Accuracy**: `47/47 (100.0%)` · **MRR**: `1.0000`
  - **Negative Control False Positives**: `0/5`
  - **Lookup Latency**: `0.26ms` avg (`0.96ms` p95)
- **Real-Browser Extension E2E (`pnpm test:e2e`)**: **15 Playwright tests** loading the built `.output/chrome-mv3` extension against `demo/server.mjs` (covering `fetch`/`XHR`/`GraphQL`/`SSE`/`SSR`/`iframe` capture, `Shift+Click` picking, Shadow DOM & cross-frame overlays, `[*]` & `bypassNetwork` mocks, MSW/Playwright export, HTTP 502/network `ERR` capture, XHR reuse safety, payload validation, auth redaction, Open Shadow DOM, and EN/ZH switching).

### Known Capture Boundaries

- **Supported**: Same-document & **same-origin `<iframe>`** `window.fetch`, `XMLHttpRequest`, GraphQL (`operationName` + batched ops), **`SSE` (`text/event-stream` & `EventSource`)**, SSR/RSC/Pinia hydration payloads, and **Open Shadow DOM**.
- **Not Supported**: Cross-origin `<iframe>` trees, Closed Shadow DOM, and `WebSocket`.

---

## Security & Privacy

- **100% Local-First**: Zero telemetry, zero external servers.
- **Minimized Chrome Permissions**: Requests only `sidePanel` and `storage` (plus `<all_urls>` content scripts for the active page you debug) — **no `tabs` permission** and no browsing history access.
- **Trust Boundary & Redaction**: All MAIN-world `postMessage` payloads are schema-validated and prototype-pollution-guarded in `content.ts`, global Mock rules are never cached in host `localStorage`, and auth headers are redacted by default in exports and request details. See [SECURITY.md](./SECURITY.md) and [PRIVACY.md](./PRIVACY.md).

---

<h2 id="architecture">Architecture</h2>

<details>
<summary>Dual-world MV3 architecture diagram & development commands</summary>

```mermaid
flowchart LR
  subgraph HostPage["Host Webpage Tab"]
    MAIN["MAIN World Interceptor\n(fetch / XHR hooks + SSR/RSC scan + origin-scoped cache)"]
    CONTENT["Isolated Content Script\n(Payload Validator + ApiIndex + Open Shadow DOM Picker)"]
  end

  subgraph Extension["Chrome Extension Runtime"]
    SW["Background Service Worker\n(Action Badge + Alt+Shift+D)"]
    PANEL["React 19 Side Panel\n(Trace / APIs / Mock / Redacted CodeGen / EN & ZH)"]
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
pnpm eval           # Matching accuracy benchmark (Top-1 / Top-3 / MRR)
pnpm build          # Production Chrome MV3 bundle -> .output/chrome-mv3
pnpm test:e2e       # Playwright real-browser MV3 extension E2E (15 tests)
pnpm zip            # Release archive -> .output/dom2api-*-chrome.zip
```

</details>

---

[MIT License](./LICENSE)
