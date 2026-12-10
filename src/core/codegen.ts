import type { CapturedApiRecord } from './types';

const IGNORED_HEADERS = new Set([
  'host',
  'connection',
  'content-length',
  'accept-encoding',
  'user-agent',
  'origin',
  'referer',
  'cookie',
  'sec-ch-ua',
  'sec-ch-ua-mobile',
  'sec-ch-ua-platform',
  'sec-fetch-dest',
  'sec-fetch-mode',
  'sec-fetch-site',
  'sec-fetch-user',
  'pragma',
  'cache-control',
]);

function filterHeaders(headers: Record<string, string>): Array<[string, string]> {
  return Object.entries(headers)
    .filter(([key]) => !IGNORED_HEADERS.has(key.toLowerCase()))
    .sort(([a], [b]) => a.localeCompare(b));
}

function escapeShellSingleQuote(str: string): string {
  return `'${str.replace(/'/g, "'\\''")}'`;
}

export function generateCurl(record: CapturedApiRecord): string {
  const method = record.method.toUpperCase();
  const lines: string[] = [`curl -X ${method} ${escapeShellSingleQuote(record.url)}`];

  for (const [k, v] of filterHeaders(record.requestHeaders)) {
    lines.push(`  -H ${escapeShellSingleQuote(`${k}: ${v}`)}`);
  }

  if (record.requestBody && method !== 'GET' && method !== 'HEAD') {
    lines.push(`  -d ${escapeShellSingleQuote(record.requestBody)}`);
  }

  return lines.join(' \\\n');
}

export function generateFetchTs(record: CapturedApiRecord): string {
  const method = record.method.toUpperCase();
  const headers = filterHeaders(record.requestHeaders);
  const hasHeaders = headers.length > 0;
  const hasBody = Boolean(record.requestBody && method !== 'GET' && method !== 'HEAD');

  const initLines: string[] = [`  method: ${JSON.stringify(method)},`];
  if (hasHeaders) {
    initLines.push('  headers: {');
    for (const [k, v] of headers) {
      initLines.push(`    ${JSON.stringify(k)}: ${JSON.stringify(v)},`);
    }
    initLines.push('  },');
  }
  if (hasBody && record.requestBody) {
    initLines.push(`  body: ${JSON.stringify(record.requestBody)},`);
  }

  return [
    `const response = await fetch(${JSON.stringify(record.url)}, {`,
    ...initLines,
    '});',
    'if (!response.ok) {',
    '  throw new Error(`HTTP ${response.status}`);',
    '}',
    'const data = await response.json();',
    'console.log(data);',
  ].join('\n');
}

export function generatePythonRequests(record: CapturedApiRecord): string {
  const method = record.method.toUpperCase();
  const headers = filterHeaders(record.requestHeaders);
  const lines: string[] = ['import requests', ''];

  lines.push(`url = ${JSON.stringify(record.url)}`);

  if (headers.length > 0) {
    lines.push('headers = {');
    for (const [k, v] of headers) {
      lines.push(`    ${JSON.stringify(k)}: ${JSON.stringify(v)},`);
    }
    lines.push('}');
  }

  let bodyArg = '';
  if (record.requestBody && method !== 'GET' && method !== 'HEAD') {
    try {
      const parsed = JSON.parse(record.requestBody);
      lines.push(`payload = ${JSON.stringify(parsed, null, 4)}`);
      bodyArg = ', json=payload';
    } catch {
      lines.push(`data = ${JSON.stringify(record.requestBody)}`);
      bodyArg = ', data=data';
    }
  }

  const headerArg = headers.length > 0 ? ', headers=headers' : '';
  lines.push(
    `response = requests.request(${JSON.stringify(method)}, url${headerArg}${bodyArg}, timeout=15)`,
  );
  lines.push('response.raise_for_status()');
  lines.push('print(response.json())');
  return lines.join('\n');
}
