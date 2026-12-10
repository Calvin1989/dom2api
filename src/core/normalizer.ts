export interface NumericCandidate {
  value: number;
  kind: 'exact-num' | 'scaled' | 'percent' | 'cents';
  label: string;
}

export interface DateWindow {
  startMs: number;
  endMs: number;
  label: string;
}

const GENERIC_VALUES = new Set([
  '0',
  '1',
  '2',
  '3',
  'true',
  'false',
  'ok',
  'yes',
  'no',
  'null',
  'none',
  'n/a',
  '-',
  '--',
]);

export function normalizeText(str: string): string {
  return str.replace(/\s+/g, ' ').trim().toLowerCase();
}

export function isGenericValue(normalized: string): boolean {
  if (!normalized) return true;
  if (GENERIC_VALUES.has(normalized)) return true;
  if (normalized.length === 1) return true;
  return false;
}

function addNumericCandidate(
  out: NumericCandidate[],
  seen: Set<string>,
  value: number,
  kind: NumericCandidate['kind'],
  label: string,
): void {
  if (!Number.isFinite(value)) return;
  const rounded = Math.round(value * 10000) / 10000;
  const key = `${kind}:${rounded}`;
  if (seen.has(key)) return;
  seen.add(key);
  out.push({ value: rounded, kind, label });
}

function isRangeDash(text: string, minusIndex: number): boolean {
  const before = text.slice(0, minusIndex);
  return /[\d%kKwWmM万亿]\s*$/.test(before);
}

/**
 * Extracts numeric interpretations from DOM strings such as:
 * "¥15,000.00", "15k", "15K-25K", "1.5万", "2.3亿", "94.6%", "12,840".
 */
export function extractNumericCandidates(domText: string): NumericCandidate[] {
  const out: NumericCandidate[] = [];
  const seen = new Set<string>();
  const text = domText.trim();
  if (!text) return out;

  // 1. Percentages: e.g. "94.6%" -> 94.6 and 0.946
  const pctRegex = /(-?\d[\d,]*(?:\.\d+)?)\s*%/g;
  for (const match of text.matchAll(pctRegex)) {
    let rawStr = match[1] ?? '';
    const matchIdx = match.index ?? 0;
    if (rawStr.startsWith('-') && isRangeDash(text, matchIdx)) {
      rawStr = rawStr.slice(1);
    }
    const raw = Number(rawStr.replace(/,/g, ''));
    if (Number.isFinite(raw)) {
      addNumericCandidate(out, seen, raw, 'percent', `${rawStr}%`);
      addNumericCandidate(out, seen, raw / 100, 'percent', `${rawStr}% (ratio)`);
    }
  }

  // 2. Shorthand numbers: k / w / 万 / 亿 / m
  const shorthandRegex = /([¥$€£]?\s*-?\d[\d,]*(?:\.\d+)?)\s*(k|w|万|亿|m)\b|([¥$€£]?\s*-?\d[\d,]*(?:\.\d+)?)\s*(万|亿)/gi;
  for (const match of text.matchAll(shorthandRegex)) {
    const rawPart = match[1] ?? match[3] ?? '';
    let numStr = rawPart.replace(/[¥$€£,\s]/g, '');
    const minusRel = rawPart.indexOf('-');
    if (numStr.startsWith('-') && minusRel >= 0 && isRangeDash(text, (match.index ?? 0) + minusRel)) {
      numStr = numStr.slice(1);
    }
    const unit = (match[2] ?? match[4] ?? '').toLowerCase();
    const base = Number(numStr);
    if (!Number.isFinite(base)) continue;

    let multiplier = 1;
    if (unit === 'k') multiplier = 1_000;
    else if (unit === 'w' || unit === '万') multiplier = 10_000;
    else if (unit === 'm') multiplier = 1_000_000;
    else if (unit === '亿') multiplier = 100_000_000;

    const scaled = base * multiplier;
    addNumericCandidate(out, seen, scaled, 'scaled', `${numStr}${unit}`);
    if (/[¥$€£]/.test(match[0])) {
      addNumericCandidate(out, seen, Math.round(scaled * 100), 'cents', `${numStr}${unit} (cents)`);
    }
  }

  // 3. Currency / plain formatted numbers: "¥2,580.00", "12,840", "15000"
  const numRegex = /([¥$€£])?\s*(-?\d[\d,]*(?:\.\d+)?)/g;
  for (const match of text.matchAll(numRegex)) {
    const fullIndex = match.index ?? 0;
    const afterChar = text[fullIndex + match[0].length] ?? '';
    // Skip if immediately followed by a shorthand unit already handled above
    if (/^(k|w|m|万|亿|%)/i.test(afterChar)) continue;

    const currencySymbol = match[1];
    let cleaned = (match[2] ?? '').replace(/,/g, '');
    const minusRel = match[0].indexOf('-');
    if (cleaned.startsWith('-') && minusRel >= 0 && isRangeDash(text, fullIndex + minusRel)) {
      cleaned = cleaned.slice(1);
    }
    if (!cleaned) continue;
    const val = Number(cleaned);
    if (!Number.isFinite(val)) continue;

    addNumericCandidate(out, seen, val, 'exact-num', cleaned);
    if (currencySymbol || cleaned.includes('.')) {
      addNumericCandidate(out, seen, Math.round(val * 100), 'cents', `${cleaned} (cents)`);
    }
  }

  return out;
}

/**
 * Parses DOM date or relative time strings into tolerance windows [startMs, endMs].
 */
export function extractDateWindows(domText: string, nowMs = Date.now()): DateWindow[] {
  const windows: DateWindow[] = [];
  const text = domText.trim();
  if (!text) return windows;

  // Just now / 刚刚
  if (/(?:^|\s)(刚刚|刚才|just now)(?:$|\s)/i.test(text)) {
    windows.push({
      startMs: nowMs - 120_000,
      endMs: nowMs + 30_000,
      label: '刚刚',
    });
  }

  // Relative Chinese/English units
  const relCn = text.match(/(\d+)\s*(秒|分钟|分|小时|天|周|个月|月|年)\s*前/);
  if (relCn) {
    const amount = Number(relCn[1]);
    const unit = relCn[2] ?? '';
    const unitMs = resolveUnitMs(unit);
    if (Number.isFinite(amount) && unitMs > 0) {
      const target = nowMs - amount * unitMs;
      const tolerance = Math.max(60_000, unitMs * 0.55);
      windows.push({
        startMs: target - tolerance,
        endMs: target + tolerance,
        label: relCn[0],
      });
    }
  }

  const relEn = text.match(/(\d+)\s*(second|sec|minute|min|hour|hr|day|week|month|year)s?\s+ago/i);
  if (relEn) {
    const amount = Number(relEn[1]);
    const unit = (relEn[2] ?? '').toLowerCase();
    const unitMs = resolveUnitMs(unit);
    if (Number.isFinite(amount) && unitMs > 0) {
      const target = nowMs - amount * unitMs;
      const tolerance = Math.max(60_000, unitMs * 0.55);
      windows.push({
        startMs: target - tolerance,
        endMs: target + tolerance,
        label: relEn[0],
      });
    }
  }

  // Explicit full date YYYY-MM-DD / YYYY/MM/DD / YYYY年MM月DD日
  const fullDateMatch = text.match(/(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})日?(?:[T\s](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (fullDateMatch) {
    const year = Number(fullDateMatch[1]);
    const month = Number(fullDateMatch[2]) - 1;
    const day = Number(fullDateMatch[3]);
    const hasTime = fullDateMatch[4] !== undefined;
    const hour = Number(fullDateMatch[4] ?? 0);
    const minute = Number(fullDateMatch[5] ?? 0);
    const second = Number(fullDateMatch[6] ?? 0);

    if (hasTime) {
      const localMs = new Date(year, month, day, hour, minute, second).getTime();
      const utcMs = Date.UTC(year, month, day, hour, minute, second);
      windows.push({ startMs: localMs - 60_000, endMs: localMs + 60_000, label: fullDateMatch[0] });
      if (utcMs !== localMs) {
        windows.push({ startMs: utcMs - 60_000, endMs: utcMs + 60_000, label: `${fullDateMatch[0]} (UTC)` });
      }
    } else {
      const dayStart = new Date(year, month, day, 0, 0, 0, 0).getTime();
      const dayEnd = new Date(year, month, day, 23, 59, 59, 999).getTime();
      // Include +/- 12h timezone buffer for UTC dates rendered in local time
      windows.push({
        startMs: dayStart - 12 * 3600_000,
        endMs: dayEnd + 12 * 3600_000,
        label: fullDateMatch[0],
      });
    }
  } else {
    // Short date MM-DD / MM月DD日 (assume current year of nowMs)
    const shortDateMatch = text.match(/(?:^|\D)(\d{1,2})[-/月](\d{1,2})日?(?:$|\D)/);
    if (shortDateMatch) {
      const refYear = new Date(nowMs).getFullYear();
      const month = Number(shortDateMatch[1]) - 1;
      const day = Number(shortDateMatch[2]);
      if (month >= 0 && month <= 11 && day >= 1 && day <= 31) {
        const dayStart = new Date(refYear, month, day, 0, 0, 0, 0).getTime();
        const dayEnd = new Date(refYear, month, day, 23, 59, 59, 999).getTime();
        windows.push({
          startMs: dayStart - 12 * 3600_000,
          endMs: dayEnd + 12 * 3600_000,
          label: shortDateMatch[0].trim(),
        });
      }
    }
  }

  return windows;
}

function resolveUnitMs(unit: string): number {
  switch (unit) {
    case '秒':
    case 'second':
    case 'sec':
      return 1_000;
    case '分钟':
    case '分':
    case 'minute':
    case 'min':
      return 60_000;
    case '小时':
    case 'hour':
    case 'hr':
      return 3_600_000;
    case '天':
    case 'day':
      return 86_400_000;
    case '周':
    case 'week':
      return 7 * 86_400_000;
    case '个月':
    case '月':
    case 'month':
      return 30 * 86_400_000;
    case '年':
    case 'year':
      return 365 * 86_400_000;
    default:
      return 0;
  }
}

/**
 * Detects whether a backend JSON primitive represents a timestamp (seconds, ms, or ISO string).
 */
export function parseBackendTimestamp(val: string | number | boolean): number | null {
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return null;
    // Unix seconds between 2001 and 2286
    if (val >= 1_000_000_000 && val < 10_000_000_000) {
      return val * 1000;
    }
    // Unix milliseconds between 2001 and 2286
    if (val >= 1_000_000_000_000 && val < 10_000_000_000_000) {
      return val;
    }
    return null;
  }

  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return null;
    if (/^\d{10}$/.test(trimmed)) {
      return Number(trimmed) * 1000;
    }
    if (/^\d{13}$/.test(trimmed)) {
      return Number(trimmed);
    }
    if (/^\d{4}-\d{2}-\d{2}(?:[T\s]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/.test(trimmed)) {
      const parsed = Date.parse(trimmed);
      return Number.isFinite(parsed) ? parsed : null;
    }
  }

  return null;
}

export function normalizeUrlForMatch(
  urlStr: string,
): { fullClean: string; pathname: string } | null {
  const trimmed = urlStr.trim();
  if (!trimmed) return null;

  const looksLikeUrl =
    /^https?:\/\//i.test(trimmed) ||
    trimmed.startsWith('//') ||
    trimmed.startsWith('/');
  if (!looksLikeUrl) return null;

  try {
    const resolved = trimmed.startsWith('//')
      ? new URL(`https:${trimmed}`)
      : trimmed.startsWith('/')
        ? new URL(`https://placeholder.local${trimmed}`)
        : new URL(trimmed);

    const pathname = resolved.pathname.replace(/\/+$/, '') || '/';
    if (trimmed.startsWith('/')) {
      return { fullClean: pathname.toLowerCase(), pathname: pathname.toLowerCase() };
    }
    const hostAndPath = `${resolved.host}${pathname}`.toLowerCase();
    return { fullClean: hostAndPath, pathname: pathname.toLowerCase() };
  } catch {
    return null;
  }
}

export function splitCompositeTokens(domText: string): string[] {
  const parts = domText
    .split(/[·|/\u2014,，、;\n\t]+|\s{2,}/)
    .map((p) => normalizeText(p))
    .filter(Boolean);

  const out: string[] = [];
  const seen = new Set<string>();
  for (const part of parts) {
    if (seen.has(part)) continue;
    const hasCjk = /[\u4e00-\u9fff]/.test(part);
    if ((hasCjk && part.length >= 2) || (!hasCjk && part.length >= 3)) {
      seen.add(part);
      out.push(part);
    }
  }
  return out;
}
