import { useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { ArrowLeft, Code2, FilePenLine, ScanSearch, Search } from 'lucide-react';
import { detectBusinessError, type BusinessError } from '../../../src/core/businessStatus';
import { toFieldPattern } from '../../../src/core/reverseHighlight';
import type { CapturedApiRecord } from '../../../src/core/types';
import { JsonTree } from './JsonTree';
import {
  CopyButton,
  FieldActions,
  MethodLabel,
  PathCopyBar,
  StatusText,
  WrappedPath,
  formatMs,
  formatValue,
  hostOf,
} from './ui';
import type { HighlightTarget } from '../App';

interface ApiListViewProps {
  apis: CapturedApiRecord[];
  highlight: HighlightTarget | null;
  highlightCount: number | null;
  selectedApiId?: string | null;
  scrollContainerRef?: RefObject<HTMLElement | null>;
  onSelectApiId?: (id: string | null) => void;
  onHighlight: (apiId: string, jsonPath?: string) => void;
  onOpenCode: (apiId: string) => void;
  onMockField: (api: CapturedApiRecord, jsonPath: string, value: unknown) => void;
  onMockWholeResponse: (api: CapturedApiRecord) => void;
}

type Filter = 'all' | 'failed' | 'mocked';

const MAX_SEARCH_BODY_CHARS = 200_000;

interface Row {
  api: CapturedApiRecord;
  name: string;
  detail: string;
  businessError: BusinessError | null;
  failed: boolean;
  searchText: string;
}

function buildSearchText(api: CapturedApiRecord, name: string): string {
  let bodyStr = '';
  try {
    const raw = JSON.stringify(api.responseData);
    if (raw) {
      bodyStr = raw.length > MAX_SEARCH_BODY_CHARS ? raw.slice(0, MAX_SEARCH_BODY_CHARS) : raw;
    }
  } catch {
    // Ignore non-serializable payloads
  }
  return `${api.url}\n${name}\n${bodyStr}`.toLowerCase();
}

function toRow(api: CapturedApiRecord): Row {
  const businessError = api.source === 'ssr' ? null : detectBusinessError(api.responseData);
  const httpFailed = api.status >= 400 || api.status === 0;

  if (api.source === 'ssr') {
    return {
      api,
      name: api.pathname,
      detail: '首屏 HTML 内嵌数据',
      businessError,
      failed: false,
      searchText: buildSearchText(api, api.pathname),
    };
  }

  const segs = api.pathname.split('/').filter(Boolean);
  const last = segs.pop() ?? api.pathname;
  let query = '';
  try {
    query = new URL(api.url).search;
  } catch {
    // relative or malformed URL
  }
  const extra = query || (api.requestBody ? ` ${api.requestBody.replace(/\s+/g, ' ')}` : '');
  const name = api.operationName ?? last;
  return {
    api,
    name,
    detail: `${api.operationName ? api.pathname : `/${segs.join('/')}/`}${extra}`,
    businessError,
    failed: httpFailed || businessError !== null,
    searchText: buildSearchText(api, name),
  };
}

export function ApiListView(props: ApiListViewProps) {
  const { apis, selectedApiId, onSelectApiId } = props;
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [localOpenId, setLocalOpenId] = useState<string | null>(null);
  const openId = selectedApiId !== undefined ? selectedApiId : localOpenId;
  const setOpenId = onSelectApiId ?? setLocalOpenId;
  const listScroll = useRef(0);

  const rows = useMemo(() => apis.map(toRow), [apis]);
  const failedCount = rows.filter((r) => r.failed).length;
  const mockedCount = apis.filter((a) => a.mocked).length;

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => {
      if (filter === 'failed' && !r.failed) return false;
      if (filter === 'mocked' && !r.api.mocked) return false;
      if (!q) return true;
      return r.searchText.includes(q);
    });
  }, [rows, query, filter]);

  const openRow = rows.find((r) => r.api.id === openId);

  useLayoutEffect(() => {
    const mainEl = props.scrollContainerRef?.current ?? null;
    if (mainEl) mainEl.scrollTop = openRow ? 0 : listScroll.current;
  }, [openRow, props.scrollContainerRef]);

  if (openRow) {
    return <ApiDetail row={openRow} onBack={() => setOpenId(null)} {...props} />;
  }

  if (apis.length === 0) {
    return (
      <div className="p-3">
        <div className="card p-5 text-center">
          <p className="text-[13px] font-semibold">还没有记录到请求</p>
          <p className="mt-1.5 text-[12px] leading-relaxed text-[var(--ink-2)]">
            在网页上翻页、搜索或刷新，Fetch / XHR / GraphQL 请求与首屏 SSR 数据会出现在这里。
          </p>
        </div>
      </div>
    );
  }

  const filters: Array<[Filter, string, number]> = [
    ['all', '全部', apis.length],
    ['failed', '失败', failedCount],
    ['mocked', 'Mock', mockedCount],
  ];

  return (
    <div className="motion-enter pb-6">
      <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-[var(--line)] bg-[var(--surface)] px-3 py-2">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute top-[8px] left-2.5 h-3.5 w-3.5 text-[var(--ink-3)]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="过滤接口或返回字段..."
            className="field h-[28px] pl-8 text-[11.5px]"
          />
        </div>
        <div className="seg-track grid-cols-3 shrink-0" role="radiogroup" aria-label="筛选">
          {filters.map(([key, label, n]) => (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={filter === key}
              onClick={() => setFilter(key)}
              className="seg-btn gap-1 px-2"
            >
              <span>{label}</span>
              {key !== 'all' && n > 0 && (
                <span
                  className="font-mono text-[10.5px]"
                  style={{ color: key === 'failed' ? 'var(--bad)' : 'var(--mock-ink)' }}
                >
                  {n}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      <div className="p-3">
        {visible.length === 0 ? (
          <div className="card p-5 text-center text-[12px] text-[var(--ink-2)]">
            没有符合条件的请求。
          </div>
        ) : (
          <ul className="card divide-y divide-[var(--line)] overflow-hidden">
            {visible.map((row) => (
              <ApiRow
                key={row.api.id}
                row={row}
                onOpen={() => {
                  const mainEl = props.scrollContainerRef?.current ?? null;
                  listScroll.current = mainEl ? mainEl.scrollTop : 0;
                  setOpenId(row.api.id);
                }}
              />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function ApiRow({ row, onOpen }: { row: Row; onOpen: () => void }) {
  const { api, name, detail, businessError, failed } = row;
  const isSsr = api.source === 'ssr';
  const marker = failed ? 'var(--bad)' : api.mocked ? 'var(--mock)' : 'transparent';

  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        title={api.url}
        className="block w-full px-3 py-2 text-left transition-colors hover:bg-[var(--raised)]"
        style={{ boxShadow: `inset 3px 0 0 ${marker}` }}
      >
        <div className="flex items-center gap-2">
          <MethodLabel method={api.method} />
          <span className="min-w-0 flex-1 truncate font-mono text-[12px] font-semibold text-[var(--ink)]">
            {name}
          </span>
          {api.mocked && <span className="tag tag-mock h-[18px] px-1.5 text-[10px]">Mock</span>}
          {!isSsr && <StatusText status={api.status} />}
          <span className="w-10 shrink-0 text-right font-mono text-[11px] text-[var(--ink-3)] tabular-nums">
            {isSsr ? '首屏' : formatMs(api.durationMs)}
          </span>
        </div>
        <div className="mt-0.5 flex items-baseline gap-2 pl-[50px] text-[11px]">
          <span className="min-w-0 flex-1 truncate font-mono text-[var(--ink-3)]">{detail}</span>
          {businessError && (
            <span className="shrink-0 font-mono font-medium text-[var(--bad)]" title={businessError.message}>
              code {String(businessError.code)}
            </span>
          )}
        </div>
      </button>
    </li>
  );
}

function ApiDetail({
  row,
  onBack,
  highlight,
  highlightCount,
  onHighlight,
  onOpenCode,
  onMockField,
  onMockWholeResponse,
}: Omit<ApiListViewProps, 'apis'> & { row: Row; onBack: () => void }) {
  const { api, name, businessError } = row;
  const [tab, setTab] = useState<'preview' | 'request'>('preview');
  const [selected, setSelected] = useState<{ path: string; value: unknown } | null>(null);
  const isSsr = api.source === 'ssr';
  const wholeOn = highlight?.apiId === api.id && !highlight.jsonPath;
  const fieldOn =
    selected !== null &&
    highlight?.apiId === api.id &&
    Boolean(highlight.jsonPath) &&
    toFieldPattern(highlight.jsonPath!) === toFieldPattern(selected.path);

  return (
    <div className="motion-enter pb-6">
      <div className="sticky top-0 z-10 flex h-9 items-center gap-1.5 border-b border-[var(--line)] bg-[var(--surface)] px-2">
        <button type="button" className="btn btn-ghost h-7 px-2" onClick={onBack}>
          <ArrowLeft />
          <span>全部请求</span>
        </button>
        <span className="h-3.5 w-px bg-[var(--line)]" />
        <span className="min-w-0 flex-1 truncate font-mono text-[12px] font-semibold">{name}</span>
      </div>

      <div className="space-y-2.5 p-3">
        {/* Summary Card */}
        <section className="card p-3 space-y-2.5">
          <div className="flex items-center gap-2 text-[11.5px]">
            <MethodLabel method={api.method} />
            {!isSsr && <StatusText status={api.status} />}
            {!isSsr && <span className="font-mono text-[var(--ink-3)]">{formatMs(api.durationMs)}</span>}
            <span className="min-w-0 truncate font-mono text-[var(--ink-3)]">{hostOf(api.url)}</span>
          </div>

          <div>
            <WrappedPath path={api.pathname} />
          </div>

          {businessError && (
            <p className="rounded-md bg-[var(--bad-soft)] px-2.5 py-1.5 text-[11.5px] text-[var(--bad)]">
              HTTP 是 {api.status}，但返回 JSON 里的 code 是 {String(businessError.code)}
              {businessError.message ? `：${businessError.message}` : ''}
            </p>
          )}

          {api.mocked && (
            <p className="rounded-md bg-[var(--mock-soft)] px-2.5 py-1.5 text-[11.5px] text-[var(--mock-ink)]">
              {api.mockBypassedNetwork ? '本地 Mock 直接返回（未发真实请求）' : '本次响应已被 Mock 修改'}
              {api.mockDelayMs ? ` · 延迟 ${formatMs(api.mockDelayMs)}` : ''}
            </p>
          )}

          <div className="actionbar">
            <button type="button" aria-pressed={wholeOn} onClick={() => onHighlight(api.id)} title="在网页上框出这个请求渲染的所有内容">
              <ScanSearch />
              <span>{wholeOn ? `已标 ${highlightCount ?? 0} 处` : '页面标出'}</span>
            </button>
            {!isSsr && (
              <button type="button" className="is-mock" onClick={() => onMockWholeResponse(api)} title="以这次的返回为底稿，改整个响应">
                <FilePenLine />
                <span>改响应</span>
              </button>
            )}
            <button type="button" onClick={() => onOpenCode(api.id)} title="请求代码与 TS 类型">
              <Code2 />
              <span>代码</span>
            </button>
          </div>
        </section>

        {/* Data / Request Card */}
        <section className="card overflow-hidden">
          <div className="flex items-end gap-5 border-b border-[var(--line)] px-3 pt-1.5" role="tablist">
            {(
              [
                ['preview', '返回数据'],
                ['request', '请求信息'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={tab === key}
                onClick={() => setTab(key)}
                className={`-mb-px border-b-2 pb-2 text-[12px] transition-colors ${
                  tab === key
                    ? 'border-[var(--trace)] font-semibold text-[var(--ink)]'
                    : 'border-transparent font-medium text-[var(--ink-2)] hover:text-[var(--ink)]'
                }`}
              >
                {label}
              </button>
            ))}
            {tab === 'preview' && (
              <span className="ml-auto pb-1.5">
                <CopyButton text={JSON.stringify(api.responseData, null, 2)} label="复制 JSON" className="btn btn-ghost h-6 px-1.5 text-[11px]" />
              </span>
            )}
          </div>

          {tab === 'preview' ? (
            <>
              <div className="border-b border-[var(--line)] bg-[var(--raised)] p-2.5">
                {selected ? (
                  <div key={selected.path} className="motion-enter space-y-2">
                    <PathCopyBar path={selected.path} />
                    <div className="flex items-baseline justify-between gap-2 px-0.5 text-[11.5px]">
                      <span className="shrink-0 text-[var(--ink-3)]">选中值</span>
                      <code className="min-w-0 truncate font-mono text-[var(--trace-ink)]" title={formatValue(selected.value)}>
                        {formatValue(selected.value)}
                      </code>
                    </div>
                    <FieldActions
                      path={selected.path}
                      highlighted={fieldOn}
                      highlightCount={highlightCount}
                      onHighlight={() => onHighlight(api.id, selected.path)}
                      onMock={isSsr ? undefined : () => onMockField(api, selected.path, selected.value)}
                    />
                  </div>
                ) : (
                  <p className="text-[11.5px] text-[var(--ink-2)]">
                    点击下方任意字段值：可复制 JSONPath、在网页上标出或直接 Mock。
                  </p>
                )}
              </div>
              <div className="py-1.5 pr-2">
                <JsonTree data={api.responseData} selectedPath={selected?.path ?? null} onSelect={(path, value) => setSelected({ path, value })} />
              </div>
            </>
          ) : (
            <RequestInfo api={api} />
          )}
        </section>
      </div>
    </div>
  );
}

function RequestInfo({ api }: { api: CapturedApiRecord }) {
  const isSsr = api.source === 'ssr';
  const headers = Object.entries(api.requestHeaders);
  let body = api.requestBody ?? '';
  try {
    if (body) body = JSON.stringify(JSON.parse(body), null, 2);
  } catch {
    // keep raw body
  }

  return (
    <div className="p-3">
      <dl className="kv">
        <dt>完整地址</dt>
        <dd className="break-all">{isSsr ? api.ssrSource : api.url}</dd>
        {!isSsr && (
          <>
            <dt>发起方式</dt>
            <dd>{api.source === 'xhr' ? 'XMLHttpRequest' : 'fetch'}</dd>
          </>
        )}
        {api.operationName && (
          <>
            <dt>GraphQL</dt>
            <dd>{api.operationName}</dd>
          </>
        )}
      </dl>

      {headers.length > 0 && (
        <>
          <h3 className="mt-3.5 mb-1.5 text-[11.5px] font-semibold text-[var(--ink-2)]">请求头</h3>
          <dl className="kv">
            {headers.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="max-w-[130px] truncate" title={k}>
                  {k}
                </dt>
                <dd className="break-all">{v}</dd>
              </div>
            ))}
          </dl>
        </>
      )}

      {body && (
        <>
          <h3 className="mt-3.5 mb-1.5 text-[11.5px] font-semibold text-[var(--ink-2)]">请求体</h3>
          <pre className="max-h-[240px] overflow-auto rounded-lg bg-[var(--paper)] p-2.5 text-[11px] leading-[1.55] break-all whitespace-pre-wrap">
            {body}
          </pre>
        </>
      )}

      {!isSsr && headers.length === 0 && !body && (
        <p className="mt-3 text-[11.5px] text-[var(--ink-3)]">页面未设置额外请求头，也无请求体。</p>
      )}
    </div>
  );
}
