<div align="center">

<img src="./public/icon/128.png" width="76" height="76" alt="DOM2API Logo" />

# DOM2API

**Click any element on a webpage to trace the exact backend API & JSONPath that rendered it.**

*Reverse `API → DOM` highlighting, TypeScript interface inference, and origin-scoped in-place Mocking.*

<p>
  <strong><a href="#quick-start">Quick Start</a></strong> ·
  <a href="#features">Features</a> ·
  <a href="#privacy">Privacy</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="./README.zh-CN.md">中文</a>
</p>

<p>
  <a href="https://github.com/Calvin1989/dom2api/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/Calvin1989/dom2api/ci.yml?branch=main&label=tests" alt="tests" /></a>
  <a href="https://github.com/Calvin1989/dom2api/releases"><img src="https://img.shields.io/github/v/tag/Calvin1989/dom2api?label=version&color=2563EB" alt="version" /></a>
  <img src="https://img.shields.io/badge/chrome-Manifest%20V3-4285F4" alt="Chrome Manifest V3" />
  <a href="./LICENSE"><img src="https://img.shields.io/github/license/Calvin1989/dom2api" alt="MIT License" /></a>
</p>

</div>

---

## Features

- **Page → API & Direct Value Search**: Pick any element (`Alt+Shift+D`, hold `Shift` for continuous pick)—or type a value/ID directly for `<canvas>` charts and tooltips—to pinpoint its `fetch`, `XHR`, `GraphQL` (`operationName`), or SSR payload (`__NEXT_DATA__`, `__INITIAL_STATE__`, etc.) and exact `JSONPath`.
- **API → Page Reverse Highlighting**: Highlight every DOM node fed by an endpoint or single field (`[*]` matches all rows in a list).
- **JSON Tree, Business Errors & Code Export**: Interactive JSON explorer with HTTP-200 business error detection, noise-stripped `cURL` / `fetch` / `Python requests`, and inferred TypeScript `interface` export.
- **Origin-Scoped In-Place Mock**: Patch a field (supports `[*]`), rewrite the whole response, inject latency/status (`200–599`), or bypass the network completely for `fetch` & `XHR`, with global pause and an amber badge reminder.

| On Page (DOM) | Raw JSON | How DOM2API Matches It |
| :--- | :--- | :--- |
| `15k-24k` | `15000` / `24000` | Range-dash aware shorthand & unit scaling (`k` / `万` / `亿`) |
| `¥2,580.00` | `258000` | Currency stripping + automatic cents (`×100`) lookup |
| `94.6%` | `0.946` | Percentage ↔ decimal ratio conversion |
| `2小时前` / `3 days ago` | `1796905000` | Relative-time window matching against timestamps & ISO dates |
| Duplicate `本科` in row 3 | `$.data.list[2].degree` | Sibling-card context disambiguation across list items |

---

## Quick Start

1. Download `dom2api-1.0.0-chrome.zip` from [Releases](https://github.com/Calvin1989/dom2api/releases) and unzip it — **or** build from source (`Node >= 20`, `pnpm`):
   ```bash
   git clone https://github.com/Calvin1989/dom2api.git && cd dom2api
   pnpm install && pnpm build
   ```
2. Open `chrome://extensions/`, enable **Developer mode**, click **Load unpacked**, and select the unzipped folder (or `.output/chrome-mv3`).
3. **Optional 30s Demo**: Run `pnpm demo` and visit `http://127.0.0.1:4173` to test formatted tracing, reverse highlighting, and offline empty-state Mocking locally.

> **Shortcuts**: `Alt+Shift+D` toggle picker · `Shift+Click` continuous pick · `Esc` cancel · `[*]` wildcard array Mock

---

## Privacy

100% local-first: zero telemetry, zero external servers. Uses `sidePanel` (UI), `storage` (local Mock rules & preferences), `tabs` (active tab port & reload), and content scripts scoped by `window.location.origin` before syncing Mock rules.

---

<h2 id="architecture">Architecture</h2>

<details>
<summary>Dual-world MV3 architecture diagram & development commands</summary>

```mermaid
flowchart LR
  subgraph HostPage["Host Webpage Tab"]
    MAIN["MAIN World Interceptor\n(fetch / XHR hooks + SSR scan + localStorage cache)"]
    CONTENT["Isolated Content Script\n(ApiIndex + Shadow DOM Overlay)"]
  end

  subgraph Extension["Chrome Extension Runtime"]
    SW["Background Service Worker\n(Action Badge + Alt+Shift+D)"]
    PANEL["React 19 Side Panel\n(Trace / APIs / Mock / CodeGen)"]
  end

  MAIN -- "postMessage handshake" --> CONTENT
  CONTENT -- "origin-scoped Mock rules" --> MAIN
  CONTENT <-- "runtime.Port & sendMessage" --> PANEL
  CONTENT -- "badge counts" --> SW
```

```bash
pnpm dev        # WXT dev mode with HMR
pnpm test       # Vitest unit suites (40 tests)
pnpm typecheck  # tsc --noEmit
pnpm build      # Production Chrome MV3 bundle -> .output/chrome-mv3
pnpm zip        # Release archive -> .output/dom2api-1.0.0-chrome.zip
```

</details>

---

[MIT License](./LICENSE)
