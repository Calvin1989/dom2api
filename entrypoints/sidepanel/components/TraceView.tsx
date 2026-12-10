import { useEffect, useState, type FormEvent } from 'react';
import { ChevronRight, Crosshair, RefreshCw, Search, SquareMousePointer } from 'lucide-react';
import type { CapturedApiRecord, ElementSnapshot, TraceMatch } from '../../../src/core/types';
import { toFieldPattern } from '../../../src/core/reverseHighlight';
import {
  FieldActions,
  MethodLabel,
  Pane,
  PathCopyBar,
  PathCrumbs,
  StatusText,
  WrappedPath,
  formatMs,
  formatValue,
  hostOf,
  shortPath,
} from './ui';
import type { HighlightTarget } from '../App';

interface TraceViewProps {
  element: ElementSnapshot | null;
  matches: TraceMatch[];
  apis: CapturedApiRecord[];
  pickerActive: boolean;
  highlight: HighlightTarget | null;
  highlightCount: number | null;
  onStartPicker: () => void;
  onTraceValue: (query: string) => void;
  onHighlightField: (apiId: string, jsonPath: string) => void;
  onOpenCode: (apiId: string) => void;
  onMockMatch: (match: TraceMatch) => void;
  onInspectApi: (apiId: string) => void;
  onViewAllApis: () => void;
  onReloadPage: () => void;
}

const CONFIDENT_SCORE = 85;

function isFieldHighlighted(h: HighlightTarget | null, m: TraceMatch): boolean {
  return Boolean(
    h && h.apiId === m.apiId && h.jsonPath && toFieldPattern(h.jsonPath) === toFieldPattern(m.jsonPath),
  );
}

function siblingKey(jsonPath: string): string {
  const m = jsonPath.match(/(?:\.([A-Za-z_$][\w$]*)|\['([^']+)'\])$/);
  return m?.[1] ?? m?.[2] ?? '';
}

export function TraceView(props: TraceViewProps) {
  const { element, matches, onTraceValue } = props;
  const viewKey = element
    ? `${element.manual ? 'manual' : 'dom'}:${element.ownText || element.selector}`
    : 'prompt';
  return (
    <div>
      <ValueTraceBar element={element} onTraceValue={onTraceValue} />
      {!element ? (
        <PickPrompt {...props} />
      ) : matches.length === 0 ? (
        <NoMatch key={viewKey} {...props} element={element} />
      ) : (
        <TraceResult key={viewKey} {...props} element={element} />
      )}
    </div>
  );
}

function ValueTraceBar({
  element,
  onTraceValue,
}: {
  element: ElementSnapshot | null;
  onTraceValue: (query: string) => void;
}) {
  const [query, setQuery] = useState(element?.manual ? element.ownText : '');

  useEffect(() => {
    setQuery(element?.manual ? element.ownText : '');
  }, [element]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (trimmed) onTraceValue(trimmed);
  };

  return (
    <form
      onSubmit={submit}
      className="sticky top-0 z-10 flex items-center gap-2 border-b border-[var(--line)] bg-[var(--surface)] px-3 py-2"
    >
      <div className="relative min-w-0 flex-1">
        <Search className="pointer-events-none absolute top-[8px] left-2.5 h-3.5 w-3.5 text-[var(--ink-3)]" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="输入值直接反查，如 15k、订单号、文案..."
          className="field h-[28px] pl-8 text-[11.5px]"
          aria-label="按值直接反查接口"
        />
      </div>
      <button type="submit" disabled={!query.trim()} className="btn h-[28px] shrink-0 px-2.5 text-[11.5px]">
        反查
      </button>
    </form>
  );
}

function SourceBadge({ element }: { element: ElementSnapshot }) {
  if (element.manual) {
    return (
      <span className="shrink-0 rounded bg-[var(--trace-soft)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--trace-ink)]">
        按值查询
      </span>
    );
  }
  return (
    <span
      className="shrink-0 rounded bg-[var(--raised)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--code-key)]"
      title={element.selector}
    >
      &lt;{element.tagName.toLowerCase()}&gt;
    </span>
  );
}

function endpointLabel(api: CapturedApiRecord): string {
  if (api.operationName) return api.operationName;
  if (api.source === 'ssr') return api.pathname;
  const segs = api.pathname.split('/').filter(Boolean);
  return segs.length > 0 ? `/${segs.slice(-2).join('/')}` : api.pathname;
}

function PickPrompt({
  apis,
  pickerActive,
  onStartPicker,
  onInspectApi,
  onViewAllApis,
  onReloadPage,
}: TraceViewProps) {
  const recent = apis.slice(0, 6);

  return (
    <div className="space-y-3 p-3 pb-6">
      {/* Focused Hero Card */}
      <section className="card p-4">
        <p className="text-[14px] font-semibold tracking-tight text-[var(--ink)]">
          {pickerActive ? '去网页上点击任意元素' : '选取网页元素，反查来源接口'}
        </p>
        <p className="mt-1 text-[12px] leading-relaxed text-[var(--ink-2)]">
          点选页面上的文字、价格、百分比或时间，自动定位对应 API 与 JSONPath。
        </p>

        <button
          type="button"
          className="btn btn-primary mt-3.5 h-9 w-full text-[12.5px]"
          onClick={onStartPicker}
        >
          <SquareMousePointer />
          <span>{pickerActive ? '正在选取 · 去点击网页任意内容' : '选取网页元素'}</span>
        </button>

        <p className="mt-2.5 text-center text-[11px] text-[var(--ink-3)]">
          快捷键 Alt+Shift+D · 按住 Shift 可连续选取
        </p>
      </section>

      {/* Live Captured Feed Preview */}
      {recent.length > 0 ? (
        <section className="space-y-1.5">
          <div className="flex items-center justify-between px-0.5">
            <span className="section-title">本页已捕获 ({apis.length})</span>
            <button
              type="button"
              onClick={onViewAllApis}
              className="inline-flex items-center gap-0.5 text-[11.5px] font-medium text-[var(--trace-ink)] hover:underline"
            >
              <span>查看全部</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <ul className="card divide-y divide-[var(--line)] overflow-hidden">
            {recent.map((api) => {
              const isSsr = api.source === 'ssr';
              return (
                <li key={api.id}>
                  <button
                    type="button"
                    onClick={() => onInspectApi(api.id)}
                    title={api.url}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left transition-colors hover:bg-[var(--raised)]"
                  >
                    <MethodLabel method={api.method} />
                    <span className="min-w-0 flex-1 truncate font-mono text-[12px] font-medium text-[var(--ink)]">
                      {endpointLabel(api)}
                    </span>
                    {api.mocked && <span className="tag tag-mock h-[18px] px-1.5 text-[10px]">Mock</span>}
                    {!isSsr && <StatusText status={api.status} />}
                    <span className="w-9 shrink-0 text-right font-mono text-[11px] text-[var(--ink-3)] tabular-nums">
                      {isSsr ? '首屏' : formatMs(api.durationMs)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ) : (
        <div className="px-1 text-center text-[11.5px] text-[var(--ink-3)]">
          暂未捕获到请求，若页面在安装前已打开可{' '}
          <button
            type="button"
            className="font-medium text-[var(--trace-ink)] hover:underline"
            onClick={onReloadPage}
          >
            刷新页面
          </button>
        </div>
      )}
    </div>
  );
}

function NoMatch({
  element,
  apis,
  onStartPicker,
  onReloadPage,
}: TraceViewProps & { element: ElementSnapshot }) {
  const text = element.ownText || element.textContent || element.imgSrc || element.href || '（空元素）';
  return (
    <div className="motion-enter p-3">
      <div className="card p-3.5">
        <div className="flex items-baseline gap-2 border-b border-[var(--line)] pb-2.5">
          <SourceBadge element={element} />
          <span className="min-w-0 flex-1 text-[13px] font-semibold break-words">{text}</span>
        </div>

        <p className="mt-3 text-[12.5px] font-semibold">在已记录的 {apis.length} 条数据里没找到它</p>
        {element.manual ? (
          <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[12px] leading-relaxed text-[var(--ink-2)]">
            <li>支持按原值（如订单号/文案）或格式化值（如 15k、94.6%、¥2,580、URL）反查。</li>
            <li>返回它的请求可能还没触发，或在安装插件前已发出，可触发操作或刷新页面重试。</li>
          </ul>
        ) : (
          <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[12px] leading-relaxed text-[var(--ink-2)]">
            <li>可能是前端写死的文案，或服务端直出 HTML 文本。</li>
            <li>返回它的请求可能发生在插件生效前，可刷新页面重试。</li>
            <li>前端经过多字段拼接计算时，也可能无法直接反推。</li>
          </ul>
        )}

        <div className="mt-3.5 flex gap-2">
          <button type="button" className="btn flex-1" onClick={onReloadPage}>
            <RefreshCw />
            <span>刷新页面</span>
          </button>
          <button type="button" className="btn btn-ink flex-1" onClick={onStartPicker}>
            <Crosshair />
            <span>换一个选</span>
          </button>
        </div>
      </div>
    </div>
  );
}

function TraceResult({
  element,
  matches,
  highlight,
  highlightCount,
  onHighlightField,
  onOpenCode,
  onMockMatch,
  onInspectApi,
}: TraceViewProps & { element: ElementSnapshot }) {
  const top = matches[0]!;
  const others = matches.slice(1);
  const confident = top.score >= CONFIDENT_SCORE;

  const pageText = element.ownText || element.textContent || element.imgSrc || element.href;
  const isSsr = top.source === 'ssr';
  const highlighted = isFieldHighlighted(highlight, top);
  const selfKey = siblingKey(top.jsonPath);
  const siblings = Object.entries(top.parentPreview);
  const filled = siblings.filter(([, v]) => v !== null && v !== '');
  const emptyCount = siblings.length - filled.length;
  const host = hostOf(top.url);
  const rawDisplay = formatValue(top.rawValue);

  return (
    <div className="motion-enter space-y-2.5 p-3 pb-6">
      {/* Hero Trace Card */}
      <section className="card p-3.5 space-y-3">
        {/* Element Summary */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-baseline gap-2">
            <SourceBadge element={element} />
            <span className="min-w-0 text-[13.5px] leading-snug font-semibold break-words text-[var(--ink)]">
              {pageText}
            </span>
          </div>
          <span className={`tag shrink-0 ${confident ? 'tag-ok' : 'tag-trace'}`}>
            {confident ? '最佳匹配' : '可能来源'}
          </span>
        </div>

        {/* Recessed Source Box */}
        <div className="space-y-2 rounded-lg bg-[var(--raised)] p-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <MethodLabel method={top.method} />
              <div className="min-w-0 flex-1 truncate">
                {isSsr ? (
                  <span className="font-mono text-[12px] font-medium">{top.pathname}</span>
                ) : (
                  <WrappedPath path={top.pathname} />
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onInspectApi(top.apiId)}
              className="inline-flex shrink-0 items-center gap-0.5 text-[11.5px] font-medium text-[var(--trace-ink)] hover:underline"
            >
              <span>查看响应</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {(top.operationName || !isSsr) && (
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--ink-2)]">
              {!isSsr && <StatusText status={top.status} />}
              {host && <span className="truncate font-mono text-[var(--ink-3)]">{host}</span>}
              {top.operationName && (
                <span className="tag tag-trace font-mono">GQL · {top.operationName}</span>
              )}
            </div>
          )}

          <PathCopyBar path={top.jsonPath} />

          <div className="flex items-baseline justify-between gap-3 px-0.5 pt-0.5 text-[11.5px]">
            <span className="shrink-0 text-[var(--ink-3)]">接口原值</span>
            <code
              className="min-w-0 break-all font-mono font-semibold text-[var(--trace-ink)]"
              title={rawDisplay}
            >
              {rawDisplay.length > 160 ? `${rawDisplay.slice(0, 160)}…` : rawDisplay}
            </code>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 text-[11.5px] text-[var(--ink-2)]">
          <span className="min-w-0 truncate">{top.matchReason}</span>
          {isSsr && <span className="shrink-0 text-[var(--ink-3)]">首屏内嵌（不可 Mock）</span>}
        </div>

        <FieldActions
          path={top.jsonPath}
          highlighted={highlighted}
          highlightCount={highlightCount}
          onHighlight={() => onHighlightField(top.apiId, top.jsonPath)}
          onMock={isSsr ? undefined : () => onMockMatch(top)}
          onCode={() => onOpenCode(top.apiId)}
        />
      </section>

      {/* Sibling Context Card */}
      {filled.length > 1 && (
        <Pane title="同条数据里的其他字段" count={siblings.length}>
          <dl className="kv">
            {filled.map(([k, v]) => {
              const isSelf = k === selfKey;
              return (
                <div
                  key={k}
                  className={`contents ${isSelf ? 'font-semibold' : ''}`}
                >
                  <dt
                    className={`max-w-[140px] truncate rounded-l px-1 ${
                      isSelf ? 'bg-[var(--trace-soft)] !text-[var(--trace-ink)]' : ''
                    }`}
                    title={k}
                  >
                    {k}
                  </dt>
                  <dd
                    className={`truncate rounded-r px-1 ${
                      isSelf ? 'bg-[var(--trace-soft)] text-[var(--trace-ink)]' : ''
                    }`}
                    title={String(v)}
                  >
                    {formatValue(v)}
                  </dd>
                </div>
              );
            })}
          </dl>
          {emptyCount > 0 && (
            <p className="mt-1.5 text-[11px] text-[var(--ink-3)]">另有 {emptyCount} 个空字段未显示</p>
          )}
        </Pane>
      )}

      {/* Alternative Matches */}
      {others.length > 0 && (
        <Pane title="其他可能来源" count={others.length} defaultOpen={!confident}>
          <ul className="-m-3 divide-y divide-[var(--line)]">
            {others.map((m) => (
              <OtherMatch
                key={`${m.apiId}::${m.jsonPath}`}
                match={m}
                highlighted={isFieldHighlighted(highlight, m)}
                highlightCount={highlightCount}
                onHighlightField={onHighlightField}
                onOpenCode={onOpenCode}
                onMockMatch={onMockMatch}
              />
            ))}
          </ul>
        </Pane>
      )}
    </div>
  );
}

function OtherMatch({
  match,
  highlighted,
  highlightCount,
  onHighlightField,
  onOpenCode,
  onMockMatch,
}: {
  match: TraceMatch;
  highlighted: boolean;
  highlightCount: number | null;
  onHighlightField: (apiId: string, jsonPath: string) => void;
  onOpenCode: (apiId: string) => void;
  onMockMatch: (match: TraceMatch) => void;
}) {
  const [open, setOpen] = useState(false);
  const isSsr = match.source === 'ssr';
  return (
    <li>
      <button
        type="button"
        className="w-full px-3 py-2 text-left transition-colors hover:bg-[var(--raised)]"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <div className="flex items-center gap-2">
          <MethodLabel method={match.method} />
          <span className="min-w-0 flex-1 truncate font-mono text-[12px] font-medium" title={match.url}>
            {match.operationName ?? shortPath(match.pathname)}
          </span>
        </div>
        <div className="mt-1 flex min-w-0 items-baseline gap-1.5 pl-[50px]">
          <PathCrumbs path={match.jsonPath} className="truncate" />
          <span className="shrink-0 font-mono text-[11.5px] text-[var(--trace-ink)]">
            = {formatValue(match.rawValue).slice(0, 28)}
          </span>
        </div>
      </button>
      <div className="collapse-grid" data-open={open} inert={!open}>
        <div className="collapse-inner">
          <div className="bg-[var(--paper)] px-3 py-2.5">
            <p className="text-[11.5px] text-[var(--ink-2)]">{match.matchReason}</p>
            <FieldActions
              className="mt-2"
              path={match.jsonPath}
              highlighted={highlighted}
              highlightCount={highlightCount}
              onHighlight={() => onHighlightField(match.apiId, match.jsonPath)}
              onMock={isSsr ? undefined : () => onMockMatch(match)}
              onCode={() => onOpenCode(match.apiId)}
            />
          </div>
        </div>
      </div>
    </li>
  );
}
