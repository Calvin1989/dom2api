import { useEffect, useState, type FormEvent } from 'react';
import { ChevronRight, Crosshair, RefreshCw, Search, SquareMousePointer } from 'lucide-react';
import type { CapturedApiRecord, ElementSnapshot, TraceMatch } from '../../../src/core/types';
import { formatMatchReason } from '../../../src/core/i18n';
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
import { useI18n } from '../i18nContext';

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
  const { t } = useI18n();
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
          placeholder={t('trace.searchPlaceholder')}
          className="field h-[28px] pl-8 text-[11.5px]"
          aria-label={t('trace.searchAria')}
        />
      </div>
      <button type="submit" disabled={!query.trim()} className="btn h-[28px] shrink-0 px-2.5 text-[11.5px]">
        {t('trace.searchBtn')}
      </button>
    </form>
  );
}

function SourceBadge({ element }: { element: ElementSnapshot }) {
  const { t } = useI18n();
  if (element.manual) {
    return (
      <span className="shrink-0 rounded bg-[var(--trace-soft)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--trace-ink)]">
        {t('trace.mode.value')}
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
  const { t } = useI18n();
  const recent = apis.slice(0, 6);

  return (
    <div className="space-y-3 p-3 pb-6">
      {/* Focused Hero Card */}
      <section className="card p-4">
        <p className="text-[14px] font-semibold tracking-tight text-[var(--ink)]">
          {pickerActive ? t('trace.hero.titlePicking') : t('trace.hero.title')}
        </p>
        <p className="mt-1 text-[12px] leading-relaxed text-[var(--ink-2)]">
          {t('trace.hero.desc')}
        </p>

        <button
          type="button"
          className="btn btn-primary mt-3.5 h-9 w-full text-[12.5px]"
          onClick={onStartPicker}
        >
          <SquareMousePointer />
          <span>{pickerActive ? t('trace.hero.btnPicking') : t('trace.hero.btn')}</span>
        </button>

        <p className="mt-2.5 text-center text-[11px] text-[var(--ink-3)]">
          {t('trace.hero.shortcut')}
        </p>
        <p className="mt-1.5 text-center text-[10.5px] text-[var(--ink-3)]">
          {t('trace.hero.boundaries')}
        </p>
      </section>

      {/* Live Captured Feed Preview */}
      {recent.length > 0 ? (
        <section className="space-y-1.5">
          <div className="flex items-center justify-between px-0.5">
            <span className="section-title">{t('trace.recent.title', { count: apis.length })}</span>
            <button
              type="button"
              onClick={onViewAllApis}
              className="inline-flex items-center gap-0.5 text-[11.5px] font-medium text-[var(--trace-ink)] hover:underline"
            >
              <span>{t('trace.recent.viewAll')}</span>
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
                      {isSsr ? t('ui.ssrBadge') : formatMs(api.durationMs)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ) : (
        <div className="px-1 text-center text-[11.5px] text-[var(--ink-3)]">
          {t('trace.empty.prefix')}
          <button
            type="button"
            className="font-medium text-[var(--trace-ink)] hover:underline"
            onClick={onReloadPage}
          >
            {t('trace.empty.reload')}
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
  const { t } = useI18n();
  const text = element.ownText || element.textContent || element.imgSrc || element.href || t('trace.emptyElement');
  return (
    <div className="motion-enter p-3">
      <div className="card p-3.5">
        <div className="flex items-baseline gap-2 border-b border-[var(--line)] pb-2.5">
          <SourceBadge element={element} />
          <span className="min-w-0 flex-1 text-[13px] font-semibold break-words">{text}</span>
        </div>

        <p className="mt-3 text-[12.5px] font-semibold">{t('trace.noMatch.title', { count: apis.length })}</p>
        {element.manual ? (
          <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[12px] leading-relaxed text-[var(--ink-2)]">
            <li>{t('trace.noMatch.manual1')}</li>
            <li>{t('trace.noMatch.manual2')}</li>
          </ul>
        ) : (
          <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[12px] leading-relaxed text-[var(--ink-2)]">
            <li>{t('trace.noMatch.dom1')}</li>
            <li>{t('trace.noMatch.dom2')}</li>
            <li>{t('trace.noMatch.dom3')}</li>
            <li>{t('trace.noMatch.dom4')}</li>
          </ul>
        )}

        <div className="mt-3.5 flex gap-2">
          <button type="button" className="btn flex-1" onClick={onReloadPage}>
            <RefreshCw />
            <span>{t('app.reloadPage')}</span>
          </button>
          <button type="button" className="btn btn-ink flex-1" onClick={onStartPicker}>
            <Crosshair />
            <span>{t('trace.noMatch.pickAnother')}</span>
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
  const { locale, t } = useI18n();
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
            {confident ? t('trace.badge.best') : t('trace.badge.possible')}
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
              <span>{t('trace.inspectResponse')}</span>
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
            <span className="shrink-0 text-[var(--ink-3)]">{t('trace.rawValue')}</span>
            <code
              className="min-w-0 break-all font-mono font-semibold text-[var(--trace-ink)]"
              title={rawDisplay}
            >
              {rawDisplay.length > 160 ? `${rawDisplay.slice(0, 160)}…` : rawDisplay}
            </code>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 text-[11.5px] text-[var(--ink-2)]">
          <span className="min-w-0 truncate">{formatMatchReason(top, locale)}</span>
          {isSsr && <span className="shrink-0 text-[var(--ink-3)]">{t('trace.ssrImmutable')}</span>}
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
        <Pane title={t('trace.siblings.title')} count={siblings.length}>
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
            <p className="mt-1.5 text-[11px] text-[var(--ink-3)]">
              {t('trace.siblings.empty', { count: emptyCount })}
            </p>
          )}
        </Pane>
      )}

      {/* Alternative Matches */}
      {others.length > 0 && (
        <Pane title={t('trace.others.title')} count={others.length} defaultOpen={!confident}>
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
  const { locale } = useI18n();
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
            <p className="text-[11.5px] text-[var(--ink-2)]">{formatMatchReason(match, locale)}</p>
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
