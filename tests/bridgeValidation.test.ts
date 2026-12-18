import { describe, expect, it } from 'vitest';
import {
  isSafePropKey,
  sanitizeCapturedRecord,
  sanitizeMockRules,
  sanitizeStringRecord,
} from '../src/core/bridgeValidation';

describe('bridgeValidation', () => {
  it('blocks prototype-polluting keys in string records', () => {
    expect(isSafePropKey('__proto__')).toBe(false);
    expect(isSafePropKey('constructor')).toBe(false);
    expect(isSafePropKey('prototype')).toBe(false);
    expect(isSafePropKey('content-type')).toBe(true);

    const parsed = JSON.parse(
      '{"__proto__":"bad","constructor":"bad","content-type":"application/json","badNum":123}',
    );
    const cleaned = sanitizeStringRecord(parsed);
    expect(Object.keys(cleaned)).toEqual(['content-type']);
    expect(cleaned['content-type']).toBe('application/json');
    expect(({} as Record<string, unknown>).bad).toBeUndefined();
  });

  it('sanitizes valid captured records including status 0 network failures', () => {
    const ok = sanitizeCapturedRecord({
      id: 'api-1',
      url: 'https://api.example.com/jobs',
      pathname: '/jobs',
      method: 'GET',
      status: 200,
      durationMs: 24.6,
      timestamp: 1700000000000,
      source: 'fetch',
      requestHeaders: { Authorization: 'Bearer abc', __proto__: 'evil' },
      responseHeaders: { 'content-type': 'application/json' },
      responseData: { items: [1, 2] },
    });

    expect(ok).not.toBeNull();
    expect(ok?.durationMs).toBe(25);
    expect(ok?.requestHeaders).toEqual({ Authorization: 'Bearer abc' });

    const failed = sanitizeCapturedRecord({
      id: 'api-err',
      url: 'https://api.example.com/down',
      pathname: '/down',
      method: 'POST',
      status: 0,
      durationMs: 120,
      timestamp: 1700000000001,
      source: 'xhr',
      requestHeaders: {},
      responseHeaders: {},
      responseData: null,
      errorMessage: 'Network error',
      nonJsonBody: '<html>502 Bad Gateway</html>',
    });

    expect(failed?.status).toBe(0);
    expect(failed?.responseData).toBeNull();
    expect(failed?.errorMessage).toBe('Network error');
    expect(failed?.nonJsonBody).toContain('502 Bad Gateway');

    const sseIframe = sanitizeCapturedRecord({
      id: 'sse-1',
      url: 'https://api.example.com/chat',
      pathname: '/chat',
      method: 'POST',
      status: 200,
      durationMs: 120,
      timestamp: 1700000000002,
      source: 'sse',
      frameUrl: 'https://app.example.com/embed/widget',
      requestHeaders: {},
      responseHeaders: { 'content-type': 'text/event-stream' },
      responseData: { eventCount: 2, text: 'hi' },
    });
    expect(sseIframe?.source).toBe('sse');
    expect(sseIframe?.frameUrl).toBe('https://app.example.com/embed/widget');
  });

  it('rejects malformed captured records', () => {
    expect(sanitizeCapturedRecord(null)).toBeNull();
    expect(sanitizeCapturedRecord([])).toBeNull();
    expect(sanitizeCapturedRecord({ id: 'x', url: '', pathname: '/', method: 'GET', status: 200, durationMs: 1, timestamp: 1, source: 'fetch' })).toBeNull();
    expect(sanitizeCapturedRecord({ id: 'x', url: 'https://a.com', pathname: '/', method: 'GET', status: 999, durationMs: 1, timestamp: 1, source: 'fetch' })).toBeNull();
    expect(sanitizeCapturedRecord({ id: 'x', url: 'https://a.com', pathname: '/', method: 'GET', status: 200, durationMs: -1, timestamp: 1, source: 'fetch' })).toBeNull();
    expect(sanitizeCapturedRecord({ id: 'x', url: 'https://a.com', pathname: '/', method: 'GET', status: 200, durationMs: 1, timestamp: 1, source: 'websocket' })).toBeNull();
  });

  it('sanitizes mock rules, clamps bounds, and caps maxRules', () => {
    const rules = sanitizeMockRules([
      null,
      { id: 'missing-url', enabled: true },
      {
        id: 'r1',
        enabled: true,
        urlPattern: '/api/jobs',
        jsonPath: '$.total',
        valueJson: '0',
        delayMs: 999999,
        statusOverride: 503,
        bypassNetwork: true,
        createdAt: 100,
      },
      {
        id: 'r2',
        enabled: false,
        urlPattern: '/api/user',
        jsonPath: '',
        valueJson: '',
        statusOverride: 101,
      },
    ]);

    expect(rules).toHaveLength(2);
    expect(rules[0]?.delayMs).toBe(30_000);
    expect(rules[0]?.statusOverride).toBe(503);
    expect(rules[1]?.statusOverride).toBeUndefined();

    const many = Array.from({ length: 10 }, (_, i) => ({
      id: `m-${i}`,
      enabled: true,
      urlPattern: `/api/${i}`,
    }));
    expect(sanitizeMockRules(many, 4)).toHaveLength(4);
  });
});
