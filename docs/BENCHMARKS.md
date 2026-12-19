# Benchmarks & Host-Page Overhead

DOM2API separates **regression verification** from **out-of-sample blind accuracy** and publishes reproducible **host-page overhead** measurements for its `<all_urls>` MV3 content script.

> Run matching benchmarks anytime with `pnpm eval`, and run the host-page overhead suite with `pnpm build && pnpm perf` (append `--live` to include a live public site check).

---

## 1. Matching Accuracy: Regression vs Frozen Blind Holdout

Why two datasets?
- **Regression Suite (`eval/dataset.ts`, 52 cases)**: Covers known formatting rules and prior bug fixes (including PR #5 real-site probes from GitHub, Juejin, Bilibili, and Dev.to). It guards against regressions but should **not** be treated as an unbiased accuracy claim.
- **Frozen Blind Holdout (`eval/holdout.ts`, 26 cases)**: Captured on `2026-12-19` from **3 completely unseen real public sites** (`crates.io/crates/serde`, `hn.algolia.com`, `modrinth.com/mods`). **Zero matcher weights or normalizer rules were modified after capturing these samples.**

| Dataset | Purpose | Cases | Top-1 | Top-3 | MRR | Negative FP | Avg / P95 Latency |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| **Regression Suite** (`eval/dataset.ts`) | Prevent regressions on supported patterns | 52 (47 pos + 5 neg) | `47/47 (100.0%)` | `47/47 (100.0%)` | `1.0000` | `0/5` | `0.33ms / 0.81ms` |
| **Frozen Blind Holdout** (`eval/holdout.ts`) | Honest out-of-sample generalization | 26 (23 pos + 3 neg) | **`19/23 (82.6%)`** | **`20/23 (87.0%)`** | **`0.8478`** | **`0/3`** | `0.53ms / 1.34ms` |

### Blind Holdout Breakdown by Category

| Category | Top-1 | Top-3 | Notes |
| :--- | ---: | ---: | :--- |
| `shorthand-range` | `3/3 (100.0%)` | `3/3` | Comma integers (`1,966,831,018`), `303.76M`, `38.7K` |
| `date-time` | `2/2 (100.0%)` | `2/2` | `11 days ago`, `9 years ago` |
| `url` | `2/2 (100.0%)` | `2/2` | `serde.rs`, parenthesized external HN link |
| `negative-control` | `3/3 (100.0%)` | `3/3` | Static nav/auth buttons (`Log in with GitHub`, `Search by`, `Host a server`) |
| `exact` | `8/10 (80.0%)` | `9/10` | 1 tie-break (`slug` vs `title`), 1 missing org alias |
| `composite` | `4/6 (66.7%)` | `4/6` | 1 split SPDX token, 1 formatted org login collision |

### All 4 Blind Holdout Failures (Root-Cause Analysis)

| Case ID | Site | Rendered DOM | Expected JSONPath | Actual Output | Failure Category |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `crates-spdx-mit` | crates.io | `MIT` | `$.versions[0].license` (`"MIT OR Apache-2.0"`) | `NO_MATCH` | Client-side expression splitting; 3-char token falls below substring length guard |
| `crates-owner-formatted-login` | crates.io | `serde-rs/publish` | `$.users[1].login` (`"github:serde-rs:publish"`) | `$.users[1].name` (`score=84`) | Formatted identifier collides with sibling `name: "publish"` |
| `modrinth-title-sodium` | modrinth.com | `Sodium` | `$.hits[1].title` (`"Sodium"`) | `$.hits[1].slug` (`rank=2`, Top-3 hit) | Exact normalized tie (`"sodium"`); matcher lacks `title`/`name` field preference over `slug` |
| `modrinth-author-sodium-alias` | modrinth.com | `CaffeineMC` | `$.hits[1].author` (`"jellysquid3"`) | `NO_MATCH` | Display alias comes from a secondary lookup not present in the search JSON payload |

---

## 2. Host-Page Overhead Benchmark (`pnpm perf`)

Because `interceptor.content.ts` runs at `<all_urls>` / `document_start` / `allFrames: true`, measuring passive overhead when the Side Panel is **closed** is critical.

Methodology (`scripts/perf-benchmark.mjs`):
- Playwright + Chromium + CDP (`Performance.getMetrics`, `HeapProfiler.collectGarbage`, `PerformanceObserver` for `longtask`).
- 1 discarded warmup run, then alternating **No Extension** vs **DOM2API Loaded (Panel Closed)** runs reporting medians.

### A. Synthetic Heavy SPA — Before vs After Optimization (5 runs median)
Workload: **3,011 DOM nodes** (500 cards) · **30 JSON API calls** (`fetch` + `XHR`, ~613 KB total) · **~82 KB `__NEXT_DATA__` SSR** · **1 same-origin `<iframe>`** (3 fetches).

| Metric (median, Panel Closed) | No Extension | Before (Eager Indexing) | After (Lazy Indexing) | Improvement |
| :--- | ---: | ---: | ---: | ---: |
| `DOMContentLoaded` | `66.7 ms` | `91.7 ms` (`+33.6 ms`) | `107.3 ms` (`+40.6 ms`) | Noise range |
| `Page Load` | `159.6 ms` | `185.1 ms` (`+48.2 ms`) | **`182.1 ms` (`+22.5 ms`)** | **`-53.3%` delta** |
| **Long Tasks (`>50ms`)** | **`0`** | **`0`** | **`0`** | Zero stalls |
| **Total Blocking Time (TBT)** | **`0.0 ms`** | **`0.0 ms`** | **`0.0 ms`** | Zero blocking |
| **JS Heap Delta (post-GC)** | `2.67 MB` | `+11.72 MB` (`14.40 MB`) | **`+1.75 MB` (`4.42 MB`)** | **`-85.1%` (`-9.97 MB`)** |
| **CDP Script Duration Delta** | `11.3 ms` | `+205.8 ms` (`219.1 ms`) | **`+42.5 ms` (`53.8 ms`)** | **`-79.3%` (`-163.3 ms`)** |

Active debugging on the same 3,011-node heavy page (Side Panel open):

| Action | Before | After | Notes |
| :--- | ---: | ---: | :--- |
| First element pick &rarr; panel match rendered | `132.1 ms` | `421.2 ms` | One-time lazy indexing shifted from passive browsing to first active pick (subsequent picks stay `<1ms`) |
| Reverse highlight scan (3,011 nodes + iframe, duplicated cards) | `472.8 – 2419.9 ms` | **`320.6 ms`** | Per-scan fallback memoization + date-regex pre-filter (`~7.5×` faster than worst case) |
| Host JS Heap before / after **Clear APIs** (+ GC) | `15.37 → 4.58 MB` | **`15.36 → 4.59 MB`** | Zero memory leak |

### B. Live Public Site: `https://crates.io/crates/serde` (3 runs median)

| Metric (median, Panel Closed) | No Extension | DOM2API Loaded (After) | Delta |
| :--- | ---: | ---: | ---: |
| **Long Tasks (`>50ms`)** | **`0`** | **`0`** | **`0`** |
| **Total Blocking Time (TBT)** | **`0.0 ms`** | **`0.0 ms`** | **`0.0 ms`** |
| JS Heap Used after GC | `2.24 MB` | `2.78 MB` | **`+0.54 MB`** |
| CDP Script Duration | `20.9 ms` | `34.3 ms` | **`+13.3 ms`** |

*(On light live sites like `crates.io` (~38 KB JSON), both Before (`+0.33 MB` / `+11.5 ms`) and After (`+0.54 MB` / `+13.3 ms`) sit at the measurement noise floor; live `DOMContentLoaded` / `Page Load` reflect network variance rather than extension work.)*

### Key Engineering Takeaways
1. **Zero main-thread stalls**: Across both the 3,011-node synthetic stress test and live `crates.io`, DOM2API introduced **0 Long Tasks (`>50ms`)** and **`0.0 ms` TBT**.
2. **Lazy indexing eliminated passive bloat**: Deferring `flattenJson` & inverted-map population until `traceElement()`/`traceValue()` or `getLeavesForApi()` cut passive heavy-page heap delta by **`85.1%`** (`+11.72 MB → +1.75 MB`) and passive `ScriptDuration` delta by **`79.3%`** (`+205.8 ms → +42.5 ms`).
3. **Clear trade-off**: Users browsing heavy pages without opening DOM2API pay near-zero overhead; only the **first** pick/trace pays the one-time indexing cost, after which lookups stay sub-millisecond.
4. **No memory leak on cleanup**: Triggering **Clear APIs** cleanly reclaims `10.77 MB` (`15.36 → 4.59 MB`) after GC.

---

## 3. Intentionally Deferred Scope

- **`WebSocket` capture**, **cross-origin `<iframe>`**, and **Closed Shadow DOM** are intentionally **out of scope** until real user issues demonstrate clear demand and maintainable designs.
