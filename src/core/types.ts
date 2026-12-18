export const BRIDGE_CHANNEL = '__DOM2API_BRIDGE_V1__';
export const MOCK_STORAGE_KEY = 'dom2api_mock_rules_v1';
export const MOCK_PAUSED_KEY = 'dom2api_mock_paused_v1';
export const PANEL_PORT_NAME = 'dom2api-panel';
export const OVERLAY_ROOT_ID = 'dom2api-overlay-root';

export type ApiSource = 'fetch' | 'xhr' | 'ssr' | 'sse';

export interface CapturedApiRecord {
  id: string;
  url: string;
  pathname: string;
  method: string;
  status: number;
  durationMs: number;
  timestamp: number;
  source: ApiSource;
  frameUrl?: string;
  operationName?: string;
  ssrSource?: string;
  requestHeaders: Record<string, string>;
  requestBody?: string;
  responseHeaders: Record<string, string>;
  responseData: unknown;
  mocked?: boolean;
  appliedMockRuleIds?: string[];
  mockDelayMs?: number;
  mockStatusOverride?: number;
  /** Answered locally by a whole-body Mock; the real request was never sent. */
  mockBypassedNetwork?: boolean;
  errorMessage?: string;
  nonJsonBody?: string;
}

export type JsonLeafType = 'string' | 'number' | 'boolean';

export interface JsonLeafEntry {
  apiId: string;
  path: string;
  rawValue: string | number | boolean;
  rawType: JsonLeafType;
  normalizedValue: string;
  numericValue: number | null;
  timestampMs: number | null;
  urlClean: string | null;
  urlPathname: string | null;
  parentPreview: Record<string, string | number | boolean | null>;
  siblingNormValues?: string[];
}

export type MatchConfidence =
  | 'exact'
  | 'url'
  | 'number'
  | 'cents'
  | 'date'
  | 'composite'
  | 'substring';

export interface TraceMatch {
  apiId: string;
  source: ApiSource;
  method: string;
  url: string;
  pathname: string;
  operationName?: string;
  status: number;
  timestamp: number;
  jsonPath: string;
  rawValue: string | number | boolean;
  confidence: MatchConfidence;
  score: number;
  matchedDomText: string;
  matchReason: string;
  parentPreview: Record<string, string | number | boolean | null>;
}

export interface ElementSnapshot {
  tagName: string;
  selector: string;
  ownText: string;
  textContent: string;
  contextText?: string;
  imgSrc: string;
  href: string;
  inputValue: string;
  ariaLabel: string;
  datetime?: string;
  shadowText?: string;
  manual?: boolean;
}

export interface MockRule {
  id: string;
  enabled: boolean;
  urlPattern: string;
  method?: string;
  /** GraphQL: only requests carrying this operationName (many operations share one URL). */
  operationName?: string;
  scopeOrigin?: string;
  jsonPath: string;
  valueJson: string;
  delayMs?: number;
  statusOverride?: number;
  /** Only meaningful when jsonPath is `$`: answer locally without hitting the network. */
  bypassNetwork?: boolean;
  createdAt: number;
}

export interface TabStateSnapshot {
  apis: CapturedApiRecord[];
  lastElement: ElementSnapshot | null;
  lastMatches: TraceMatch[];
  pickerActive: boolean;
  highlightedApiId: string | null;
  highlightedJsonPath?: string;
  highlightCount?: number | null;
  tabOrigin?: string;
}

export type BridgeMessage =
  | {
      channel: typeof BRIDGE_CHANNEL;
      type: 'DOM2API_MAIN_READY';
    }
  | {
      channel: typeof BRIDGE_CHANNEL;
      type: 'DOM2API_CONTENT_READY';
    }
  | {
      channel: typeof BRIDGE_CHANNEL;
      type: 'DOM2API_API_CAPTURED';
      payload: CapturedApiRecord;
    }
  | {
      channel: typeof BRIDGE_CHANNEL;
      type: 'DOM2API_SYNC_MOCKS';
      payload: MockRule[];
    }
  | {
      channel: typeof BRIDGE_CHANNEL;
      type: 'DOM2API_ROUTE_CHANGED';
      href: string;
    };

export type RuntimeRequest =
  | { type: 'GET_TAB_STATE' }
  | { type: 'SET_PICKER'; active: boolean }
  | { type: 'TOGGLE_PICKER' }
  | { type: 'CLEAR_APIS' }
  /** jsonPath: only highlight this field (array indexes are treated as `[*]`). */
  | { type: 'HIGHLIGHT_API'; apiId: string; jsonPath?: string }
  | { type: 'CLEAR_HIGHLIGHTS' }
  | { type: 'TRACE_VALUE'; query: string };

export type RuntimeEvent =
  | { type: 'API_ADDED'; record: CapturedApiRecord }
  | {
      type: 'TRACE_RESULT';
      element: ElementSnapshot;
      matches: TraceMatch[];
    }
  | { type: 'PICKER_CHANGED'; active: boolean }
  | { type: 'HIGHLIGHTS_CLEARED' }
  | { type: 'API_COUNT_UPDATE'; count: number; mockedCount: number };
