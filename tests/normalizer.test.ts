import { describe, expect, it } from 'vitest';
import {
  extractDateWindows,
  extractNumericCandidates,
  normalizeText,
  normalizeUrlForMatch,
  parseBackendTimestamp,
  splitCompositeTokens,
} from '../src/core/normalizer';

describe('normalizer', () => {
  it('normalizes whitespace and case', () => {
    expect(normalizeText('  Hello   World \n ')).toBe('hello world');
  });

  it('extracts currency, shorthand, range, and percentage numeric candidates', () => {
    const salaryVals = extractNumericCandidates('15K-25K').map((c) => c.value);
    expect(salaryVals).toContain(15000);
    expect(salaryVals).toContain(25000);

    const cnSalary = extractNumericCandidates('1.5万').map((c) => c.value);
    expect(cnSalary).toContain(15000);

    const currency = extractNumericCandidates('¥2,580.00');
    expect(currency.map((c) => c.value)).toContain(2580);
    expect(currency.map((c) => c.value)).toContain(258000);

    const pct = extractNumericCandidates('94.6%').map((c) => c.value);
    expect(pct).toContain(94.6);
    expect(pct).toContain(0.946);

    const plain = extractNumericCandidates('12,840').map((c) => c.value);
    expect(plain).toContain(12840);
  });

  it('matches relative time strings and backend epoch timestamps', () => {
    const now = Date.UTC(2026, 11, 10, 8, 0, 0);
    const twoHoursAgo = now - 2 * 3_600_000;
    const windows = extractDateWindows('2小时前', now);
    expect(windows.length).toBeGreaterThan(0);
    const win = windows[0]!;
    expect(twoHoursAgo).toBeGreaterThanOrEqual(win.startMs);
    expect(twoHoursAgo).toBeLessThanOrEqual(win.endMs);

    expect(parseBackendTimestamp(Math.floor(twoHoursAgo / 1000))).toBe(Math.floor(twoHoursAgo / 1000) * 1000);
    expect(parseBackendTimestamp('2026-12-10T06:00:00Z')).toBe(Date.UTC(2026, 11, 10, 6, 0, 0));
  });

  it('normalizes URLs and splits composite tokens', () => {
    const urlInfo = normalizeUrlForMatch('https://cdn.example.com/avatars/u1.png?w=120');
    expect(urlInfo).toEqual({
      fullClean: 'cdn.example.com/avatars/u1.png',
      pathname: '/avatars/u1.png',
    });

    expect(splitCompositeTokens('杭州 · 15K-25K · 本科')).toEqual([
      '杭州',
      '15k-25k',
      '本科',
    ]);
  });
});
