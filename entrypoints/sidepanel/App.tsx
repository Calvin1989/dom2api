import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Moon, RefreshCw, SquareMousePointer, Sun, Trash2 } from 'lucide-react';
import { toFieldPattern } from '../../src/core/reverseHighlight';
import {
  MOCK_PAUSED_KEY,
  MOCK_STORAGE_KEY,
  PANEL_PORT_NAME,
  type CapturedApiRecord,
  type ElementSnapshot,
  type MockRule,
  type RuntimeEvent,
  type RuntimeRequest,
  type TabStateSnapshot,
  type TraceMatch,
} from '../../src/core/types';
import { ApiListView } from './components/ApiListView';
import { CodeExportModal } from './components/CodeExportModal';
import { MockView, emptyDraft, type MockDraft } from './components/MockView';
import { TraceView } from './components/TraceView';
import { useI18n } from './i18nContext';

type Panel = 'trace' | 'apis' | 'mock';
type ThemeMode = 'light' | 'dark';

/** What is currently boxed on the page: a whole API, or one field of it. */
export interface HighlightTarget {
  apiId: string;
  jsonPath?: string;
}

const THEME_STORAGE_KEY = 'dom2api_theme';
const MAX_APIS = 150;

type Port = ReturnType<typeof browser.tabs.connect>;

async function getCurrentTab(): Promise<Browser.tabs.Tab | undefined> {
  const param = new URLSearchParams(window.location.search).get('tabId');
  if (param) {
    const parsed = Number(param);
    if (Number.isInteger(parsed) && parsed > 0) {
      return { id: parsed } as Browser.tabs.Tab;
    }
  }
  const tabs = await browser.tabs.query({ active: true, currentWindow: true });
  return tabs[0];
}

async function sendToTab<T>(tabId: number, request: RuntimeRequest): Promise<T | null> {
  try {
    return (await browser.tabs.sendMessage(tabId, request)) as T;
  } catch {
    return null;
  }
}

function initialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // ignore
  }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/** Batched GraphQL labels ("A, B (+1)") can't be targeted by one rule. */
function singleOperation(name?: string): string | undefined {
  return name && !name.includes(',') ? name : undefined;
}

function sameTarget(a: HighlightTarget | null, b: HighlightTarget): boolean {
  if (!a || a.apiId !== b.apiId) return false;
  if (!a.jsonPath || !b.jsonPath) return !a.jsonPath && !b.jsonPath;
  return toFieldPattern(a.jsonPath) === toFieldPattern(b.jsonPath);
}

export default function App() {
  const { locale, toggleLocale, t } = useI18n();
  const [theme, setTheme] = useState<ThemeMode>(initialTheme);
  const [tabId, setTabId] = useState<number | null>(null);
  const [connected, setConnected] = useState(true);
  const [panel, setPanel] = useState<Panel>('trace');

  const [apis, setApis] = useState<CapturedApiRecord[]>([]);
  const [tabOrigin, setTabOrigin] = useState('');
  const [element, setElement] = useState<ElementSnapshot | null>(null);
  const [matches, setMatches] = useState<TraceMatch[]>([]);
  const [pickerActive, setPickerActive] = useState(false);
  const [highlight, setHighlight] = useState<HighlightTarget | null>(null);
  const [highlightCount, setHighlightCount] = useState<number | null>(null);
  const [openApiId, setOpenApiId] = useState<string | null>(null);

  const [mockRules, setMockRules] = useState<MockRule[]>([]);
  const [mockPaused, setMockPaused] = useState(false);
  const [mockDraft, setMockDraft] = useState<MockDraft | null>(null);
  const [codeApiId, setCodeApiId] = useState<string | null>(null);

  const portRef = useRef<Port | null>(null);
  const syncSeqRef = useRef(0);
  const mainRef = useRef<HTMLElement>(null);
  const tabRefs = useRef<Record<Panel, HTMLButtonElement | null>>({
    trace: null,
    apis: null,
    mock: null,
  });
  const [tabIndicator, setTabIndicator] = useState<{ left: number; width: number } | null>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const onPortMessage = useCallback((raw: unknown) => {
    const msg = raw as RuntimeEvent;
    switch (msg.type) {
      case 'API_ADDED':
        setApis((prev) => [msg.record, ...prev.filter((a) => a.id !== msg.record.id)].slice(0, MAX_APIS));
        break;
      case 'TRACE_RESULT':
        setElement(msg.element);
        setMatches(msg.matches);
        setPanel('trace');
        break;
      case 'PICKER_CHANGED':
        setPickerActive(msg.active);
        break;
      case 'HIGHLIGHTS_CLEARED':
        setHighlight(null);
        setHighlightCount(null);
        break;
      default:
        break;
    }
  }, []);

  const syncTab = useCallback(async () => {
    const seq = ++syncSeqRef.current;
    const tab = await getCurrentTab();
    if (seq !== syncSeqRef.current) return;

    portRef.current?.disconnect();
    portRef.current = null;

    if (tab?.id === undefined) {
      setTabId(null);
      setConnected(false);
      return;
    }
    setTabId(tab.id);
    setApis([]);
    setOpenApiId(null);

    let port: Port | null = null;
    try {
      port = browser.tabs.connect(tab.id, { name: PANEL_PORT_NAME });
      port.onMessage.addListener(onPortMessage);
      port.onDisconnect.addListener(() => {
        if (portRef.current === port) portRef.current = null;
      });
      portRef.current = port;
    } catch {
      port = null;
    }

    const state = await sendToTab<TabStateSnapshot>(tab.id, { type: 'GET_TAB_STATE' });
    if (seq !== syncSeqRef.current) {
      port?.disconnect();
      if (portRef.current === port) portRef.current = null;
      return;
    }

    if (!state) {
      port?.disconnect();
      portRef.current = null;
      setConnected(false);
      setApis([]);
      setTabOrigin('');
      setElement(null);
      setMatches([]);
      setPickerActive(false);
      setHighlight(null);
      setHighlightCount(null);
      return;
    }

    setConnected(true);
    setApis((prev) => {
      const known = new Set(state.apis.map((a) => a.id));
      return [...prev.filter((a) => !known.has(a.id)), ...state.apis].slice(0, MAX_APIS);
    });
    setTabOrigin(state.tabOrigin ?? '');
    setElement(state.lastElement);
    setMatches(state.lastMatches);
    setPickerActive(state.pickerActive);
    setHighlight(
      state.highlightedApiId
        ? { apiId: state.highlightedApiId, jsonPath: state.highlightedJsonPath }
        : null,
    );
    setHighlightCount(state.highlightedApiId ? (state.highlightCount ?? null) : null);
  }, [onPortMessage]);

  useEffect(() => {
    void syncTab();
    void browser.storage.local
      .get([MOCK_STORAGE_KEY, MOCK_PAUSED_KEY])
      .then((res: Record<string, unknown>) => {
        if (Array.isArray(res[MOCK_STORAGE_KEY])) setMockRules(res[MOCK_STORAGE_KEY] as MockRule[]);
        setMockPaused(res[MOCK_PAUSED_KEY] === true);
      })
      .catch(() => {});

    const onStorage = (changes: Record<string, Browser.storage.StorageChange>, area: string) => {
      if (area !== 'local') return;
      if (changes[MOCK_STORAGE_KEY]) {
        const next = changes[MOCK_STORAGE_KEY].newValue;
        setMockRules(Array.isArray(next) ? (next as MockRule[]) : []);
      }
      if (changes[MOCK_PAUSED_KEY]) setMockPaused(changes[MOCK_PAUSED_KEY].newValue === true);
    };
    browser.storage.onChanged.addListener(onStorage);
    return () => {
      browser.storage.onChanged.removeListener(onStorage);
      portRef.current?.disconnect();
    };
  }, [syncTab]);

  useEffect(() => {
    const onActivated = () => void syncTab();
    const onUpdated = (id: number, info: Browser.tabs.OnUpdatedInfo) => {
      if (id === tabId && info.status === 'complete') void syncTab();
    };
    browser.tabs.onActivated.addListener(onActivated);
    browser.tabs.onUpdated.addListener(onUpdated);
    return () => {
      browser.tabs.onActivated.removeListener(onActivated);
      browser.tabs.onUpdated.removeListener(onUpdated);
    };
  }, [tabId, syncTab]);

  const togglePicker = async () => {
    if (tabId === null) return;
    const res = await sendToTab<{ pickerActive: boolean }>(tabId, { type: 'SET_PICKER', active: !pickerActive });
    if (res) setPickerActive(res.pickerActive);
  };

  const traceValue = async (query: string) => {
    if (tabId === null || !query.trim()) return;
    const res = await sendToTab<{ ok: boolean; element?: ElementSnapshot; matches?: TraceMatch[] }>(
      tabId,
      { type: 'TRACE_VALUE', query },
    );
    if (res?.ok && res.element && res.matches) {
      setElement(res.element);
      setMatches(res.matches);
      setPanel('trace');
    }
  };

  const clearApis = async () => {
    if (tabId === null) return;
    await sendToTab(tabId, { type: 'CLEAR_APIS' });
    setApis([]);
    setElement(null);
    setMatches([]);
    setHighlight(null);
    setHighlightCount(null);
    setOpenApiId(null);
  };

  const toggleHighlight = async (apiId: string, jsonPath?: string) => {
    if (tabId === null) return;
    const target: HighlightTarget = { apiId, jsonPath };
    if (sameTarget(highlight, target)) {
      await sendToTab(tabId, { type: 'CLEAR_HIGHLIGHTS' });
      setHighlight(null);
      setHighlightCount(null);
      return;
    }
    const res = await sendToTab<{ count: number }>(tabId, { type: 'HIGHLIGHT_API', apiId, jsonPath });
    if (res) {
      setHighlight(target);
      setHighlightCount(res.count);
    }
  };

  const saveMockRules = async (next: MockRule[]) => {
    setMockRules(next);
    await browser.storage.local.set({ [MOCK_STORAGE_KEY]: next });
  };

  const setPaused = async (paused: boolean) => {
    setMockPaused(paused);
    await browser.storage.local.set({ [MOCK_PAUSED_KEY]: paused });
  };

  const openMockDraft = (draft: MockDraft) => {
    setMockDraft(draft);
    setPanel('mock');
  };

  const mockFromMatch = (m: TraceMatch) =>
    openMockDraft({
      ...emptyDraft(),
      urlPattern: m.pathname,
      method: m.method,
      mode: 'field',
      jsonPath: m.jsonPath,
      valueJson: JSON.stringify(m.rawValue),
      operationName: singleOperation(m.operationName),
    });

  const mockFromField = (api: CapturedApiRecord, jsonPath: string, value: unknown) =>
    openMockDraft({
      ...emptyDraft(),
      urlPattern: api.pathname,
      method: api.method,
      mode: 'field',
      jsonPath,
      valueJson: JSON.stringify(value),
      operationName: singleOperation(api.operationName),
    });

  const mockWholeResponse = (api: CapturedApiRecord) =>
    openMockDraft({
      ...emptyDraft(),
      urlPattern: api.pathname,
      method: api.method,
      mode: 'whole',
      bodyJson: JSON.stringify(api.responseData, null, 2),
      operationName: singleOperation(api.operationName),
    });

  const inspectApi = (apiId: string) => {
    setOpenApiId(apiId);
    setPanel('apis');
  };

  const reloadPage = async () => {
    if (tabId !== null) await browser.tabs.reload(tabId);
  };

  const closeCode = useCallback(() => setCodeApiId(null), []);
  const codeRecord = useMemo(() => apis.find((a) => a.id === codeApiId) ?? null, [apis, codeApiId]);
  const mockedOnPage = useMemo(() => apis.filter((a) => a.mocked).length, [apis]);
  const rulesHere = mockRules.filter((r) => r.enabled && (!r.scopeOrigin || r.scopeOrigin === tabOrigin)).length;

  useLayoutEffect(() => {
    const el = tabRefs.current[panel];
    if (!el) return;
    setTabIndicator({ left: el.offsetLeft, width: el.offsetWidth });
  }, [panel, apis.length, rulesHere, mockPaused, locale]);

  const tabs: Array<[Panel, string, string | null]> = [
    ['trace', t('app.tab.trace'), null],
    ['apis', t('app.tab.apis'), apis.length > 0 ? String(apis.length) : null],
    ['mock', t('app.tab.mock'), !mockPaused && rulesHere > 0 ? String(rulesHere) : null],
  ];

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[var(--paper)] text-[var(--ink)]">
      <header className="z-30 shrink-0 border-b border-[var(--line)] bg-[var(--surface)]">
        {/* Single 42px Chrome-native Toolbar */}
        <div className="flex h-[42px] items-stretch justify-between gap-2 px-3">
          <nav className="relative flex items-stretch gap-4" role="tablist">
            {tabs.map(([key, label, count]) => {
              const active = panel === key;
              return (
                <button
                  key={key}
                  ref={(node) => {
                    tabRefs.current[key] = node;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setPanel(key)}
                  className={`flex items-center gap-1.5 text-[12.5px] whitespace-nowrap transition-colors duration-150 ${
                    active
                      ? 'font-semibold text-[var(--ink)]'
                      : 'font-medium text-[var(--ink-2)] hover:text-[var(--ink)]'
                  }`}
                >
                  <span>{label}</span>
                  {count && (
                    <span
                      className={`inline-flex h-[17px] min-w-[18px] items-center justify-center rounded-full px-1.5 font-mono text-[10.5px] leading-none transition-colors ${
                        key === 'mock'
                          ? 'bg-[var(--mock-soft)] text-[var(--mock-ink)]'
                          : 'bg-[var(--raised)] text-[var(--ink-2)]'
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
            {tabIndicator && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute bottom-0 left-0 h-[2px] rounded-full bg-[var(--trace)] transition-[transform,width] duration-200 ease-[var(--ease-out)]"
                style={{
                  transform: `translateX(${tabIndicator.left}px)`,
                  width: tabIndicator.width,
                }}
              />
            )}
          </nav>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              disabled={!connected}
              onClick={() => void togglePicker()}
              className={`btn h-7 px-2 text-[11.5px] ${pickerActive ? 'btn-primary' : ''}`}
              title={pickerActive ? t('app.picking.title') : t('app.pick.title')}
              aria-pressed={pickerActive}
            >
              <SquareMousePointer />
              <span>{pickerActive ? t('app.picking') : t('app.pick')}</span>
            </button>

            {connected && apis.length > 0 && (
              <button
                type="button"
                className="btn btn-ghost btn-icon h-7 w-7"
                onClick={() => void clearApis()}
                title={t('app.clearApis')}
                aria-label={t('app.clearApis')}
              >
                <Trash2 />
              </button>
            )}
            <button
              type="button"
              className="btn btn-ghost h-7 px-1.5 font-mono text-[11px]"
              onClick={toggleLocale}
              title={t('app.lang.title')}
              aria-label={t('app.lang.aria')}
            >
              {t('app.lang.button')}
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-icon h-7 w-7"
              onClick={() => setTheme((th) => (th === 'light' ? 'dark' : 'light'))}
              title={theme === 'light' ? t('app.theme.toDark') : t('app.theme.toLight')}
              aria-label={t('app.theme.aria')}
            >
              {theme === 'light' ? <Moon /> : <Sun />}
            </button>
          </div>
        </div>

        {pickerActive && (
          <div className="motion-banner border-t border-[var(--trace-border)] bg-[var(--trace-soft)] px-3 py-1.5 text-[11.5px] text-[var(--trace-ink)]">
            {t('app.banner.picking')}
          </div>
        )}

        {connected && !mockPaused && mockedOnPage > 0 && (
          <div className="motion-banner flex items-center gap-2 border-t border-[var(--mock-border)] bg-[var(--mock-soft)] px-3 py-1.5 text-[11.5px] text-[var(--mock-ink)]">
            <span className="min-w-0 flex-1">{t('app.banner.mocked', { count: mockedOnPage })}</span>
            <button
              type="button"
              className="font-semibold underline-offset-2 hover:underline"
              onClick={() => void setPaused(true)}
            >
              {t('app.banner.pauseMock')}
            </button>
          </div>
        )}
      </header>

      <main ref={mainRef} className="min-h-0 flex-1 overflow-y-auto">
        {!connected ? (
          <div className="p-3">
            <div className="card p-4">
              <p className="text-[13px] font-semibold">{t('app.disconnected.title')}</p>
              <p className="mt-1.5 text-[12px] leading-relaxed text-[var(--ink-2)]">
                {t('app.disconnected.desc')}
              </p>
              <button type="button" className="btn btn-ink mt-3.5" onClick={() => void reloadPage()}>
                <RefreshCw />
                <span>{t('app.reloadPage')}</span>
              </button>
            </div>
          </div>
        ) : (
          <div key={panel} className="motion-enter">
            {panel === 'trace' ? (
              <TraceView
                element={element}
                matches={matches}
                apis={apis}
                pickerActive={pickerActive}
                highlight={highlight}
                highlightCount={highlightCount}
                onStartPicker={() => void togglePicker()}
                onTraceValue={(q) => void traceValue(q)}
                onHighlightField={(apiId, path) => void toggleHighlight(apiId, path)}
                onOpenCode={setCodeApiId}
                onMockMatch={mockFromMatch}
                onInspectApi={inspectApi}
                onViewAllApis={() => setPanel('apis')}
                onReloadPage={() => void reloadPage()}
              />
            ) : panel === 'apis' ? (
              <ApiListView
                apis={apis}
                highlight={highlight}
                highlightCount={highlightCount}
                selectedApiId={openApiId}
                scrollContainerRef={mainRef}
                onSelectApiId={setOpenApiId}
                onHighlight={(apiId, path) => void toggleHighlight(apiId, path)}
                onOpenCode={setCodeApiId}
                onMockField={mockFromField}
                onMockWholeResponse={mockWholeResponse}
              />
            ) : (
              <MockView
                rules={mockRules}
                paused={mockPaused}
                draft={mockDraft}
                tabOrigin={tabOrigin}
                apis={apis}
                onSaveRules={(next) => void saveMockRules(next)}
                onSetPaused={(p) => void setPaused(p)}
                onOpenDraft={setMockDraft}
                onReloadPage={() => void reloadPage()}
              />
            )}
          </div>
        )}
      </main>

      <CodeExportModal record={codeRecord} onClose={closeCode} />
    </div>
  );
}
