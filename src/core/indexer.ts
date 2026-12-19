import {
  extractDateWindows,
  extractNumericCandidates,
  isGenericValue,
  normalizeText,
  normalizeUrlForMatch,
  parseBackendTimestamp,
  splitCompositeTokens,
} from './normalizer';
import type {
  CapturedApiRecord,
  ElementSnapshot,
  JsonLeafEntry,
  MatchConfidence,
  TraceMatch,
} from './types';

export interface FlattenOptions {
  maxDepth?: number;
  maxLeaves?: number;
}

const IDENTIFIER_RE = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

export function formatJsonPath(segments: Array<string | number>): string {
  let out = '$';
  for (const seg of segments) {
    if (typeof seg === 'number') {
      out += `[${seg}]`;
    } else if (IDENTIFIER_RE.test(seg)) {
      out += `.${seg}`;
    } else {
      const escaped = seg.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
      out += `['${escaped}']`;
    }
  }
  return out;
}

function buildParentPreview(
  parentObj: unknown,
): Record<string, string | number | boolean | null> {
  const preview: Record<string, string | number | boolean | null> = {};
  if (!parentObj || typeof parentObj !== 'object' || Array.isArray(parentObj)) {
    return preview;
  }

  let count = 0;
  for (const [key, val] of Object.entries(parentObj as Record<string, unknown>)) {
    if (count >= 6) break;
    if (
      val === null ||
      typeof val === 'string' ||
      typeof val === 'number' ||
      typeof val === 'boolean'
    ) {
      preview[key] =
        typeof val === 'string' && val.length > 60 ? `${val.slice(0, 57)}...` : val;
      count++;
    }
  }
  return preview;
}

function buildSiblingNormValues(parentObj: unknown): string[] | undefined {
  if (!parentObj || typeof parentObj !== 'object' || Array.isArray(parentObj)) {
    return undefined;
  }
  const out: string[] = [];
  const seen = new Set<string>();
  for (const val of Object.values(parentObj as Record<string, unknown>)) {
    if (out.length >= 40) break;
    if (
      val === null ||
      typeof val === 'string' ||
      typeof val === 'number' ||
      typeof val === 'boolean'
    ) {
      const valNorm = normalizeText(String(val));
      if (!isGenericValue(valNorm) && valNorm.length >= 2 && !seen.has(valNorm)) {
        seen.add(valNorm);
        out.push(valNorm);
      }
    }
  }
  return out.length > 0 ? out : undefined;
}

export function flattenJson(
  apiId: string,
  data: unknown,
  opts: FlattenOptions = {},
): JsonLeafEntry[] {
  const maxDepth = opts.maxDepth ?? 16;
  const maxLeaves = opts.maxLeaves ?? 15_000;
  const leaves: JsonLeafEntry[] = [];

  function visit(
    node: unknown,
    segments: Array<string | number>,
    parentNode: unknown,
    depth: number,
  ): void {
    if (leaves.length >= maxLeaves || depth > maxDepth) return;
    if (node === null || node === undefined) return;

    if (
      typeof node === 'string' ||
      typeof node === 'number' ||
      typeof node === 'boolean'
    ) {
      if (typeof node === 'string' && node.trim() === '') return;

      const strVal = String(node);
      const normalizedValue = normalizeText(strVal);
      const numericValue =
        typeof node === 'number' && Number.isFinite(node)
          ? node
          : typeof node === 'string' && /^-?\d+(?:\.\d+)?$/.test(node.trim())
            ? Number(node.trim())
            : null;
      const timestampMs = parseBackendTimestamp(node);
      const urlInfo = typeof node === 'string' ? normalizeUrlForMatch(node) : null;
      const siblingNormValues = buildSiblingNormValues(parentNode);

      leaves.push({
        apiId,
        path: formatJsonPath(segments),
        rawValue: node,
        rawType: typeof node as 'string' | 'number' | 'boolean',
        normalizedValue,
        numericValue:
          numericValue !== null && Number.isFinite(numericValue) ? numericValue : null,
        timestampMs,
        urlClean: urlInfo?.fullClean ?? null,
        urlPathname: urlInfo?.pathname ?? null,
        parentPreview: buildParentPreview(parentNode),
        ...(siblingNormValues ? { siblingNormValues } : {}),
      });
      return;
    }

    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i++) {
        if (leaves.length >= maxLeaves) break;
        visit(node[i], [...segments, i], node, depth + 1);
      }
      return;
    }

    if (typeof node === 'object') {
      for (const [key, val] of Object.entries(node as Record<string, unknown>)) {
        if (leaves.length >= maxLeaves) break;
        visit(val, [...segments, key], node, depth + 1);
      }
    }
  }

  visit(data, [], null, 0);
  return leaves;
}

function pushTo<K>(map: Map<K, JsonLeafEntry[]>, key: K, leaf: JsonLeafEntry): void {
  const list = map.get(key);
  if (list) list.push(leaf);
  else map.set(key, [leaf]);
}

function dropFrom<K>(map: Map<K, JsonLeafEntry[]>, key: K, apiId: string): void {
  const list = map.get(key);
  if (!list) return;
  const kept = list.filter((leaf) => leaf.apiId !== apiId);
  if (kept.length === 0) map.delete(key);
  else map.set(key, kept);
}

function numericKey(value: number): number {
  return Math.round(value * 10000) / 10000;
}

export function createManualQuerySnapshot(rawQuery: string): ElementSnapshot {
  const text = rawQuery.trim();
  const looksLikeUrl = /^(?:https?:\/\/|\/[^\s/])/.test(text);
  return {
    tagName: '',
    selector: '',
    ownText: text,
    textContent: '',
    imgSrc: '',
    href: looksLikeUrl ? text : '',
    inputValue: '',
    ariaLabel: '',
    manual: true,
  };
}

export class ApiIndex {
  private readonly maxRecords: number;
  private records: CapturedApiRecord[] = [];
  private recordMap = new Map<string, CapturedApiRecord>();
  private leavesByApi = new Map<string, JsonLeafEntry[]>();
  private timestampLeavesByApi = new Map<string, JsonLeafEntry[]>();
  private numericLeavesByApi = new Map<string, JsonLeafEntry[]>();
  private exactMap = new Map<string, JsonLeafEntry[]>();
  private numericMap = new Map<number, JsonLeafEntry[]>();
  private urlMap = new Map<string, JsonLeafEntry[]>();
  private unindexedIds = new Set<string>();

  constructor(maxRecords = 150) {
    this.maxRecords = maxRecords;
  }

  addRecord(record: CapturedApiRecord): void {
    if (this.recordMap.has(record.id)) {
      this.removeRecord(record.id);
    }

    while (this.records.length >= this.maxRecords) {
      const oldest = this.records[0];
      if (!oldest) break;
      this.removeRecord(oldest.id);
    }

    this.records.push(record);
    this.recordMap.set(record.id, record);
    // Defer heavy flattening and inverted-index construction until tracing or highlighting runs.
    this.unindexedIds.add(record.id);
  }

  private indexRecord(record: CapturedApiRecord): void {
    this.unindexedIds.delete(record.id);
    const leaves = flattenJson(record.id, record.responseData);
    this.leavesByApi.set(record.id, leaves);
    const tsLeaves: JsonLeafEntry[] = [];
    const numLeaves: JsonLeafEntry[] = [];

    for (const leaf of leaves) {
      if (leaf.normalizedValue) pushTo(this.exactMap, leaf.normalizedValue, leaf);
      if (leaf.numericValue !== null) {
        pushTo(this.numericMap, numericKey(leaf.numericValue), leaf);
        if (!isGenericValue(leaf.normalizedValue)) {
          numLeaves.push(leaf);
        }
      }
      if (leaf.urlClean) pushTo(this.urlMap, leaf.urlClean, leaf);
      if (leaf.urlPathname && leaf.urlPathname !== leaf.urlClean) {
        pushTo(this.urlMap, leaf.urlPathname, leaf);
      }
      if (leaf.timestampMs !== null) {
        tsLeaves.push(leaf);
      }
    }
    if (tsLeaves.length > 0) {
      this.timestampLeavesByApi.set(record.id, tsLeaves);
    }
    if (numLeaves.length > 0) {
      this.numericLeavesByApi.set(record.id, numLeaves);
    }
  }

  private ensureRecordIndexed(apiId: string): void {
    if (!this.unindexedIds.has(apiId)) return;
    const record = this.recordMap.get(apiId);
    if (!record) {
      this.unindexedIds.delete(apiId);
      return;
    }
    this.indexRecord(record);
  }

  private ensureAllIndexed(): void {
    if (this.unindexedIds.size === 0) return;
    const pending = [...this.unindexedIds];
    this.unindexedIds.clear();
    for (const apiId of pending) {
      const record = this.recordMap.get(apiId);
      if (record) this.indexRecord(record);
    }
  }

  /** Cost is proportional to the removed record's own leaves, or O(1) if never indexed. */
  private removeRecord(apiId: string): void {
    this.records = this.records.filter((r) => r.id !== apiId);
    this.recordMap.delete(apiId);
    if (this.unindexedIds.delete(apiId)) return;
    const leaves = this.leavesByApi.get(apiId) ?? [];
    this.leavesByApi.delete(apiId);
    this.timestampLeavesByApi.delete(apiId);
    this.numericLeavesByApi.delete(apiId);

    const exactKeys = new Set<string>();
    const numericKeys = new Set<number>();
    const urlKeys = new Set<string>();
    for (const leaf of leaves) {
      if (leaf.normalizedValue) exactKeys.add(leaf.normalizedValue);
      if (leaf.numericValue !== null) numericKeys.add(numericKey(leaf.numericValue));
      if (leaf.urlClean) urlKeys.add(leaf.urlClean);
      if (leaf.urlPathname) urlKeys.add(leaf.urlPathname);
    }
    for (const key of exactKeys) dropFrom(this.exactMap, key, apiId);
    for (const key of numericKeys) dropFrom(this.numericMap, key, apiId);
    for (const key of urlKeys) dropFrom(this.urlMap, key, apiId);
  }

  private *allLeaves(): Generator<JsonLeafEntry> {
    for (const leaves of this.leavesByApi.values()) {
      yield* leaves;
    }
  }

  clear(): void {
    this.records = [];
    this.recordMap.clear();
    this.leavesByApi.clear();
    this.timestampLeavesByApi.clear();
    this.numericLeavesByApi.clear();
    this.exactMap.clear();
    this.numericMap.clear();
    this.urlMap.clear();
    this.unindexedIds.clear();
  }

  getIndexedCount(): number {
    return this.leavesByApi.size;
  }

  getRecords(): CapturedApiRecord[] {
    return [...this.records].reverse();
  }

  getRecord(id: string): CapturedApiRecord | undefined {
    return this.recordMap.get(id);
  }

  getLeavesForApi(id: string): JsonLeafEntry[] {
    this.ensureRecordIndexed(id);
    return this.leavesByApi.get(id) ?? [];
  }

  traceElement(snapshot: ElementSnapshot, nowMs = Date.now()): TraceMatch[] {
    if (this.records.length === 0) return [];
    this.ensureAllIndexed();

    const bestByKey = new Map<string, TraceMatch>();
    const totalApis = this.records.length;
    const recencyOrder = new Map<string, number>();
    this.records.forEach((rec, idx) => {
      recencyOrder.set(rec.id, totalApis > 1 ? idx / (totalApis - 1) : 1);
    });
    const normContext = normalizeText(snapshot.contextText ?? '');
    const selfNormSet = new Set<string>(
      [snapshot.ownText, snapshot.shadowText ?? '', snapshot.textContent]
        .map((s) => normalizeText(s))
        .filter(Boolean),
    );

    const recordCandidate = (
      leaf: JsonLeafEntry,
      confidence: MatchConfidence,
      baseScore: number,
      matchedDomText: string,
      matchReason: string,
    ) => {
      const api = this.recordMap.get(leaf.apiId);
      if (!api) return;

      let contextHits = 0;
      if (normContext.length > 0) {
        if (leaf.siblingNormValues) {
          for (const valNorm of leaf.siblingNormValues) {
            if (contextHits >= 3) break;
            if (valNorm === leaf.normalizedValue || selfNormSet.has(valNorm)) continue;
            if (normContext.includes(valNorm)) {
              contextHits++;
            }
          }
        } else {
          for (const val of Object.values(leaf.parentPreview)) {
            if (contextHits >= 3) break;
            if (val === null || val === leaf.rawValue) continue;
            const valNorm = normalizeText(String(val));
            if (
              !isGenericValue(valNorm) &&
              valNorm.length >= 2 &&
              !selfNormSet.has(valNorm) &&
              normContext.includes(valNorm)
            ) {
              contextHits++;
            }
          }
        }
      }

      const genericPenalty = isGenericValue(leaf.normalizedValue) ? 38 : 0;
      const recencyBoost = (recencyOrder.get(leaf.apiId) ?? 0) * 4;
      const contextBoost = Math.min(18, contextHits * 6);
      const score = Math.max(
        1,
        Math.round((baseScore - genericPenalty + recencyBoost + contextBoost) * 10) / 10,
      );
      // `{raw}` in a reason is filled with the field's original value.
      const withValue = matchReason.replace('{raw}', JSON.stringify(leaf.rawValue));
      const finalReason =
        contextHits > 0 ? `${withValue}，且同一条数据的其他字段也出现在附近` : withValue;

      const dedupeKey = `${leaf.apiId}::${leaf.path}`;
      const existing = bestByKey.get(dedupeKey);
      if (!existing || score > existing.score) {
        bestByKey.set(dedupeKey, {
          apiId: api.id,
          source: api.source,
          method: api.method,
          url: api.url,
          pathname: api.pathname,
          operationName: api.operationName,
          status: api.status,
          timestamp: api.timestamp,
          jsonPath: leaf.path,
          rawValue: leaf.rawValue,
          confidence,
          score,
          matchedDomText,
          matchReason: finalReason,
          parentPreview: leaf.parentPreview,
        });
      }
    };

    const rawSources: Array<{ text: string; weight: number; label: string }> = [
      { text: snapshot.ownText, weight: 0, label: '文字' },
      { text: snapshot.shadowText ?? '', weight: 0, label: '元素文字' },
      { text: snapshot.textContent, weight: -2, label: '元素内的文字' },
      { text: snapshot.inputValue, weight: 0, label: '输入框的值' },
      { text: snapshot.ariaLabel, weight: -3, label: 'aria-label / title' },
    ];
    const seenNormSources = new Set<string>();
    const textSources: Array<{ text: string; weight: number; label: string }> = [];
    for (const item of rawSources) {
      const norm = normalizeText(item.text);
      if (!norm || seenNormSources.has(norm)) continue;
      seenNormSources.add(norm);
      textSources.push(item);
    }

    // 0. Exact / ISO datetime attribute on <time>, <relative-time>, <local-time>
    const dtAttr = snapshot.datetime?.trim();
    if (dtAttr) {
      const dtNorm = normalizeText(dtAttr);
      for (const leaf of this.exactMap.get(dtNorm) ?? []) {
        recordCandidate(leaf, 'exact', 98, dtAttr, 'datetime 属性与字段完全一致');
      }
      const dtMs = parseBackendTimestamp(dtAttr);
      if (dtMs !== null) {
        for (const tsLeaves of this.timestampLeavesByApi.values()) {
          for (const leaf of tsLeaves) {
            if (leaf.timestampMs !== null && Math.abs(leaf.timestampMs - dtMs) <= 60_000) {
              recordCandidate(leaf, 'date', 96, dtAttr, 'datetime 属性与时间值 {raw} 精确一致');
            }
          }
        }
      }
    }

    // 1. URL matching (imgSrc / href)
    for (const rawUrl of [snapshot.imgSrc, snapshot.href]) {
      const urlInfo = normalizeUrlForMatch(rawUrl);
      if (!urlInfo) continue;

      const fullHits = this.urlMap.get(urlInfo.fullClean) ?? [];
      for (const leaf of fullHits) {
        recordCandidate(leaf, 'url', 95, rawUrl, '图片或链接地址完全一致');
      }

      if (urlInfo.pathname !== '/' && urlInfo.pathname.length >= 4) {
        const pathHits = this.urlMap.get(urlInfo.pathname) ?? [];
        for (const leaf of pathHits) {
          recordCandidate(leaf, 'url', 91, rawUrl, '图片或链接的路径一致（忽略域名和参数）');
        }
      }
    }

    // 2. Exact, numeric, date, composite & substring matching across text sources
    for (const src of textSources) {
      const normalized = normalizeText(src.text);
      if (!normalized) continue;

      // 2a. Exact normalized string match
      const exactHits = this.exactMap.get(normalized) ?? [];
      for (const leaf of exactHits) {
        recordCandidate(
          leaf,
          'exact',
          100 + src.weight,
          src.text.trim(),
          `${src.label}完全一致`,
        );
      }

      // 2b. Numeric / currency / percentage / shorthand / duration match
      const numCandidates = extractNumericCandidates(src.text);
      for (const cand of numCandidates) {
        const key = numericKey(cand.value);
        const hits = this.numericMap.get(key) ?? [];
        for (const leaf of hits) {
          const isCents = cand.kind === 'cents';
          const isDuration = cand.kind === 'duration';
          const base = isCents ? 78 : isDuration ? 89 : cand.kind === 'exact-num' ? 90 : 88;
          const conf: MatchConfidence = isCents ? 'cents' : 'number';
          const reason = isCents
            ? `“${src.text.trim().slice(0, 24)}” 按“分”换算等于 {raw}`
            : isDuration
              ? `时长 “${cand.label}” 换算为 {raw} 秒`
              : `“${cand.label.replace(/ \(ratio\)$/, '')}” 换算后等于 {raw}`;
          recordCandidate(leaf, conf, base + src.weight, src.text.trim(), reason);
        }

        if (
          cand.kind === 'scaled' &&
          hits.length === 0 &&
          cand.rangeMin !== undefined &&
          cand.rangeMax !== undefined
        ) {
          for (const numLeaves of this.numericLeavesByApi.values()) {
            for (const leaf of numLeaves) {
              if (
                leaf.numericValue !== null &&
                leaf.numericValue >= cand.rangeMin &&
                leaf.numericValue <= cand.rangeMax
              ) {
                recordCandidate(
                  leaf,
                  'number',
                  81 + src.weight,
                  src.text.trim(),
                  `“${cand.label}” 近似换算匹配到 {raw}`,
                );
              }
            }
          }
        }
      }

      // 2c. Date / relative time window match
      const dateWindows = extractDateWindows(src.text, nowMs);
      if (dateWindows.length > 0) {
        for (const tsLeaves of this.timestampLeavesByApi.values()) {
          for (const leaf of tsLeaves) {
            if (leaf.timestampMs === null) continue;
            for (const win of dateWindows) {
              if (leaf.timestampMs >= win.startMs && leaf.timestampMs <= win.endMs) {
                recordCandidate(
                  leaf,
                  'date',
                  85 + src.weight,
                  src.text.trim(),
                  `“${win.label}” 和时间值 {raw} 对得上`,
                );
                break;
              }
            }
          }
        }
      }

      // 2d. Composite delimiter tokens ("杭州 · 15K-25K · 本科")
      const tokens = splitCompositeTokens(src.text);
      for (const token of tokens) {
        if (token === normalized) continue;
        const tokenHits = this.exactMap.get(token) ?? [];
        for (const leaf of tokenHits) {
          recordCandidate(
            leaf,
            'composite',
            80 + src.weight,
            token,
            `拆开后的 “${token}” 完全一致`,
          );
        }

        for (const cand of extractNumericCandidates(token)) {
          const key = numericKey(cand.value);
          const hits = this.numericMap.get(key) ?? [];
          for (const leaf of hits) {
            const isCents = cand.kind === 'cents';
            recordCandidate(
              leaf,
              isCents ? 'cents' : 'number',
              (isCents ? 74 : 84) + src.weight,
              token,
              `拆开后的 “${cand.label.replace(/ \((?:ratio|cents)\)$/, '')}” 换算后等于 {raw}`,
            );
          }
        }
      }

      // 2e. Meaningful substring fallback (only for non-trivial strings)
      if (normalized.length >= 2 && normalized.length <= 160) {
        for (const leaf of this.allLeaves()) {
          if (leaf.rawType !== 'string') continue;
          const leafNorm = leaf.normalizedValue;
          if (!leafNorm || leafNorm === normalized || isGenericValue(leafNorm)) continue;

          const leafHasCjk = /[\u4e00-\u9fff]/.test(leafNorm);
          if ((leafHasCjk && leafNorm.length < 2) || (!leafHasCjk && leafNorm.length < 4)) {
            continue;
          }

          if (normalized.includes(leafNorm)) {
            const ratio = Math.min(1, leafNorm.length / normalized.length);
            recordCandidate(
              leaf,
              'substring',
              62 + ratio * 12 + src.weight,
              src.text.trim(),
              '页面文字里包含这个字段的值',
            );
          } else if (leafNorm.includes(normalized) && normalized.length >= 4) {
            const ratio = Math.min(1, normalized.length / leafNorm.length);
            recordCandidate(
              leaf,
              'substring',
              58 + ratio * 12 + src.weight,
              src.text.trim(),
              '这个字段的值里包含页面文字',
            );
          }
        }
      }
    }

    return Array.from(bestByKey.values())
      .sort((a, b) => b.score - a.score || b.timestamp - a.timestamp)
      .slice(0, 30);
  }

  traceValue(
    query: string,
    nowMs = Date.now(),
  ): { snapshot: ElementSnapshot; matches: TraceMatch[] } {
    const snapshot = createManualQuerySnapshot(query);
    if (!snapshot.ownText) return { snapshot, matches: [] };
    return { snapshot, matches: this.traceElement(snapshot, nowMs) };
  }
}
