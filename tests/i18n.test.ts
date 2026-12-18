import { describe, expect, it } from 'vitest';
import { MESSAGES, formatMatchReason, t } from '../src/core/i18n';
import type { TraceMatch } from '../src/core/types';

describe('i18n', () => {
  it('keeps English and Chinese message keys strictly aligned and non-empty', () => {
    const enKeys = Object.keys(MESSAGES.en).sort();
    const zhKeys = Object.keys(MESSAGES.zh).sort();
    expect(zhKeys).toEqual(enKeys);

    for (const key of enKeys) {
      expect(MESSAGES.en[key as keyof typeof MESSAGES.en].trim().length).toBeGreaterThan(0);
      expect(MESSAGES.zh[key as keyof typeof MESSAGES.zh].trim().length).toBeGreaterThan(0);
    }
  });

  it('interpolates parameters cleanly in both locales', () => {
    expect(t('en', 'app.banner.mocked', { count: 3 })).toBe(
      '3 request(s) on this page served Mock data',
    );
    expect(t('zh', 'app.banner.mocked', { count: 3 })).toBe('本页有 3 个请求使用了 Mock 数据');
  });

  it('formats matchReason in English and preserves Chinese matchReason', () => {
    const match: TraceMatch = {
      apiId: 'a1',
      source: 'fetch',
      method: 'GET',
      url: 'https://x.com/api/jobs',
      pathname: '/api/jobs',
      status: 200,
      timestamp: 1,
      jsonPath: '$.data.list[2].degree',
      rawValue: '本科',
      confidence: 'exact',
      score: 112,
      matchedDomText: '本科',
      matchReason: '文字完全一致，且同一条数据的其他字段也出现在附近',
      parentPreview: { degree: '本科' },
    };

    expect(formatMatchReason(match, 'zh')).toBe(match.matchReason);
    expect(formatMatchReason(match, 'en')).toBe(
      'Exact text match + sibling fields matched nearby',
    );
  });
});
