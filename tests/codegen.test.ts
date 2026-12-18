import { describe, expect, it } from 'vitest';
import {
  generateCurl,
  generateFetchTs,
  generatePythonRequests,
  hasSensitiveHeaders,
} from '../src/core/codegen';
import type { CapturedApiRecord } from '../src/core/types';

const samplePost: CapturedApiRecord = {
  id: 'req-1',
  url: 'https://api.example.com/v1/jobs/search',
  pathname: '/v1/jobs/search',
  method: 'POST',
  status: 200,
  durationMs: 42,
  timestamp: 1700000000000,
  source: 'fetch',
  requestHeaders: {
    'Content-Type': 'application/json',
    Authorization: 'Bearer tok_123',
    'X-API-Key': 'secret_abc',
    Host: 'api.example.com',
    'User-Agent': 'Mozilla/5.0',
    'sec-ch-ua': '"Chromium";v="130"',
  },
  requestBody: JSON.stringify({ city: "Xi'an", page: 1 }),
  responseHeaders: { 'content-type': 'application/json' },
  responseData: { ok: true },
};

describe('codegen', () => {
  it('generates clean POSIX cURL stripping noisy browser headers and redacting auth by default', () => {
    const curl = generateCurl(samplePost);
    expect(curl).toContain("curl -X POST 'https://api.example.com/v1/jobs/search'");
    expect(curl).toContain("-H 'Authorization: Bearer <REDACTED>'");
    expect(curl).toContain("-H 'X-API-Key: <REDACTED>'");
    expect(curl).not.toContain('tok_123');
    expect(curl).not.toContain('secret_abc');
    expect(curl).toContain("-H 'Content-Type: application/json'");
    expect(curl).not.toContain('sec-ch-ua');
    expect(curl).not.toContain('User-Agent');
    expect(curl).toContain("Xi'\\''an");
  });

  it('allows explicit opt-in to include raw sensitive headers', () => {
    const curl = generateCurl(samplePost, { redactSensitive: false });
    expect(curl).toContain("-H 'Authorization: Bearer tok_123'");
    expect(curl).toContain("-H 'X-API-Key: secret_abc'");

    const ts = generateFetchTs(samplePost, { redactSensitive: false });
    expect(ts).toContain('"Authorization": "Bearer tok_123"');
  });

  it('generates TypeScript fetch and Python requests snippets with redaction by default', () => {
    const ts = generateFetchTs(samplePost);
    expect(ts).toContain('await fetch("https://api.example.com/v1/jobs/search"');
    expect(ts).toContain('"Authorization": "Bearer <REDACTED>"');
    expect(ts).not.toContain('tok_123');

    const py = generatePythonRequests(samplePost);
    expect(py).toContain('import requests');
    expect(py).toContain('json=payload');
    expect(py).toContain('requests.request("POST", url, headers=headers, json=payload');
    expect(py).not.toContain('tok_123');
    expect(py).toContain('"X-API-Key": "<REDACTED>"');
  });

  it('detects sensitive headers excluding ignored browser headers', () => {
    expect(hasSensitiveHeaders(samplePost.requestHeaders)).toBe(true);
    expect(hasSensitiveHeaders({ Cookie: 'sid=1', 'Content-Type': 'application/json' })).toBe(false);
  });
});
