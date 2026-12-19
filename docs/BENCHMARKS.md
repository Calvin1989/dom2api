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

### A. Synthetic Heavy SPA (5 runs median)
Workload: **3,011 DOM nodes** (500 cards) · **30 JSON API calls** (`fetch` + `XHR`, ~613 KB total) · **~82 KB `__NEXT_DATA__` SSR** · **1 same-origin `<iframe>`** (3 fetches).

| Metric (median) | No Extension | DOM2API Loaded (Panel Closed) | Delta |
| :--- | ---: | ---: | ---: |
| `DOMContentLoaded` | `58.1 ms` | `91.7 ms` | `+33.6 ms` |
| `Page Load` | `136.9 ms` | `185.1 ms` | `+48.2 ms` |
| **Long Tasks (`>50ms`)** | **`0`** | **`0`** | **`0`** |
| Max Long Task | `0.0 ms` | `0.0 ms` | `0.0 ms` |
| **Total Blocking Time (TBT)** | **`0.0 ms`** | **`0.0 ms`** | **`0.0 ms`** |
| JS Heap Used after GC | `2.67 MB` | `14.40 MB` | `+11.72 MB` |
| CDP Script Duration | `13.3 ms` | `219.1 ms` | `+205.8 ms` |

Active debugging on the same 3,011-node heavy page (Side Panel open):

| Action | Observed |
| :--- | ---: |
| Single element pick &rarr; panel match rendered | `132.1 ms` |
| Reverse highlight scan (3,011 nodes + iframe, highly duplicated cards) | `472.8 – 2419.9 ms` |
| Host JS Heap before / after **Clear APIs** (+ GC) | **`15.37 MB → 4.58 MB`** (`-10.79 MB` released) |

### B. Live Public Site: `https://crates.io/crates/serde` (3 runs median)

| Metric (median) | No Extension | DOM2API Loaded (Panel Closed) | Delta |
| :--- | ---: | ---: | ---: |
| **Long Tasks (`>50ms`)** | **`0`** | **`0`** | **`0`** |
| **Total Blocking Time (TBT)** | **`0.0 ms`** | **`0.0 ms`** | **`0.0 ms`** |
| JS Heap Used after GC | `1.95 MB` | `2.28 MB` | **`+0.33 MB`** |
| CDP Script Duration | `14.9 ms` | `26.4 ms` | **`+11.5 ms`** |

*(On live public pages, `DOMContentLoaded` and `Page Load` are dominated by network variance (`5692ms` vs `4153ms` across runs), so `Long Tasks`, `TBT`, `JS Heap`, and `Script Duration` are the reliable extension-overhead signals.)*

### Honest Takeaways & Known Optimization Opportunities
1. **Zero main-thread stalls**: Across both the 3,011-node synthetic stress test and live `crates.io`, DOM2API introduced **0 Long Tasks (`>50ms`)** and **`0.0 ms` TBT**.
2. **No memory leak on cleanup**: Triggering **Clear APIs** reclaimed `10.79 MB` (`15.37 MB → 4.58 MB`) after GC on the heavy synthetic page.
3. **Identified future optimization (lazy indexing)**: With the Side Panel **closed**, `content.ts` currently calls `ApiIndex.addRecord()` eagerly, explaining the `+205.8 ms` `ScriptDuration` and `+11.72 MB` heap delta on the 30-API / 613 KB synthetic page (vs only `+11.5 ms` / `+0.33 MB` on lighter sites like `crates.io`). Deferring `flattenJson` until the Side Panel connects or a pick is triggered would eliminate most passive CPU/heap cost.
4. **Reverse-highlight scaling on duplicated lists**: Highlighting a whole API across 500 identical-format cards hits a linear scan fallback in `findMatchingDomNodes`, creating noticeable variance (`473–2420ms`). Indexing numeric bounds or capping scan work per frame is a clear next improvement.

---

## 3. Intentionally Deferred Scope

- **`WebSocket` capture**, **cross-origin `<iframe>`**, and **Closed Shadow DOM** are intentionally **out of scope** until real user issues demonstrate clear demand and maintainable designs.
