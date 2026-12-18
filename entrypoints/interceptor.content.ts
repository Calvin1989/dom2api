import { getBridgeTargetOrigin, sanitizeMockRules } from '../src/core/bridgeValidation';
import { extractGraphqlOperation } from '../src/core/graphql';
import {
  applyMockRules,
  findBypassRule,
  getMatchingDelayMs,
  hasCandidateMock,
} from '../src/core/mockEngine';
import { scanSsrPayloads } from '../src/core/ssrScanner';
import { parseSseStreamText } from '../src/core/sseParser';
import {
  BRIDGE_CHANNEL,
  type BridgeMessage,
  type CapturedApiRecord,
  type MockRule,
} from '../src/core/types';

const MAX_BODY_BYTES = 2 * 1024 * 1024;
const MAX_PENDING_RECORDS = 100;
const LOCAL_MOCK_CACHE_KEY = '__DOM2API_MOCK_CACHE_V1__';

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `api_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function getSafeOrigin(): string {
  try {
    return window.location.origin;
  } catch {
    return '';
  }
}

function loadCachedMocks(currentOrigin: string): MockRule[] {
  if (!currentOrigin || currentOrigin === 'null') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_MOCK_CACHE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return sanitizeMockRules(parsed).filter((r) => r.scopeOrigin === currentOrigin);
  } catch {
    return [];
  }
}

function persistCachedMocks(rules: MockRule[], currentOrigin: string): void {
  if (!currentOrigin || currentOrigin === 'null') return;
  try {
    // Only cache rules explicitly scoped to this origin so global rules never leak to host pages.
    const relevant = rules.filter(
      (r) => r.enabled && Boolean(r.scopeOrigin) && r.scopeOrigin === currentOrigin,
    );
    if (relevant.length === 0) {
      window.localStorage.removeItem(LOCAL_MOCK_CACHE_KEY);
    } else {
      window.localStorage.setItem(LOCAL_MOCK_CACHE_KEY, JSON.stringify(relevant));
    }
  } catch {
    // Ignore storage quota or sandbox restrictions (e.g. data: URLs)
  }
}

function resolveUrlParts(rawUrl: string): { url: string; pathname: string } {
  try {
    const parsed = new URL(rawUrl, window.location.href);
    return { url: parsed.href, pathname: parsed.pathname };
  } catch {
    return { url: rawUrl, pathname: rawUrl };
  }
}

function headersToRecord(headersInit?: HeadersInit): Record<string, string> {
  const out: Record<string, string> = {};
  if (!headersInit) return out;
  try {
    const h = new Headers(headersInit);
    h.forEach((value, key) => {
      out[key] = value;
    });
  } catch {
    // Ignore malformed headers
  }
  return out;
}

function parseRawHeadersBlock(raw: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of raw.split(/\r?\n/)) {
    const idx = line.indexOf(':');
    if (idx <= 0) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const val = line.slice(idx + 1).trim();
    if (key) out[key] = val;
  }
  return out;
}

function serializeBody(body: BodyInit | Document | null | undefined): string | undefined {
  if (body == null) return undefined;
  if (typeof body === 'string') return body.slice(0, 16_384);
  if (body instanceof URLSearchParams) return body.toString().slice(0, 16_384);
  return undefined;
}

function tryParseJsonPayload(text: string, contentType: string): unknown | undefined {
  if (!text || text.length > MAX_BODY_BYTES) return undefined;
  const trimmed = text.trim();
  if (!trimmed) return undefined;

  const isJsonHeader = /json/i.test(contentType);
  const looksLikeJson = trimmed.startsWith('{') || trimmed.startsWith('[');
  if (!isJsonHeader && !looksLikeJson) return undefined;

  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (parsed !== null && typeof parsed === 'object') {
      return parsed;
    }
    return undefined;
  } catch {
    return undefined;
  }
}

function sleepAbortable(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(abortError());
  }
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortError());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

const LOCAL_MOCK_HEADERS: Record<string, string> = {
  'content-type': 'application/json; charset=utf-8',
  'x-dom2api-mock': 'local',
};

function mockStatusText(status: number): string {
  return status === 200 ? 'OK' : `Mock ${status}`;
}

function abortError(): DOMException {
  return new DOMException('The operation was aborted.', 'AbortError');
}

function buildCapturedRecord(opts: {
  id?: string;
  source: 'fetch' | 'xhr' | 'sse';
  url: string;
  pathname: string;
  method: string;
  status: number;
  durationMs: number;
  operationName?: string;
  requestHeaders: Record<string, string>;
  requestBody?: string;
  responseHeaders: Record<string, string>;
  responseData: unknown;
  mockRes?: ReturnType<typeof applyMockRules>;
  bypassedNetwork?: boolean;
  errorMessage?: string;
  nonJsonBody?: string;
}): CapturedApiRecord {
  const { mockRes } = opts;
  const isMocked = Boolean(opts.bypassedNetwork || (mockRes && mockRes.appliedRuleIds.length > 0));
  return {
    id: opts.id ?? generateId(),
    url: opts.url,
    pathname: opts.pathname,
    method: opts.method,
    status: opts.status,
    durationMs: opts.durationMs,
    timestamp: Date.now(),
    source: opts.source,
    operationName: opts.operationName,
    requestHeaders: opts.requestHeaders,
    requestBody: opts.requestBody,
    responseHeaders: opts.responseHeaders,
    responseData: opts.responseData,
    ...(opts.errorMessage ? { errorMessage: opts.errorMessage } : {}),
    ...(opts.nonJsonBody ? { nonJsonBody: opts.nonJsonBody } : {}),
    ...(isMocked
      ? {
          mocked: true,
          appliedMockRuleIds: mockRes?.appliedRuleIds ?? [],
          mockDelayMs: mockRes && mockRes.delayMs > 0 ? mockRes.delayMs : undefined,
          mockStatusOverride: mockRes?.statusOverride,
          ...(opts.bypassedNetwork ? { mockBypassedNetwork: true } : {}),
        }
      : {}),
  };
}

interface XhrMeta {
  method: string;
  url: string;
  pathname: string;
  requestHeaders: Record<string, string>;
  requestBody?: string;
  startedAt: number;
  async: boolean;
  handled: boolean;
  aborted?: boolean;
  delayTimer?: ReturnType<typeof setTimeout>;
}

export default defineContentScript({
  matches: ['<all_urls>'],
  runAt: 'document_start',
  world: 'MAIN',
  allFrames: true,
  main() {
    const win = window as unknown as Record<string, unknown>;
    if (win.__DOM2API_INSTALLED__) return;
    win.__DOM2API_INSTALLED__ = true;

    const isTop = window === window.top;
    let bridgeTarget: Window = window;
    if (!isTop) {
      let sameOriginTop: Window | null = null;
      try {
        if (window.top && window.top.location.origin === window.location.origin) {
          sameOriginTop = window.top;
        }
      } catch {
        return; // Cross-origin iframe: do not hook
      }
      if (!sameOriginTop) return;
      bridgeTarget = sameOriginTop;
    }

    const currentOrigin = getSafeOrigin();
    const frameUrl = isTop ? undefined : window.location.href;
    let contentReady = false;
    let pendingBuffer: CapturedApiRecord[] = [];
    let activeMockRules: MockRule[] = loadCachedMocks(currentOrigin);
    const emittedSsrFingerprints = new Map<string, string>();
    let lastHref = window.location.href;

    const emitRecord = (rawRecord: CapturedApiRecord) => {
      const record: CapturedApiRecord =
        frameUrl && !rawRecord.frameUrl ? { ...rawRecord, frameUrl } : rawRecord;
      if (contentReady) {
        const msg: BridgeMessage = {
          channel: BRIDGE_CHANNEL,
          type: 'DOM2API_API_CAPTURED',
          payload: record,
        };
        bridgeTarget.postMessage(msg, getBridgeTargetOrigin());
      } else {
        if (pendingBuffer.length >= MAX_PENDING_RECORDS) {
          pendingBuffer.shift();
        }
        pendingBuffer.push(record);
      }
    };

    const runSsrScan = () => {
      try {
        const payloads = scanSsrPayloads(window, document);
        for (const item of payloads) {
          let fingerprint = '';
          try {
            const serialized = JSON.stringify(item.data);
            fingerprint = `${serialized.length}:${serialized.slice(0, 80)}`;
          } catch {
            continue;
          }

          if (emittedSsrFingerprints.get(item.sourceName) === fingerprint) {
            continue;
          }
          emittedSsrFingerprints.set(item.sourceName, fingerprint);

          emitRecord({
            id: frameUrl ? `ssr::${frameUrl}::${item.sourceName}` : `ssr::${item.sourceName}`,
            url: window.location.href,
            pathname: item.sourceName,
            method: 'SSR',
            status: 200,
            durationMs: 0,
            timestamp: Date.now(),
            source: 'ssr',
            ssrSource: item.sourceName,
            ...(frameUrl ? { frameUrl } : {}),
            requestHeaders: {},
            responseHeaders: { 'content-type': 'application/json' },
            responseData: item.data,
          });
        }
      } catch {
        // Never break page execution on SSR scan
      }
    };

    const notifyRouteChange = () => {
      try {
        const nextHref = window.location.href;
        if (nextHref === lastHref) return;
        lastHref = nextHref;
        const msg: BridgeMessage = {
          channel: BRIDGE_CHANNEL,
          type: 'DOM2API_ROUTE_CHANGED',
          href: nextHref,
        };
        bridgeTarget.postMessage(msg, getBridgeTargetOrigin());
        setTimeout(runSsrScan, 500);
      } catch {
        // Ignore navigation hook issues
      }
    };

    if (isTop) {
      try {
        const origPushState = history.pushState.bind(history);
        const origReplaceState = history.replaceState.bind(history);
        history.pushState = function dom2apiPushState(...args) {
          const res = origPushState(...args);
          notifyRouteChange();
          return res;
        };
        history.replaceState = function dom2apiReplaceState(...args) {
          const res = origReplaceState(...args);
          notifyRouteChange();
          return res;
        };
        window.addEventListener('popstate', notifyRouteChange);
        window.addEventListener('hashchange', notifyRouteChange);
      } catch {
        // Ignore history wrapping restrictions
      }
    }

    window.addEventListener('message', (event: MessageEvent<unknown>) => {
      if (
        (event.source !== window && event.source !== bridgeTarget) ||
        !event.data ||
        typeof event.data !== 'object'
      ) {
        return;
      }
      const msg = event.data as Partial<BridgeMessage>;
      if (msg.channel !== BRIDGE_CHANNEL) return;

      if (msg.type === 'DOM2API_CONTENT_READY') {
        contentReady = true;
        if (pendingBuffer.length > 0) {
          const toFlush = pendingBuffer;
          pendingBuffer = [];
          for (const item of toFlush) {
            emitRecord(item);
          }
        }
      } else if (msg.type === 'DOM2API_SYNC_MOCKS' && Array.isArray(msg.payload)) {
        activeMockRules = sanitizeMockRules(msg.payload);
        persistCachedMocks(activeMockRules, getSafeOrigin());
      }
    });

    // Schedule SSR hydration scans
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => runSsrScan(), { once: true });
      window.addEventListener('load', () => setTimeout(runSsrScan, 800), { once: true });
    } else {
      runSsrScan();
      setTimeout(runSsrScan, 800);
    }

    // --- Hook window.fetch ---
    const origFetch = window.fetch.bind(window);
    window.fetch = async function dom2apiFetch(
      input: RequestInfo | URL,
      init?: RequestInit,
    ): Promise<Response> {
      const startedAt = performance.now();
      let rawUrl = '';
      let method = 'GET';
      let requestHeaders: Record<string, string> = {};
      let requestBody: string | undefined;

      try {
        if (typeof input === 'string') {
          rawUrl = input;
        } else if (input instanceof URL) {
          rawUrl = input.href;
        } else if (input instanceof Request) {
          rawUrl = input.url;
          method = input.method || 'GET';
          requestHeaders = headersToRecord(input.headers);
        }

        if (init?.method) method = init.method;
        if (init?.headers) {
          requestHeaders = { ...requestHeaders, ...headersToRecord(init.headers) };
        }
        if (init?.body !== undefined) {
          requestBody = serializeBody(init.body);
        } else if (
          input instanceof Request &&
          method.toUpperCase() !== 'GET' &&
          method.toUpperCase() !== 'HEAD'
        ) {
          try {
            const reqType = input.headers.get('content-type') ?? '';
            if (!input.bodyUsed && !/multipart\/form-data|octet-stream/i.test(reqType)) {
              const clonedText = await input.clone().text();
              if (clonedText) requestBody = clonedText.slice(0, 16_384);
            }
          } catch {
            // Ignore unreadable Request body
          }
        }
      } catch {
        // Never interfere with request setup
      }

      const { url, pathname } = resolveUrlParts(rawUrl);
      method = method.toUpperCase();
      const originNow = getSafeOrigin();
      const operationName = extractGraphqlOperation(url, method, requestBody) ?? undefined;

      const signal = init?.signal ?? (input instanceof Request ? input.signal : undefined);
      const bypassRule = findBypassRule(url, method, activeMockRules, originNow, operationName);
      if (bypassRule) {
        if (signal?.aborted) throw abortError();
        const local = applyMockRules(url, method, null, activeMockRules, originNow, operationName);
        if (local.delayMs > 0) await sleepAbortable(local.delayMs, signal);
        if (signal?.aborted) throw abortError();
        const status = local.statusOverride ?? 200;
        try {
          const canHaveBody = status !== 204 && status !== 304;
          const localResponse = new Response(
            canHaveBody ? JSON.stringify(local.patchedData ?? null) : null,
            { status, statusText: mockStatusText(status), headers: LOCAL_MOCK_HEADERS },
          );
          emitRecord(
            buildCapturedRecord({
              source: 'fetch',
              url,
              pathname,
              method,
              status,
              durationMs: Math.round(performance.now() - startedAt),
              operationName,
              requestHeaders,
              requestBody,
              responseHeaders: { ...LOCAL_MOCK_HEADERS },
              responseData: local.patchedData,
              mockRes: local,
              bypassedNetwork: true,
            }),
          );
          return localResponse;
        } catch {
          // e.g. a 1xx status cannot be constructed; fall back to the real network
        }
      }

      const mayMock = hasCandidateMock(url, method, activeMockRules, originNow, operationName);
      const plannedDelay = mayMock
        ? getMatchingDelayMs(url, method, activeMockRules, originNow, operationName)
        : 0;

      if (plannedDelay > 0) {
        await sleepAbortable(plannedDelay, signal);
      }

      let response: Response;
      try {
        response = await origFetch(input, init);
      } catch (err) {
        emitRecord(
          buildCapturedRecord({
            source: 'fetch',
            url,
            pathname,
            method,
            status: 0,
            durationMs: Math.round(performance.now() - startedAt),
            operationName,
            requestHeaders,
            requestBody,
            responseHeaders: {},
            responseData: null,
            errorMessage: err instanceof Error ? err.message : String(err),
          }),
        );
        throw err;
      }

      const durationMs = Math.round(performance.now() - startedAt);
      const contentType = response.headers.get('content-type') ?? '';
      const responseHeaders = headersToRecord(response.headers);

      if (
        response.type === 'opaque' ||
        /octet-stream|image\/|video\/|audio\//i.test(contentType)
      ) {
        return response;
      }

      if (/text\/event-stream/i.test(contentType)) {
        if (!response.body || typeof response.body.tee !== 'function') {
          return response;
        }
        try {
          const [pageStream, inspectStream] = response.body.tee();
          const streamRecordId = generateId();
          const MAX_SSE_BYTES = 512 * 1024;
          void (async () => {
            const reader = inspectStream.getReader();
            const decoder = new TextDecoder('utf-8');
            let buffer = '';
            let lastEmitAt = 0;

            const pushSseSnapshot = () => {
              lastEmitAt = Date.now();
              emitRecord(
                buildCapturedRecord({
                  id: streamRecordId,
                  source: 'sse',
                  url,
                  pathname,
                  method,
                  status: response.status,
                  durationMs: Math.round(performance.now() - startedAt),
                  operationName,
                  requestHeaders,
                  requestBody,
                  responseHeaders,
                  responseData: parseSseStreamText(buffer),
                  errorMessage:
                    response.status >= 400
                      ? `HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ''}`
                      : undefined,
                }),
              );
            };

            try {
              while (true) {
                const { done, value } = await reader.read();
                if (done) {
                  buffer += decoder.decode();
                  break;
                }
                buffer += decoder.decode(value, { stream: true });
                if (Date.now() - lastEmitAt >= 200) {
                  pushSseSnapshot();
                }
                if (buffer.length >= MAX_SSE_BYTES) {
                  buffer = buffer.slice(0, MAX_SSE_BYTES);
                  await reader.cancel().catch(() => {});
                  break;
                }
              }
            } catch {
              // Emit partial stream captured before abort/disconnect
            } finally {
              pushSseSnapshot();
            }
          })();

          return new Response(pageStream, {
            status: response.status,
            statusText: response.statusText,
            headers: response.headers,
          });
        } catch {
          return response;
        }
      }

      if (mayMock) {
        try {
          const rawText = await response.clone().text();
          const parsed = tryParseJsonPayload(rawText, contentType);
          const mockRes = applyMockRules(
            url,
            method,
            parsed ?? {},
            activeMockRules,
            originNow,
            operationName,
          );
          const isMocked = mockRes.appliedRuleIds.length > 0;
          const finalStatus = mockRes.statusOverride ?? response.status;

          if (parsed !== undefined || isMocked) {
            emitRecord(
              buildCapturedRecord({
                source: 'fetch',
                url,
                pathname,
                method,
                status: finalStatus,
                durationMs,
                operationName,
                requestHeaders,
                requestBody,
                responseHeaders,
                responseData: mockRes.dataModified ? mockRes.patchedData : (parsed ?? {}),
                mockRes,
                errorMessage:
                  finalStatus >= 400
                    ? `HTTP ${finalStatus}${response.statusText ? ` ${response.statusText}` : ''}`
                    : undefined,
              }),
            );
          } else if (response.status >= 400) {
            emitRecord(
              buildCapturedRecord({
                source: 'fetch',
                url,
                pathname,
                method,
                status: response.status,
                durationMs,
                operationName,
                requestHeaders,
                requestBody,
                responseHeaders,
                responseData: null,
                errorMessage: `HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ''}`,
                nonJsonBody: rawText.slice(0, 2000) || undefined,
              }),
            );
          }

          if (mockRes.dataModified || mockRes.statusOverride !== undefined) {
            const patchedHeaders = new Headers(response.headers);
            patchedHeaders.delete('content-length');
            patchedHeaders.delete('content-encoding');
            const nextBody = mockRes.dataModified ? JSON.stringify(mockRes.patchedData) : rawText;
            const canHaveBody = finalStatus !== 204 && finalStatus !== 304;
            return new Response(canHaveBody ? nextBody : null, {
              status: finalStatus,
              statusText: mockRes.statusOverride
                ? mockStatusText(finalStatus)
                : response.statusText,
              headers: patchedHeaders,
            });
          }
        } catch {
          // Fall through to original response
        }
        return response;
      }

      // Non-mock path: return response immediately and inspect clone asynchronously
      try {
        const clone = response.clone();
        void clone
          .text()
          .then((rawText) => {
            const parsed = tryParseJsonPayload(rawText, contentType);
            if (parsed !== undefined) {
              emitRecord(
                buildCapturedRecord({
                  source: 'fetch',
                  url,
                  pathname,
                  method,
                  status: response.status,
                  durationMs,
                  operationName,
                  requestHeaders,
                  requestBody,
                  responseHeaders,
                  responseData: parsed,
                  errorMessage:
                    response.status >= 400
                      ? `HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ''}`
                      : undefined,
                }),
              );
            } else if (response.status >= 400) {
              emitRecord(
                buildCapturedRecord({
                  source: 'fetch',
                  url,
                  pathname,
                  method,
                  status: response.status,
                  durationMs,
                  operationName,
                  requestHeaders,
                  requestBody,
                  responseHeaders,
                  responseData: null,
                  errorMessage: `HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ''}`,
                  nonJsonBody: rawText.slice(0, 2000) || undefined,
                }),
              );
            }
          })
          .catch(() => {
            // Ignore aborted streams
          });
      } catch {
        // Ignore clone failures
      }

      return response;
    };

    // --- Hook XMLHttpRequest ---
    const xhrProto = XMLHttpRequest.prototype;
    const origOpen = xhrProto.open;
    const origSetRequestHeader = xhrProto.setRequestHeader;
    const origSend = xhrProto.send;
    const origAbort = xhrProto.abort;
    const xhrMetaMap = new WeakMap<XMLHttpRequest, XhrMeta>();
    const hookedXhrs = new WeakSet<XMLHttpRequest>();
    const XHR_SHADOWED_PROPS = [
      'readyState',
      'status',
      'statusText',
      'responseURL',
      'responseText',
      'response',
      'getAllResponseHeaders',
      'getResponseHeader',
    ] as const;

    const emitXhrNetworkFailure = (xhr: XMLHttpRequest, label: string) => {
      const currentMeta = xhrMetaMap.get(xhr);
      if (!currentMeta || currentMeta.handled || currentMeta.aborted) return;
      currentMeta.handled = true;
      emitRecord(
        buildCapturedRecord({
          source: 'xhr',
          url: currentMeta.url,
          pathname: currentMeta.pathname,
          method: currentMeta.method,
          status: 0,
          durationMs: Math.round(performance.now() - currentMeta.startedAt),
          operationName:
            extractGraphqlOperation(
              currentMeta.url,
              currentMeta.method,
              currentMeta.requestBody,
            ) ?? undefined,
          requestHeaders: currentMeta.requestHeaders,
          requestBody: currentMeta.requestBody,
          responseHeaders: {},
          responseData: null,
          errorMessage: label,
        }),
      );
    };

    const answerXhrLocally = (
      xhr: XMLHttpRequest,
      meta: XhrMeta,
      local: ReturnType<typeof applyMockRules>,
    ) => {
      const status = local.statusOverride ?? 200;
      const text = JSON.stringify(local.patchedData ?? null);
      const define = (key: string, value: unknown) =>
        Object.defineProperty(xhr, key, { configurable: true, get: () => value });
      define('readyState', 4);
      define('status', status);
      define('statusText', mockStatusText(status));
      define('responseURL', meta.url);
      define('responseText', text);
      define('response', xhr.responseType === 'json' ? local.patchedData : text);
      Object.defineProperty(xhr, 'getAllResponseHeaders', {
        configurable: true,
        value: () =>
          Object.entries(LOCAL_MOCK_HEADERS)
            .map(([k, v]) => `${k}: ${v}`)
            .join('\r\n'),
      });
      Object.defineProperty(xhr, 'getResponseHeader', {
        configurable: true,
        value: (name: string) => LOCAL_MOCK_HEADERS[name.toLowerCase()] ?? null,
      });

      emitRecord(
        buildCapturedRecord({
          source: 'xhr',
          url: meta.url,
          pathname: meta.pathname,
          method: meta.method,
          status,
          durationMs: Math.round(performance.now() - meta.startedAt),
          operationName:
            extractGraphqlOperation(meta.url, meta.method, meta.requestBody) ?? undefined,
          requestHeaders: meta.requestHeaders,
          requestBody: meta.requestBody,
          responseHeaders: { ...LOCAL_MOCK_HEADERS },
          responseData: local.patchedData,
          mockRes: local,
          bypassedNetwork: true,
        }),
      );

      const progress = (type: string) =>
        new ProgressEvent(type, { lengthComputable: true, loaded: text.length, total: text.length });
      xhr.dispatchEvent(new Event('readystatechange'));
      xhr.dispatchEvent(progress('load'));
      xhr.dispatchEvent(progress('loadend'));
    };

    xhrProto.open = function dom2apiOpen(
      method: string,
      rawUrl: string | URL,
      asyncFlag: boolean = true,
      username?: string | null,
      password?: string | null,
    ) {
      for (const prop of XHR_SHADOWED_PROPS) {
        if (Object.prototype.hasOwnProperty.call(this, prop)) {
          Reflect.deleteProperty(this, prop);
        }
      }

      const prevMeta = xhrMetaMap.get(this);
      if (prevMeta?.delayTimer !== undefined) {
        clearTimeout(prevMeta.delayTimer);
      }

      const urlStr = typeof rawUrl === 'string' ? rawUrl : rawUrl.toString();
      const { url, pathname } = resolveUrlParts(urlStr);
      const meta: XhrMeta = {
        method: (method || 'GET').toUpperCase(),
        url,
        pathname,
        requestHeaders: {},
        startedAt: performance.now(),
        async: asyncFlag !== false,
        handled: false,
      };
      xhrMetaMap.set(this, meta);

      if (!hookedXhrs.has(this)) {
        hookedXhrs.add(this);

        this.addEventListener('error', () => emitXhrNetworkFailure(this, 'Network error'));
        this.addEventListener('timeout', () => emitXhrNetworkFailure(this, 'Request timed out'));

        this.addEventListener('readystatechange', function onReadyStateChange() {
          if (this.readyState !== 4) return;
          const currentMeta = xhrMetaMap.get(this);
          if (!currentMeta || currentMeta.handled || currentMeta.aborted) return;
          if (this.status === 0) return;
          currentMeta.handled = true;

          try {
            if (
              this.responseType === 'blob' ||
              this.responseType === 'arraybuffer' ||
              this.responseType === 'document'
            ) {
              return;
            }

            const originNow = getSafeOrigin();
            const durationMs = Math.round(performance.now() - currentMeta.startedAt);
            const responseHeaders = parseRawHeadersBlock(this.getAllResponseHeaders());
            const contentType = responseHeaders['content-type'] ?? '';
            const operationName =
              extractGraphqlOperation(
                currentMeta.url,
                currentMeta.method,
                currentMeta.requestBody,
              ) ?? undefined;

            let parsed: unknown;
            let rawText = '';
            if (this.responseType === 'json') {
              if (this.response !== null && typeof this.response === 'object') {
                parsed = this.response;
              }
            } else {
              rawText = this.responseText ?? '';
              parsed = tryParseJsonPayload(rawText, contentType);
            }

            const mayMock = hasCandidateMock(
              currentMeta.url,
              currentMeta.method,
              activeMockRules,
              originNow,
              operationName,
            );
            if (parsed === undefined && !mayMock) {
              if (this.status >= 400) {
                emitRecord(
                  buildCapturedRecord({
                    source: 'xhr',
                    url: currentMeta.url,
                    pathname: currentMeta.pathname,
                    method: currentMeta.method,
                    status: this.status,
                    durationMs,
                    operationName,
                    requestHeaders: currentMeta.requestHeaders,
                    requestBody: currentMeta.requestBody,
                    responseHeaders,
                    responseData: null,
                    errorMessage: `HTTP ${this.status}${this.statusText ? ` ${this.statusText}` : ''}`,
                    nonJsonBody: rawText.slice(0, 2000) || undefined,
                  }),
                );
              }
              return;
            }

            const mockRes = applyMockRules(
              currentMeta.url,
              currentMeta.method,
              parsed ?? {},
              activeMockRules,
              originNow,
              operationName,
            );
            const isMocked = mockRes.appliedRuleIds.length > 0;
            if (parsed === undefined && !isMocked) {
              if (this.status >= 400) {
                emitRecord(
                  buildCapturedRecord({
                    source: 'xhr',
                    url: currentMeta.url,
                    pathname: currentMeta.pathname,
                    method: currentMeta.method,
                    status: this.status,
                    durationMs,
                    operationName,
                    requestHeaders: currentMeta.requestHeaders,
                    requestBody: currentMeta.requestBody,
                    responseHeaders,
                    responseData: null,
                    errorMessage: `HTTP ${this.status}${this.statusText ? ` ${this.statusText}` : ''}`,
                    nonJsonBody: rawText.slice(0, 2000) || undefined,
                  }),
                );
              }
              return;
            }

            const finalStatus = mockRes.statusOverride ?? this.status;

            if (mockRes.statusOverride !== undefined) {
              Object.defineProperty(this, 'status', {
                configurable: true,
                get: () => finalStatus,
              });
              Object.defineProperty(this, 'statusText', {
                configurable: true,
                get: () => mockStatusText(finalStatus),
              });
            }

            if (mockRes.dataModified) {
              const patchedText = JSON.stringify(mockRes.patchedData);
              if (this.responseType === '' || this.responseType === 'text') {
                Object.defineProperty(this, 'responseText', {
                  configurable: true,
                  get: () => patchedText,
                });
              }
              Object.defineProperty(this, 'response', {
                configurable: true,
                get: () => (this.responseType === 'json' ? mockRes.patchedData : patchedText),
              });
            }

            emitRecord(
              buildCapturedRecord({
                source: 'xhr',
                url: currentMeta.url,
                pathname: currentMeta.pathname,
                method: currentMeta.method,
                status: finalStatus,
                durationMs,
                operationName,
                requestHeaders: currentMeta.requestHeaders,
                requestBody: currentMeta.requestBody,
                responseHeaders,
                responseData: mockRes.dataModified ? mockRes.patchedData : (parsed ?? {}),
                mockRes,
                errorMessage:
                  finalStatus >= 400
                    ? `HTTP ${finalStatus}${mockRes.statusOverride ? '' : this.statusText ? ` ${this.statusText}` : ''}`
                    : undefined,
              }),
            );
          } catch {
            // Never break page XHR callbacks
          }
        });
      }

      return username !== undefined || password !== undefined
        ? origOpen.call(this, method, urlStr, asyncFlag, username ?? null, password ?? null)
        : origOpen.call(this, method, urlStr, asyncFlag);
    };

    xhrProto.setRequestHeader = function dom2apiSetHeader(name: string, value: string) {
      const meta = xhrMetaMap.get(this);
      if (meta) {
        meta.requestHeaders[name] = value;
      }
      return origSetRequestHeader.call(this, name, value);
    };

    xhrProto.abort = function dom2apiAbort() {
      const meta = xhrMetaMap.get(this);
      if (meta) {
        meta.aborted = true;
        if (meta.delayTimer !== undefined) {
          clearTimeout(meta.delayTimer);
          meta.delayTimer = undefined;
        }
      }
      return origAbort.call(this);
    };

    xhrProto.send = function dom2apiSend(body?: Document | XMLHttpRequestBodyInit | null) {
      const meta = xhrMetaMap.get(this);
      if (meta) {
        meta.startedAt = performance.now();
        meta.aborted = false;
        meta.requestBody = serializeBody(body);

        const originNow = getSafeOrigin();
        const opName =
          extractGraphqlOperation(meta.url, meta.method, meta.requestBody) ?? undefined;
        const bypassRule = findBypassRule(meta.url, meta.method, activeMockRules, originNow, opName);
        if (bypassRule) {
          meta.handled = true;
          const local = applyMockRules(meta.url, meta.method, null, activeMockRules, originNow, opName);
          const fire = () => {
            meta.delayTimer = undefined;
            if (meta.aborted) return;
            answerXhrLocally(this, meta, local);
          };
          if (!meta.async && local.delayMs === 0) {
            fire();
          } else {
            meta.delayTimer = setTimeout(fire, local.delayMs);
          }
          return;
        }

        const plannedDelay = getMatchingDelayMs(meta.url, meta.method, activeMockRules, originNow, opName);
        if (plannedDelay > 0) {
          meta.delayTimer = setTimeout(() => {
            meta.delayTimer = undefined;
            if (!meta.aborted) {
              origSend.call(this, body);
            }
          }, plannedDelay);
          return;
        }
      }
      return origSend.call(this, body);
    };

    if (typeof window.EventSource === 'function') {
      const OrigEventSource = window.EventSource;
      const Dom2ApiEventSource = function Dom2ApiEventSource(
        rawEsUrl: string | URL,
        eventSourceInitDict?: EventSourceInit,
      ) {
        const es = new OrigEventSource(rawEsUrl, eventSourceInitDict);
        const startedAt = performance.now();
        const esId = generateId();
        const rawStr = typeof rawEsUrl === 'string' ? rawEsUrl : rawEsUrl.toString();
        const { url: esUrl, pathname: esPath } = resolveUrlParts(rawStr);
        let buffer = '';
        let eventCount = 0;
        let emitTimer: ReturnType<typeof setTimeout> | undefined;

        const flushEs = () => {
          emitTimer = undefined;
          emitRecord({
            id: esId,
            url: esUrl,
            pathname: esPath,
            method: 'GET',
            status: 200,
            durationMs: Math.round(performance.now() - startedAt),
            timestamp: Date.now(),
            source: 'sse',
            requestHeaders: {},
            responseHeaders: { 'content-type': 'text/event-stream' },
            responseData: parseSseStreamText(buffer),
          });
        };

        es.addEventListener('message', (evt: MessageEvent) => {
          if (eventCount >= 500 || buffer.length >= 512 * 1024) return;
          eventCount++;
          const rawData = typeof evt.data === 'string' ? evt.data : String(evt.data ?? '');
          const dataLines = rawData
            .split(/\r?\n/)
            .map((line) => `data: ${line}`)
            .join('\n');
          const idLine = evt.lastEventId ? `id: ${evt.lastEventId}\n` : '';
          buffer += `${idLine}${dataLines}\n\n`;
          if (emitTimer === undefined) {
            emitTimer = setTimeout(flushEs, 200);
          }
        });

        es.addEventListener('error', () => {
          if (emitTimer !== undefined) {
            clearTimeout(emitTimer);
          }
          if (buffer.length > 0) flushEs();
        });

        return es;
      } as unknown as typeof EventSource;

      Dom2ApiEventSource.prototype = OrigEventSource.prototype;
      Object.defineProperties(Dom2ApiEventSource, {
        CONNECTING: { value: OrigEventSource.CONNECTING },
        OPEN: { value: OrigEventSource.OPEN },
        CLOSED: { value: OrigEventSource.CLOSED },
      });
      window.EventSource = Dom2ApiEventSource;
    }

    const mainReadyMsg: BridgeMessage = {
      channel: BRIDGE_CHANNEL,
      type: 'DOM2API_MAIN_READY',
    };
    bridgeTarget.postMessage(mainReadyMsg, getBridgeTargetOrigin());
  },
});
