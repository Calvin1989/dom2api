<div align="center">

<img src="./public/icon/128.png" width="76" height="76" alt="DOM2API Logo" />

# DOM2API

**Click any element on a webpage to trace the exact backend API & JSONPath that rendered it.**

*Plus reverse `API → DOM` highlighting, TypeScript interface inference, and origin-scoped in-place Mocking.*

<p>
  <strong>English</strong> · <a href="./README.zh-CN.md">简体中文</a>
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
  <a href="#why-dom2api">Why DOM2API?</a> ·
  <a href="#features">Features</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#quick-start">Quick Start</a> ·
  <a href="#permissions--privacy">Privacy</a>
</p>

</div>

---

## Why DOM2API?

Modern frontends heavily transform API payloads before painting them onto the screen. Finding "which endpoint returned this number?" in Chrome DevTools Network tab usually turns into manual `Ctrl+F` guesswork.

| Scenario | Chrome DevTools Network | DOM2API |
| :--- | :--- | :--- |
| **Formatted values** (`15k-24k`, `¥2,580.00`, `94.6%`, `2 hours ago`) | Plain-text search fails because the raw JSON says `15000`, `258000`, `0.946`, or a Unix timestamp. | Automatically normalizes shorthands, cents, ratios, currencies, and relative time windows to hit the exact raw field. |
| **Duplicate labels across list cards** (e.g., 10 rows all showing `Bachelor`) | You have no idea which array index (`list[0]` vs `list[7]`) owns the card you clicked. | Uses **sibling-card context disambiguation**—checking adjacent fields in the same card to lock onto `list[2]`. |
| **SSR Hydration & Shared `/graphql`** | SSR data lives in `<script id="__NEXT_DATA__">` or `window.__INITIAL_STATE__`; GraphQL multiplexes operations on one URL. | Scans SSR payloads & extracts GraphQL `operationName` (named, anonymous, and batched) out of the box. |
| **Reproducing empty / slow / error UI states** | Requires editing backend code, writing mock servers, or repeating manual overrides. | One click on any traced field creates an **origin-scoped Mock rule** (field patch, `[*]`, whole body, latency, status, or offline bypass). |

---

## Smart Value Normalization Matrix

DOM2API's in-memory inverted index ([`normalizer.ts`](./src/core/normalizer.ts) & [`indexer.ts`](./src/core/indexer.ts)) bridges UI formatting gaps without network overhead:

| Rendered on Page (DOM) | Backend JSON Value | Matching Strategy |
| :--- | :--- | :--- |
| `15k-24k` / `1.5万` | `15000` / `24000` | Range-dash aware shorthand & unit scaling (`k` / `万` / `w` / `亿`) |
| `¥2,580.00` / `$12.50` | `258000` / `1250` | Comma & currency stripping + automatic **cents (×100)** lookup |
| `94.6%` | `0.946` | Percentage ↔ decimal ratio conversion |
| `2小时前` / `3 days ago` | `1796905000` / ISO-8601 | Relative-time window parsing against Unix sec/ms & ISO dates |
| `https://cdn.example.com/a.png?w=64` | `/a.png` / full URL | Query-stripped URL & pathname matching (`<img>` src / `<a>` href) |
| `杭州 · 15k-24k · 本科` | `"杭州"`, `15000`, `"本科"` | Composite delimiter splitting + sibling context scoring |

---

## Features

### 1. Page → API Tracing & Direct Value Search
* **Eyedropper Picker (`Alt+Shift+D`)**: Hover with a GPU-composited Cobalt highlight frame and click any visible element to pinpoint its source request, exact `JSONPath`, raw value, and a human-readable explanation of *how* it matched. Hold `Shift` for multi-element picking.
* **Direct Value Trace (Sticky Search Bar)**: Can't click a `<canvas>` chart number, transient tooltip, or an ID copied from logs? Type `15k`, `order_9821`, or a URL directly in the **Trace** search bar to query the exact same normalized `ApiIndex`.
* **Full Source Coverage**: Intercepts `fetch` (including `Request` objects), `XMLHttpRequest`, GraphQL operations, and initial SSR state (`__NEXT_DATA__`, `__NUXT_DATA__`, `js-initialData`, `application/ld+json`, `window.__INITIAL_STATE__`, etc.).

### 2. API → Page Reverse Highlighting
* Click **Highlight on Page** for an entire endpoint—or any single field inside the trace result / JSON tree—to frame every DOM element on the page fed by that source (treating list indexes as `[*]`, so highlighting row 0 highlights the same field across every card in the list).

### 3. Interactive JSON Tree, Business-Error Detection & Code Export
* **HTTP 200 Business Errors**: Automatically flags logical failures hidden inside `200 OK` responses (e.g., non-zero `code` / `errcode` / `success: false`) in the API feed.
* **Interactive JSON Tree**: Click any leaf value to copy its `JSONPath`, highlight matching DOM nodes, or open a prefilled Mock rule.
* **Code & TypeScript Export**: Generates clean `cURL`, TypeScript `fetch`, and `Python requests` snippets (automatically stripping browser noise headers like `Cookie`, `User-Agent`, and `sec-ch-ua*`) plus inferred TypeScript `interface` definitions with optional `?` properties across inconsistent array items.

### 4. Origin-Scoped In-Place Mocking
* **Three Modes**: Patch a single field (supports `[*]` wildcard to mutate all list items at once), edit the **whole response body** from a live payload draft, or inject **network-only** delay / HTTP status codes (`200–599`).
* **Offline Network Bypass**: Skip hitting the real server altogether and answer immediately from the browser for both `fetch` and `XHR` (with proper `abort` / `AbortSignal` handling).
* **Safety Rails**: Rules default to the current site origin; `content.ts` only forwards rules belonging to the active origin. A global pause switch and an **amber extension badge** warn you whenever the active tab is serving mocked data. Supports JSON import/export and per-rule hit counters.

---

## Architecture

To intercept requests from `document_start` without touching host page security boundaries, DOM2API splits execution cleanly across Manifest V3 worlds:

```mermaid
flowchart LR
  subgraph HostPage["Host Webpage Tab"]
    MAIN["MAIN World Interceptor\n(fetch / XHR hooks + SSR scan + localStorage cache)"]
    CONTENT["Isolated Content Script\n(ApiIndex + Shadow DOM Overlay)"]
  end

  subgraph Extension["Chrome Extension Runtime"]
    SW["Background Service Worker\n(Action Badge + Alt+Shift+D Shortcut)"]
    PANEL["React 19 Side Panel\n(Trace / APIs / JSON Tree / Mock / CodeGen)"]
  end

  MAIN -- "window.postMessage\n(bidirectional ready handshake)" --> CONTENT
  CONTENT -- "DOM2API_SYNC_MOCKS\n(origin-scoped rules)" --> MAIN
  CONTENT <-- "runtime.Port & sendMessage" --> PANEL
  CONTENT -- "API_COUNT_UPDATE" --> SW
```

* **Zero Handshake Drops**: Because Chrome's `MAIN` and `ISOLATED` scripts can initialize in arbitrary order at `document_start`, a bidirectional `DOM2API_MAIN_READY` / `DOM2API_CONTENT_READY` handshake paired with a 100-item ring buffer guarantees zero missed boot requests.
* **Zero Flicker First-Paint Mocks**: Active site-scoped rules mirror into page `localStorage` so cached mocks apply synchronously even before async `chrome.storage.local` hydration completes.

---

## Quick Start

### Option 1: Install Prebuilt Zip (Fastest)
1. Download `dom2api-1.0.0-chrome.zip` from [GitHub Releases](https://github.com/Calvin1989/dom2api/releases) and unzip it (or use `.output/chrome-mv3/` after building).
2. Open Chrome and navigate to `chrome://extensions/`.
3. Enable **Developer mode** (top-right toggle), click **Load unpacked**, and select the unzipped folder.
4. Click the **DOM2API** icon in your toolbar (or press `Alt+Shift+D`) to open the Side Panel.

### Option 2: Build from Source
Requires **Node.js >= 20** and **pnpm**:

```bash
git clone https://github.com/Calvin1989/dom2api.git
cd dom2api
pnpm install
pnpm build
```

Then load the generated `.output/chrome-mv3` directory via `chrome://extensions/` → **Load unpacked**.

### Built-in Interactive Playground

Verify every feature end-to-end in 30 seconds without relying on external websites:

```bash
pnpm demo
# Open http://127.0.0.1:4173 in Chrome
```

1. **Trace formatted & disambiguated values**: Pick `15k-24k`, `¥2,580.00`, `94.6%`, `2小时前`, SSR banner tags, GraphQL tags, and `本科` on the 3rd job card (`list[2]`).
2. **Reverse highlight**: Click **页面标出** on any matched salary—all three salary tags highlight simultaneously.
3. **Mock offline empty state**: Inspect `GET /api/jobs` → **改响应** → change `list` to `[]` → check **跳过真实网络请求，本地直接返回** → save & reload.

### Keyboard Shortcuts

| Shortcut / Syntax | Action |
| :--- | :--- |
| `Alt + Shift + D` | Open Side Panel & toggle element picker |
| `Shift + Click` | Pick an element while keeping picker active (continuous inspect) |
| `Esc` | Exit picker or close the Code Export modal |
| `[*]` in Mock JSONPath | Wildcard array patch (e.g., `$.data.list[*].degree`) |

---

## Permissions & Privacy

DOM2API is **100% local-first**. Zero analytics, zero external servers, zero telemetry.

| Permission | Why It Is Needed |
| :--- | :--- |
| `sidePanel` | Hosts the persistent Trace / APIs / Mock workbench beside the active webpage. |
| `storage` | Persists Mock rules, theme preference, and pause toggle locally via `chrome.storage.local`. |
| `tabs` | Queries the active tab to connect the Side Panel port and trigger user-requested page reloads. |
| `<all_urls>` (Content Scripts) | Captures `fetch`/`XHR`/SSR payloads in `MAIN` world and renders the Shadow DOM picker overlay on pages you debug. Scoped Mock rules are filtered per `window.location.origin` before crossing the bridge. |

---

## Project Structure & Development

```text
dom2api/
├── src/core/                  # Framework-agnostic pure TypeScript engine (unit-tested)
│   ├── types.ts               # Data models & cross-world bridge messages
│   ├── normalizer.ts          # Number shorthands, cents, ratios, timestamps & URL normalization
│   ├── graphql.ts             # GraphQL operationName / anonymous / batched extraction
│   ├── ssrScanner.ts          # Safe SSR hydration script & global state cloning
│   ├── indexer.ts             # JSON flattening, inverted indexes & context disambiguation
│   ├── businessStatus.ts      # Logical failure code detection inside HTTP 200 responses
│   ├── reverseHighlight.ts    # JSONPath wildcard matching & DOM highlighting
│   ├── mockEngine.ts          # Origin isolation, JSONPath patch, bypass, delay & status override
│   ├── codegen.ts             # cURL, fetch & Python requests snippet generator
│   └── tsTypeGen.ts           # TypeScript interface inference from live JSON samples
├── entrypoints/
│   ├── interceptor.content.ts # MAIN world fetch/XHR hooks, SSR scan & Mock execution
│   ├── content.ts             # Isolated world ApiIndex, Shadow DOM overlay & message hub
│   ├── background.ts          # MV3 Service Worker (Side Panel, dynamic badge, shortcut)
│   └── sidepanel/             # React 19 + Tailwind CSS v4 Side Panel UI
├── tests/                     # 9 Vitest suites (40 unit tests) covering all core modules
└── demo/                      # Local Node playground server & mock endpoints
```

```bash
pnpm dev        # Start WXT dev mode with HMR
pnpm test       # Run Vitest unit test suites (40 tests)
pnpm typecheck  # Run strict TypeScript check (tsc --noEmit)
pnpm build      # Build production Chrome MV3 bundle to .output/chrome-mv3
pnpm zip        # Package Chrome release archive to .output/dom2api-1.0.0-chrome.zip
```

---

## License

Distributed under the [MIT License](./LICENSE).
