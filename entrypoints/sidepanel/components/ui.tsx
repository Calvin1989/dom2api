import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, ChevronRight, Code2, Copy, ScanSearch, Wand2 } from 'lucide-react';
import { splitJsonPath } from '../../../src/core/mockEngine';
import { useI18n } from '../i18nContext';

/** Copy text and report success for ~1.4s. */
export function useCopy(): [string | null, (key: string, text: string) => void] {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = useCallback((key: string, text: string) => {
    void navigator.clipboard
      .writeText(text)
      .then(() => {
        setCopiedKey(key);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setCopiedKey(null), 1400);
      })
      .catch(() => {});
  }, []);
  return [copiedKey, copy];
}

export function CopyButton({
  text,
  label,
  className = 'btn',
}: {
  text: string;
  label?: string;
  className?: string;
}) {
  const { t } = useI18n();
  const [copied, copy] = useCopy();
  const done = copied === 'x';
  return (
    <button type="button" className={className} onClick={() => copy('x', text)}>
      {done ? <Check style={{ color: 'var(--ok)' }} /> : <Copy />}
      <span>{done ? t('ui.copied') : (label ?? t('ui.copy'))}</span>
    </button>
  );
}

/**
 * `$.data.list[0].salaryMin` rendered as `data / list[0] / salaryMin`.
 */
export function PathCrumbs({ path, className = '' }: { path: string; className?: string }) {
  const { t } = useI18n();
  const parts = splitJsonPath(path);
  if (parts.length === 0) {
    return <span className={`font-mono text-[11.5px] text-[var(--ink-2)] ${className}`}>{t('ui.wholeResponse')}</span>;
  }
  return (
    <span className={`font-mono text-[11.5px] leading-relaxed break-all ${className}`} title={path}>
      {parts.map((p, i) => (
        <span key={i}>
          {i > 0 && <span className="mx-1 text-[var(--ink-3)]">/</span>}
          <span className={i === parts.length - 1 ? 'font-semibold text-[var(--trace-ink)]' : 'text-[var(--ink-2)]'}>
            {p.key}
            {p.index}
          </span>
        </span>
      ))}
    </span>
  );
}

/** Recessed click-to-copy bar showing the readable path and full JSONPath tooltip. */
export function PathCopyBar({ path, className = '' }: { path: string; className?: string }) {
  const { t } = useI18n();
  const [copied, copy] = useCopy();
  const done = copied === 'path';
  return (
    <button
      type="button"
      onClick={() => copy('path', path)}
      title={t('ui.copyJsonPathTitle', { path })}
      className={`group flex w-full items-center justify-between gap-2 rounded-md border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1.5 text-left transition hover:border-[var(--line-strong)] ${className}`}
    >
      <PathCrumbs path={path} className="min-w-0 flex-1 truncate" />
      <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-[var(--ink-3)] group-hover:text-[var(--ink)]">
        {done ? (
          <>
            <Check className="h-3.5 w-3.5 text-[var(--ok)]" />
            <span className="text-[var(--ok)]">{t('ui.copied')}</span>
          </>
        ) : (
          <>
            <Copy className="h-3 w-3" />
            <span>{t('ui.copy')}</span>
          </>
        )}
      </span>
    </button>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  tone = 'mock',
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  tone?: 'mock' | 'trace';
}) {
  const on = tone === 'mock' ? 'var(--mock)' : 'var(--trace)';
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      title={label}
      onClick={() => onChange(!checked)}
      className="relative h-[18px] w-[32px] shrink-0 rounded-full transition-colors duration-200 ease-[var(--ease-out)]"
      style={{ background: checked ? on : 'var(--line-strong)' }}
    >
      <span
        className="absolute top-[2px] left-[2px] h-[14px] w-[14px] rounded-full bg-white shadow-xs transition-transform duration-200"
        style={{
          transform: checked ? 'translateX(14px)' : 'none',
          transitionTimingFunction: 'var(--ease-spring)',
        }}
      />
    </button>
  );
}

export function MethodLabel({ method }: { method: string }) {
  const { t } = useI18n();
  const m = method.toUpperCase();
  const cls = m === 'SSR' ? 'method-ssr' : m === 'GET' ? 'method-get' : 'method-write';
  return <span className={`method-pill ${cls}`}>{m === 'SSR' ? t('ui.ssrBadge') : m}</span>;
}

export function StatusText({ status }: { status: number }) {
  const { t } = useI18n();
  if (status === 0) {
    return (
      <span
        className="inline-flex items-center gap-1 font-mono text-[11px] tabular-nums text-[var(--bad)]"
        title={t('ui.networkErrTitle')}
      >
        <span className="h-1.5 w-1.5 rounded-full" style={{ background: 'var(--bad)' }} />
        <span>ERR</span>
      </span>
    );
  }
  const ok = status >= 200 && status < 400;
  return (
    <span className="inline-flex items-center gap-1 font-mono text-[11px] tabular-nums text-[var(--ink-2)]">
      <span
        className="h-1.5 w-1.5 rounded-full"
        style={{ background: ok ? 'var(--ok)' : 'var(--bad)' }}
      />
      <span style={{ color: ok ? 'var(--ink-2)' : 'var(--bad)' }}>{status}</span>
    </span>
  );
}

export function formatValue(v: unknown): string {
  if (typeof v === 'string') return JSON.stringify(v);
  return JSON.stringify(v) ?? String(v);
}

export function formatMs(ms: number): string {
  return ms >= 1000 ? `${Math.round(ms / 100) / 10}s` : `${ms}ms`;
}

/** Long URL paths wrap only at "/" boundaries, never inside a word. */
export function WrappedPath({ path }: { path: string }) {
  const parts = path.split('/');
  return (
    <span className="font-mono text-[12px] font-medium leading-[18px] text-[var(--ink)]">
      {parts.map((p, i) => (
        <span key={i}>
          {i > 0 && '/'}
          {i > 0 && <wbr />}
          {p}
        </span>
      ))}
    </span>
  );
}

/** Host of a URL or origin, '' when it can't be parsed. */
export function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return '';
  }
}

/** Keep the distinctive end of a long path: `/wapi/zpCommon/data/getCityShowPosition` -> `…/data/getCityShowPosition`. */
export function shortPath(pathname: string, max = 34): string {
  if (pathname.length <= max) return pathname;
  const segs = pathname.split('/').filter(Boolean);
  let out = '';
  for (let i = segs.length - 1; i >= 0; i--) {
    const next = `/${segs[i]}${out}`;
    if (next.length + 1 > max && out) break;
    out = next;
  }
  return `…${out}`;
}

export function Pane({
  title,
  count,
  defaultOpen = true,
  children,
}: {
  title: string;
  count?: number | string;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="card overflow-hidden">
      <button
        type="button"
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left transition hover:bg-[var(--raised)]"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="flex items-center gap-1.5 text-[12px] font-semibold text-[var(--ink)]">
          <ChevronRight
            className={`h-3.5 w-3.5 text-[var(--ink-3)] transition-transform duration-200 ease-[var(--ease-out)] ${
              open ? 'rotate-90' : ''
            }`}
          />
          <span>{title}</span>
        </span>
        {count !== undefined && (
          <span className="rounded-full bg-[var(--raised)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--ink-2)]">
            {count}
          </span>
        )}
      </button>
      <div className="collapse-grid" data-open={open} inert={!open}>
        <div className="collapse-inner">
          <div className="border-t border-[var(--line)] p-3">{children}</div>
        </div>
      </div>
    </section>
  );
}

/** The actions available on one field, wherever a field is shown. */
export function FieldActions({
  path,
  highlighted,
  highlightCount,
  onHighlight,
  onMock,
  onCode,
  className = '',
}: {
  path: string;
  highlighted: boolean;
  highlightCount: number | null;
  onHighlight: () => void;
  /** Omitted for first-load (SSR) data, which has no request to mock. */
  onMock?: () => void;
  onCode?: () => void;
  className?: string;
}) {
  const { t } = useI18n();
  return (
    <div className={`actionbar ${className}`}>
      <CopyButton text={path} label={t('ui.copyPath')} className="" />
      <button
        type="button"
        aria-pressed={highlighted}
        onClick={onHighlight}
        title={t('ui.highlightTitle')}
      >
        <ScanSearch />
        <span>
          {highlighted ? t('ui.highlightedCount', { count: highlightCount ?? 0 }) : t('ui.highlight')}
        </span>
      </button>
      {onMock && (
        <button type="button" className="is-mock" onClick={onMock} title={t('ui.mockActionTitle')}>
          <Wand2 />
          <span>Mock</span>
        </button>
      )}
      {onCode && (
        <button type="button" onClick={onCode} title={t('ui.codeActionTitle')}>
          <Code2 />
          <span>{t('ui.code')}</span>
        </button>
      )}
    </div>
  );
}
