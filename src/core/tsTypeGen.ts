const IDENTIFIER_RE = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
const MAX_ARRAY_SAMPLE = 50;
const MAX_INFER_DEPTH = 10;

type InferredType =
  | { kind: 'primitive'; name: 'string' | 'number' | 'boolean' | 'null' | 'unknown' }
  | { kind: 'array'; element: InferredType }
  | { kind: 'object'; fields: Map<string, { type: InferredType; optional: boolean }> }
  | { kind: 'union'; variants: InferredType[] };

function toPascalCase(raw: string): string {
  const parts = raw
    .replace(/[^A-Za-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return '';
  return parts
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join('');
}

export function inferRootTypeName(pathname: string, operationName?: string): string {
  if (operationName && operationName.trim()) {
    const first = operationName.split(',')[0]?.trim() ?? '';
    const pascal = toPascalCase(first);
    if (pascal) {
      return pascal.endsWith('Response') ? pascal : `${pascal}Response`;
    }
  }

  if (pathname.startsWith('script#') || pathname.startsWith('script[') || pathname.startsWith('window.')) {
    const cleaned = pathname
      .replace(/^(script#|script\[[^\]]*\]|window\.)/, (m) => {
        const attrMatch = m.match(/data-target="([^"]+)"/);
        return attrMatch?.[1] ?? '';
      })
      .replace(/^_+/, '')
      .replace(/_+$/, '');
    const pascal = toPascalCase(cleaned);
    return pascal ? `${pascal}Payload` : 'SsrPayload';
  }

  const segments = pathname
    .split('/')
    .map((s) => s.trim())
    .filter((s) => Boolean(s) && !/^\d+$/.test(s) && !/^v\d+$/i.test(s));

  const last = segments[segments.length - 1];
  const pascal = last ? toPascalCase(last) : '';
  return pascal ? `${pascal}Response` : 'ApiResponse';
}

function typeSignature(t: InferredType): string {
  switch (t.kind) {
    case 'primitive':
      return t.name;
    case 'array':
      return `arr<${typeSignature(t.element)}>`;
    case 'object': {
      const keys = Array.from(t.fields.entries())
        .map(([k, f]) => `${k}${f.optional ? '?' : ''}:${typeSignature(f.type)}`)
        .sort()
        .join(',');
      return `{${keys}}`;
    }
    case 'union':
      return t.variants.map(typeSignature).sort().join('|');
  }
}

function mergeTypes(a: InferredType, b: InferredType): InferredType {
  if (typeSignature(a) === typeSignature(b)) return a;

  if (a.kind === 'array' && b.kind === 'array') {
    return { kind: 'array', element: mergeTypes(a.element, b.element) };
  }

  if (a.kind === 'object' && b.kind === 'object') {
    const merged = new Map<string, { type: InferredType; optional: boolean }>();
    const allKeys = new Set([...a.fields.keys(), ...b.fields.keys()]);
    for (const key of allKeys) {
      const fa = a.fields.get(key);
      const fb = b.fields.get(key);
      if (fa && fb) {
        merged.set(key, {
          type: mergeTypes(fa.type, fb.type),
          optional: fa.optional || fb.optional,
        });
      } else if (fa) {
        merged.set(key, { type: fa.type, optional: true });
      } else if (fb) {
        merged.set(key, { type: fb.type, optional: true });
      }
    }
    return { kind: 'object', fields: merged };
  }

  const flatVariants: InferredType[] = [];
  const pushUnique = (item: InferredType) => {
    if (item.kind === 'union') {
      for (const v of item.variants) pushUnique(v);
      return;
    }
    const sig = typeSignature(item);
    if (!flatVariants.some((existing) => typeSignature(existing) === sig)) {
      // Collapse with existing object if both are objects
      if (item.kind === 'object') {
        const objIdx = flatVariants.findIndex((x) => x.kind === 'object');
        if (objIdx >= 0) {
          flatVariants[objIdx] = mergeTypes(flatVariants[objIdx]!, item);
          return;
        }
      }
      if (item.kind === 'array') {
        const arrIdx = flatVariants.findIndex((x) => x.kind === 'array');
        if (arrIdx >= 0) {
          flatVariants[arrIdx] = mergeTypes(flatVariants[arrIdx]!, item);
          return;
        }
      }
      flatVariants.push(item);
    }
  };

  pushUnique(a);
  pushUnique(b);

  if (flatVariants.length === 1) return flatVariants[0]!;
  return { kind: 'union', variants: flatVariants };
}

function inferValueType(value: unknown, depth: number): InferredType {
  if (depth > MAX_INFER_DEPTH) {
    return { kind: 'primitive', name: 'unknown' };
  }
  if (value === null) return { kind: 'primitive', name: 'null' };
  if (typeof value === 'string') return { kind: 'primitive', name: 'string' };
  if (typeof value === 'number') return { kind: 'primitive', name: 'number' };
  if (typeof value === 'boolean') return { kind: 'primitive', name: 'boolean' };

  if (Array.isArray(value)) {
    if (value.length === 0) {
      return { kind: 'array', element: { kind: 'primitive', name: 'unknown' } };
    }
    const sample = value.slice(0, MAX_ARRAY_SAMPLE);
    let merged = inferValueType(sample[0], depth + 1);
    for (let i = 1; i < sample.length; i++) {
      merged = mergeTypes(merged, inferValueType(sample[i], depth + 1));
    }
    return { kind: 'array', element: merged };
  }

  if (typeof value === 'object') {
    const fields = new Map<string, { type: InferredType; optional: boolean }>();
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      fields.set(key, {
        type: inferValueType(val, depth + 1),
        optional: false,
      });
    }
    return { kind: 'object', fields };
  }

  return { kind: 'primitive', name: 'unknown' };
}

function formatKey(key: string): string {
  return IDENTIFIER_RE.test(key) ? key : JSON.stringify(key);
}

function formatType(t: InferredType, indentLevel: number): string {
  const pad = '  '.repeat(indentLevel);
  const innerPad = '  '.repeat(indentLevel + 1);

  switch (t.kind) {
    case 'primitive':
      return t.name;
    case 'array': {
      const elemStr = formatType(t.element, indentLevel);
      if (t.element.kind === 'union') {
        return `(${elemStr})[]`;
      }
      return `${elemStr}[]`;
    }
    case 'union':
      return t.variants.map((v) => formatType(v, indentLevel)).join(' | ');
    case 'object': {
      if (t.fields.size === 0) return 'Record<string, unknown>';
      const lines: string[] = ['{'];
      for (const [key, field] of t.fields.entries()) {
        const opt = field.optional ? '?' : '';
        lines.push(`${innerPad}${formatKey(key)}${opt}: ${formatType(field.type, indentLevel + 1)};`);
      }
      lines.push(`${pad}}`);
      return lines.join('\n');
    }
  }
}

export function generateTsInterface(
  data: unknown,
  rootName = 'ApiResponse',
): string {
  const safeName = toPascalCase(rootName) || 'ApiResponse';
  const inferred = inferValueType(data, 0);

  if (inferred.kind === 'object') {
    if (inferred.fields.size === 0) {
      return `export interface ${safeName} {\n  [key: string]: unknown;\n}`;
    }
    const body = formatType(inferred, 0);
    return `export interface ${safeName} ${body}`;
  }

  return `export type ${safeName} = ${formatType(inferred, 0)};`;
}
