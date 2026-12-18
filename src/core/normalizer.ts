export interface NumericCandidate {
  value: number;
  kind: 'exact-num' | 'scaled' | 'percent' | 'cents' | 'duration';
  label: string;
  rangeMin?: number;
  rangeMax?: number;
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
  rangeMin?: number,
  rangeMax?: number,
): void {
  if (!Number.isFinite(value)) return;
  const rounded = Math.round(value * 10000) / 10000;
  const key = `${kind}:${rounded}`;
  if (seen.has(key)) return;
  seen.add(key);
  out.push({
    value: rounded,
    kind,
    label,
    ...(rangeMin !== undefined && rangeMax !== undefined ? { rangeMin, rangeMax } : {}),
  });
}

function isRangeDash(text: string, minusIndex: number): boolean {
  const before = text.slice(0, minusIndex);
  return /[\d%kKwWmM万亿]\s*$/.test(before);
}

const CLOCK_OR_DATE_CONTEXT_RE = /(?:昨天|今天|前天|前|ago|AM|PM|年|月|日|\d{4}[-/]\d{1,2})/i;
const DURATION_RE = /(?<!\d)(?:(\d{1,2}):)?([0-5]?\d):([0-5]\d)(?!\d)/g;

export function extractDurationSeconds(text: string): NumericCandidate[] {
  const trimmed = text.trim();
  if (!trimmed || CLOCK_OR_DATE_CONTEXT_RE.test(trimmed)) return [];
  const out: NumericCandidate[] = [];
  const seen = new Set<string>();

  for (const match of trimmed.matchAll(DURATION_RE)) {
    const hasHours = match[1] !== undefined;
    if (!hasHours && trimmed.length > 24) continue;
    const h = Number(match[1] ?? 0);
    const m = Number(match[2] ?? 0);
    const s = Number(match[3] ?? 0);
    const totalSec = h * 3600 + m * 60 + s;
    if (totalSec > 0) {
      addNumericCandidate(out, seen, totalSec, 'duration', match[0]);
    }
  }
  return out;
}

function isProseLikeText(text: string): boolean {
  const cjkCount = (text.match(/[\u4e00-\u9fff]/g) ?? []).length;
  const asciiWords = (text.match(/[A-Za-z]{2,}/g) ?? []).length;
  return cjkCount >= 5 || asciiWords >= 4;
}

/**
 * Extracts numeric interpretations from DOM strings such as:
 * "¥15,000.00", "15k", "15K-25K", "1.5万", "33.8万", "94.6%", "12,840", "09:09".
 */
export function extractNumericCandidates(domText: string): NumericCandidate[] {
  const out: NumericCandidate[] = [];
  const seen = new Set<string>();
  const text = domText.trim();
  if (!text) return out;

  // 0. Media durations such as "09:09" or "1:05:12"
  const durations = extractDurationSeconds(text);
  for (const d of durations) {
    addNumericCandidate(out, seen, d.value, 'duration', d.label);
  }
  if (/^(?:\d{1,2}:)?[0-5]?\d:[0-5]\d$/.test(text)) {
    return out;
  }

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

  // 2. Shorthand numbers: k / w / 万 / 亿 / m (with rounding/truncation interval bounds)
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
    const dotIdx = numStr.indexOf('.');
    const decimals = dotIdx >= 0 ? numStr.length - dotIdx - 1 : 0;
    const step = multiplier / 10 ** decimals;
    let rangeMin: number | undefined;
    let rangeMax: number | undefined;
    if (step >= 10 && Math.abs(scaled) >= step) {
      if (scaled >= 0) {
        rangeMin = Math.max(0, scaled - 0.5 * step);
        rangeMax = scaled + step - 1;
      } else {
        rangeMin = scaled - step + 1;
        rangeMax = Math.min(0, scaled + 0.5 * step);
      }
    }

    addNumericCandidate(out, seen, scaled, 'scaled', `${numStr}${unit}`, rangeMin, rangeMax);
    if (/[¥$€£]/.test(match[0])) {
      addNumericCandidate(out, seen, Math.round(scaled * 100), 'cents', `${numStr}${unit} (cents)`);
    }
  }

  // Suppress bare integer extraction on date/relative-time strings and long prose headlines
  const looksLikeDateText = extractDateWindows(text).length > 0 && !/[¥$€£%]/.test(text);
  const proseLike = isProseLikeText(text);

  // 3. Currency / plain formatted numbers: "¥2,580.00", "12,840", "15000"
  const numRegex = /([¥$€£])?\s*(-?\d[\d,]*(?:\.\d+)?)/g;
  for (const match of text.matchAll(numRegex)) {
    const fullIndex = match.index ?? 0;
    const afterChar = text[fullIndex + match[0].length] ?? '';
    // Skip if immediately followed by a shorthand unit already handled above
    if (/^(k|w|m|万|亿|%)/i.test(afterChar)) continue;

    const currencySymbol = match[1];
    if (!currencySymbol && (looksLikeDateText || proseLike)) continue;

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

const EN_MONTHS: Record<string, number> = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11,
};

const EN_MONTH_PATTERN =
  'Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t|tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?';
const EN_MONTH_DAY_RE = new RegExp(`\\b(${EN_MONTH_PATTERN})\\s+(\\d{1,2})(?:,?\\s+(\\d{4}))?\\b`, 'i');
const EN_DAY_MONTH_RE = new RegExp(`\\b(\\d{1,2})\\s+(${EN_MONTH_PATTERN})(?:,?\\s+(\\d{4}))?\\b`, 'i');

function pushDayOrTimeWindow(
  windows: DateWindow[],
  year: number,
  month: number,
  day: number,
  label: string,
  hour?: number,
  minute?: number,
): void {
  if (hour !== undefined && minute !== undefined) {
    const localMs = new Date(year, month, day, hour, minute, 0).getTime();
    const utcMs = Date.UTC(year, month, day, hour, minute, 0);
    windows.push({ startMs: localMs - 120_000, endMs: localMs + 120_000, label });
    if (utcMs !== localMs) {
      windows.push({ startMs: utcMs - 120_000, endMs: utcMs + 120_000, label: `${label} (UTC)` });
    }
    return;
  }
  const dayStart = new Date(year, month, day, 0, 0, 0, 0).getTime();
  const dayEnd = new Date(year, month, day, 23, 59, 59, 999).getTime();
  windows.push({
    startMs: dayStart - 12 * 3600_000,
    endMs: dayEnd + 12 * 3600_000,
    label,
  });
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

  // Natural relative words: today / yesterday / last week / last month / last year
  const refDate = new Date(nowMs);
  const clockMatch = text.match(/(?:^|\D)(\d{1,2}):(\d{2})(?::\d{2})?(?:$|\D)/);
  const clockHour = clockMatch ? Number(clockMatch[1]) : undefined;
  const clockMin = clockMatch ? Number(clockMatch[2]) : undefined;
  const validClock =
    clockHour !== undefined &&
    clockMin !== undefined &&
    clockHour >= 0 &&
    clockHour <= 23 &&
    clockMin >= 0 &&
    clockMin <= 59;

  if (/(?:今天|\btoday\b)/i.test(text)) {
    pushDayOrTimeWindow(
      windows,
      refDate.getFullYear(),
      refDate.getMonth(),
      refDate.getDate(),
      '今天',
      validClock ? clockHour : undefined,
      validClock ? clockMin : undefined,
    );
  }

  if (/(?:昨天|\byesterday\b)/i.test(text)) {
    const y = new Date(nowMs - 86_400_000);
    pushDayOrTimeWindow(
      windows,
      y.getFullYear(),
      y.getMonth(),
      y.getDate(),
      '昨天',
      validClock ? clockHour : undefined,
      validClock ? clockMin : undefined,
    );
  }

  if (/前天/.test(text)) {
    const d = new Date(nowMs - 2 * 86_400_000);
    pushDayOrTimeWindow(windows, d.getFullYear(), d.getMonth(), d.getDate(), '前天');
  }

  if (/(?:上周|\blast\s+week\b)/i.test(text)) {
    windows.push({
      startMs: nowMs - 14 * 86_400_000,
      endMs: nowMs - 4 * 86_400_000,
      label: 'last week',
    });
  }

  if (/(?:上个月|上月|\blast\s+month\b)/i.test(text)) {
    windows.push({
      startMs: nowMs - 65 * 86_400_000,
      endMs: nowMs - 18 * 86_400_000,
      label: 'last month',
    });
  }

  if (/(?:去年|\blast\s+year\b)/i.test(text)) {
    const prevYear = refDate.getFullYear() - 1;
    const startMs = new Date(prevYear, 0, 1, 0, 0, 0, 0).getTime() - 12 * 3600_000;
    const endMs = new Date(prevYear, 11, 31, 23, 59, 59, 999).getTime() + 12 * 3600_000;
    windows.push({ startMs, endMs, label: 'last year' });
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
    // English month-name date: "Dec 16, 2026", "Dec 16", "16 Dec 2026", "16 Dec"
    const enMonthDay = text.match(EN_MONTH_DAY_RE);
    const enDayMonth = text.match(EN_DAY_MONTH_RE);
    if (enMonthDay || enDayMonth) {
      const monthName = (enMonthDay ? enMonthDay[1] : enDayMonth![2])!.toLowerCase();
      const day = Number(enMonthDay ? enMonthDay[2] : enDayMonth![1]);
      const explicitYear = (enMonthDay ? enMonthDay[3] : enDayMonth![3]) ?? '';
      const month = EN_MONTHS[monthName];
      const label = (enMonthDay ? enMonthDay[0] : enDayMonth![0])!;
      if (month !== undefined && day >= 1 && day <= 31) {
        if (explicitYear) {
          pushDayOrTimeWindow(windows, Number(explicitYear), month, day, label);
        } else {
          const refYear = refDate.getFullYear();
          pushDayOrTimeWindow(windows, refYear, month, day, label);
          const candidateEnd = new Date(refYear, month, day, 23, 59, 59, 999).getTime();
          if (candidateEnd - nowMs > 2 * 86_400_000) {
            pushDayOrTimeWindow(windows, refYear - 1, month, day, label);
          }
        }
      }
    } else {
      // Short date MM-DD / MM月DD日 (assume current year of nowMs)
      const shortDateMatch = text.match(/(?:^|\D)(\d{1,2})[-/月](\d{1,2})日?(?:$|\D)/);
      if (shortDateMatch) {
        const refYear = refDate.getFullYear();
        const month = Number(shortDateMatch[1]) - 1;
        const day = Number(shortDateMatch[2]);
        if (month >= 0 && month <= 11 && day >= 1 && day <= 31) {
          pushDayOrTimeWindow(windows, refYear, month, day, shortDateMatch[0].trim());
        }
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
