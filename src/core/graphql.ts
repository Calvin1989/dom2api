const NAMED_OP_RE = /\b(?:query|mutation|subscription)\s+([A-Za-z_][A-Za-z0-9_]*)/;
const ANON_FIRST_FIELD_RE = /(?:^|\{)\s*(?:[A-Za-z_][A-Za-z0-9_]*\s*:\s*)?([A-Za-z_][A-Za-z0-9_]*)\s*(?:\(|\{)/;

function extractOperationFromEntry(
  entry: unknown,
  isGraphqlUrl: boolean,
): string | null {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
  const obj = entry as Record<string, unknown>;

  const hasQuery = typeof obj.query === 'string' && obj.query.trim().length > 0;
  const hasOpAndVars =
    typeof obj.operationName === 'string' &&
    obj.operationName.trim().length > 0 &&
    ('variables' in obj || 'extensions' in obj || isGraphqlUrl);

  if (!hasQuery && !hasOpAndVars) return null;

  if (typeof obj.operationName === 'string' && obj.operationName.trim().length > 0) {
    return obj.operationName.trim();
  }

  if (typeof obj.query === 'string') {
    const queryStr = obj.query.trim();
    const namedMatch = queryStr.match(NAMED_OP_RE);
    if (namedMatch?.[1]) return namedMatch[1];

    // Anonymous query such as `{ viewer { login } }`
    const braceIdx = queryStr.indexOf('{');
    if (braceIdx >= 0) {
      const inner = queryStr.slice(braceIdx);
      const anonMatch = inner.match(ANON_FIRST_FIELD_RE);
      if (anonMatch?.[1] && !/^(query|mutation|subscription|fragment)$/.test(anonMatch[1])) {
        return anonMatch[1];
      }
    }
  }

  return null;
}

export function extractGraphqlOperation(
  url: string,
  method: string,
  requestBody?: string,
): string | null {
  const isGraphqlUrl = /graphql/i.test(url);

  if (requestBody && requestBody.trim().length > 0) {
    try {
      const parsed: unknown = JSON.parse(requestBody);
      if (Array.isArray(parsed)) {
        const names = parsed
          .map((item) => extractOperationFromEntry(item, isGraphqlUrl))
          .filter((name): name is string => Boolean(name));
        if (names.length === 0) return null;
        if (names.length <= 2) return names.join(', ');
        return `${names[0]}, ${names[1]} (+${names.length - 2})`;
      }

      const single = extractOperationFromEntry(parsed, isGraphqlUrl);
      if (single) return single;
    } catch {
      // Non-JSON body
    }
  }

  if (method.toUpperCase() === 'GET') {
    try {
      const parsedUrl = new URL(url, 'http://localhost');
      const opParam = parsedUrl.searchParams.get('operationName');
      const queryParam = parsedUrl.searchParams.get('query');
      if (opParam && opParam.trim() && (isGraphqlUrl || queryParam)) {
        return opParam.trim();
      }
      if (queryParam && isGraphqlUrl) {
        return extractOperationFromEntry({ query: queryParam }, true);
      }
    } catch {
      // Invalid URL
    }
  }

  return null;
}
