import type { ApiSource, CapturedApiRecord, MockRule } from './types';

const FORBIDDEN_PROP_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const VALID_SOURCES = new Set<ApiSource>(['fetch', 'xhr', 'ssr', 'sse']);

export function isSafePropKey(key: string): boolean {
  return !FORBIDDEN_PROP_KEYS.has(key);
}

export function getBridgeTargetOrigin(): string {
  try {
    const origin = window.location.origin;
    if (origin && origin !== 'null') {
      return origin;
    }
  } catch {
    // Ignore restricted window.location access
  }
  return '*';
}

export function sanitizeStringRecord(
  raw: unknown,
  maxEntries = 100,
  maxValueLen = 4096,
): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return out;
  }

  let count = 0;
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (count >= maxEntries) break;
    if (!key || key.length > 256 || !isSafePropKey(key)) continue;
    if (typeof val !== 'string') continue;
    out[key] = val.length > maxValueLen ? val.slice(0, maxValueLen) : val;
    count++;
  }
  return out;
}

function readBoundedString(
  val: unknown,
  maxLen: number,
  allowEmpty = false,
): string | undefined {
  if (typeof val !== 'string') return undefined;
  if (!allowEmpty && val.length === 0) return undefined;
  return val.length > maxLen ? val.slice(0, maxLen) : val;
}

export function sanitizeCapturedRecord(raw: unknown): CapturedApiRecord | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }

  const obj = raw as Record<string, unknown>;
  const id = readBoundedString(obj.id, 256);
  const url = readBoundedString(obj.url, 8192);
  const pathname = readBoundedString(obj.pathname, 4096);
  const method = readBoundedString(obj.method, 32);
  const source = obj.source;

  if (!id || !url || !pathname || !method) return null;
  if (typeof source !== 'string' || !VALID_SOURCES.has(source as ApiSource)) return null;

  const status = obj.status;
  if (
    typeof status !== 'number' ||
    !Number.isFinite(status) ||
    !Number.isInteger(status) ||
    status < 0 ||
    status > 599
  ) {
    return null;
  }

  const durationMs = obj.durationMs;
  if (typeof durationMs !== 'number' || !Number.isFinite(durationMs) || durationMs < 0) {
    return null;
  }

  const timestamp = obj.timestamp;
  if (typeof timestamp !== 'number' || !Number.isFinite(timestamp) || timestamp <= 0) {
    return null;
  }

  const responseData = obj.responseData === undefined ? null : obj.responseData;
  if (typeof responseData === 'function' || typeof responseData === 'symbol') {
    return null;
  }

  const record: CapturedApiRecord = {
    id,
    url,
    pathname,
    method,
    status,
    durationMs: Math.round(durationMs),
    timestamp,
    source: source as ApiSource,
    requestHeaders: sanitizeStringRecord(obj.requestHeaders),
    responseHeaders: sanitizeStringRecord(obj.responseHeaders),
    responseData,
  };

  const operationName = readBoundedString(obj.operationName, 256);
  if (operationName) record.operationName = operationName;

  const ssrSource = readBoundedString(obj.ssrSource, 256);
  if (ssrSource) record.ssrSource = ssrSource;

  const frameUrl = readBoundedString(obj.frameUrl, 4096);
  if (frameUrl) record.frameUrl = frameUrl;

  const requestBody = readBoundedString(obj.requestBody, 32_768);
  if (requestBody) record.requestBody = requestBody;

  const errorMessage = readBoundedString(obj.errorMessage, 1024);
  if (errorMessage) record.errorMessage = errorMessage;

  const nonJsonBody = readBoundedString(obj.nonJsonBody, 4096);
  if (nonJsonBody) record.nonJsonBody = nonJsonBody;

  if (typeof obj.mocked === 'boolean') {
    record.mocked = obj.mocked;
  }
  if (typeof obj.mockBypassedNetwork === 'boolean') {
    record.mockBypassedNetwork = obj.mockBypassedNetwork;
  }
  if (Array.isArray(obj.appliedMockRuleIds)) {
    const ids: string[] = [];
    for (const item of obj.appliedMockRuleIds) {
      if (ids.length >= 50) break;
      if (typeof item === 'string' && item.length > 0 && item.length <= 128) {
        ids.push(item);
      }
    }
    record.appliedMockRuleIds = ids;
  }
  if (typeof obj.mockDelayMs === 'number' && Number.isFinite(obj.mockDelayMs)) {
    const clamped = Math.max(0, Math.min(30_000, Math.round(obj.mockDelayMs)));
    if (clamped > 0) record.mockDelayMs = clamped;
  }
  if (
    typeof obj.mockStatusOverride === 'number' &&
    Number.isFinite(obj.mockStatusOverride) &&
    Number.isInteger(obj.mockStatusOverride) &&
    obj.mockStatusOverride >= 200 &&
    obj.mockStatusOverride <= 599
  ) {
    record.mockStatusOverride = obj.mockStatusOverride;
  }

  return record;
}

export function sanitizeMockRules(raw: unknown, maxRules = 200): MockRule[] {
  if (!Array.isArray(raw)) return [];

  const out: MockRule[] = [];
  for (const item of raw) {
    if (out.length >= maxRules) break;
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;

    const obj = item as Record<string, unknown>;
    const id = readBoundedString(obj.id, 128);
    const urlPattern = readBoundedString(obj.urlPattern, 1024);
    if (!id || !urlPattern || typeof obj.enabled !== 'boolean') continue;

    const jsonPath = readBoundedString(obj.jsonPath, 512, true) ?? '';
    const valueJson = readBoundedString(obj.valueJson, 512_000, true) ?? '';

    const rule: MockRule = {
      id,
      enabled: obj.enabled,
      urlPattern,
      jsonPath,
      valueJson,
      createdAt:
        typeof obj.createdAt === 'number' && Number.isFinite(obj.createdAt)
          ? obj.createdAt
          : Date.now(),
    };

    const method = readBoundedString(obj.method, 16, true);
    if (method !== undefined) rule.method = method;

    const operationName = readBoundedString(obj.operationName, 256);
    if (operationName) rule.operationName = operationName;

    const scopeOrigin = readBoundedString(obj.scopeOrigin, 256);
    if (scopeOrigin) rule.scopeOrigin = scopeOrigin;

    if (typeof obj.delayMs === 'number' && Number.isFinite(obj.delayMs)) {
      const clamped = Math.max(0, Math.min(30_000, Math.round(obj.delayMs)));
      if (clamped > 0) rule.delayMs = clamped;
    }

    if (
      typeof obj.statusOverride === 'number' &&
      Number.isFinite(obj.statusOverride) &&
      Number.isInteger(obj.statusOverride) &&
      obj.statusOverride >= 200 &&
      obj.statusOverride <= 599
    ) {
      rule.statusOverride = obj.statusOverride;
    }

    if (typeof obj.bypassNetwork === 'boolean') {
      rule.bypassNetwork = obj.bypassNetwork;
    }

    out.push(rule);
  }
  return out;
}
