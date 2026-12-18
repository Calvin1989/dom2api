import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { MAX_MOCK_DELAY_MS, parseJsonPath } from '../../../src/core/mockEngine';
import type { MockRule } from '../../../src/core/types';
import { formatMs, hostOf } from './ui';
import { useI18n } from '../i18nContext';

export type MockMode = 'field' | 'whole' | 'none';

export interface MockDraft {
  editingRuleId?: string;
  urlPattern: string;
  method: string;
  operationName?: string;
  mode: MockMode;
  jsonPath: string;
  valueJson: string;
  bodyJson: string;
  bypassNetwork: boolean;
  delayMs?: number;
  statusOverride?: number;
  scopeOrigin?: string | null;
}

export function emptyDraft(): MockDraft {
  return { urlPattern: '', method: '', mode: 'field', jsonPath: '', valueJson: '', bodyJson: '', bypassNetwork: false };
}

export function newRuleId(): string {
  return `mock_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

const METHODS = ['', 'GET', 'POST', 'PUT', 'PATCH', 'DELETE'];
const DELAYS = [0, 1000, 3000];
const STATUSES = [401, 404, 500];

function describeValue(raw: string, t: ReturnType<typeof useI18n>['t']): string {
  const trimmed = raw.trim();
  if (trimmed === '') return t('mock.form.val.emptyStr');
  try {
    const v: unknown = JSON.parse(trimmed);
    if (Array.isArray(v)) return t('mock.form.val.array', { count: v.length });
    if (v === null) return t('mock.form.val.null');
    if (typeof v === 'object') return t('mock.form.val.object');
    if (typeof v === 'number') return t('mock.form.val.number');
    if (typeof v === 'boolean') return t('mock.form.val.boolean');
    return t('mock.form.val.string');
  } catch {
    return t('mock.form.val.rawStr');
  }
}

export function MockForm({
  draft,
  tabOrigin,
  existing,
  onCancel,
  onSave,
}: {
  draft: MockDraft;
  tabOrigin: string;
  existing: MockRule[];
  onCancel: () => void;
  onSave: (rule: MockRule) => void;
}) {
  const { t } = useI18n();
  const [urlPattern, setUrlPattern] = useState(draft.urlPattern);
  const [method, setMethod] = useState(draft.method.toUpperCase());
  const [operation, setOperation] = useState(draft.operationName ?? '');
  const showOperation = Boolean(draft.operationName) || /graphql/i.test(urlPattern);
  const [mode, setMode] = useState<MockMode>(draft.mode);
  const [jsonPath, setJsonPath] = useState(draft.jsonPath);
  const [valueJson, setValueJson] = useState(draft.valueJson);
  const [bodyJson, setBodyJson] = useState(draft.bodyJson);
  const [bypass, setBypass] = useState(draft.bypassNetwork);
  const [delay, setDelay] = useState(draft.delayMs ? String(draft.delayMs) : '');
  const [status, setStatus] = useState(draft.statusOverride ? String(draft.statusOverride) : '');
  const [onlyThisSite, setOnlyThisSite] = useState(
    draft.scopeOrigin === undefined ? Boolean(tabOrigin) : draft.scopeOrigin !== null,
  );
  const [error, setError] = useState<string | null>(null);
  const firstRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    firstRef.current?.focus();
  }, []);

  const scopeOrigin =
    draft.scopeOrigin && draft.scopeOrigin !== tabOrigin ? draft.scopeOrigin : tabOrigin;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const url = urlPattern.trim();
    if (!url) return setError(t('mock.form.err.url'));

    let path = '';
    let value = '';
    if (mode === 'field') {
      path = jsonPath.trim();
      if (!path || path === '$') return setError(t('mock.form.err.path'));
      try {
        parseJsonPath(path);
      } catch (err) {
        return setError(err instanceof Error ? err.message : t('mock.form.err.pathInvalid'));
      }
      value = valueJson.trim() === '' ? '""' : valueJson.trim();
    } else if (mode === 'whole') {
      try {
        JSON.parse(bodyJson);
      } catch (err) {
        return setError(
          t('mock.form.err.bodyJson', { msg: err instanceof Error ? err.message : '' }),
        );
      }
      path = '$';
      value = JSON.stringify(JSON.parse(bodyJson));
    }

    let delayMs: number | undefined;
    if (delay.trim() !== '') {
      const n = Number(delay);
      if (!Number.isFinite(n) || n < 0 || n > MAX_MOCK_DELAY_MS) {
        return setError(t('mock.form.err.delay', { max: MAX_MOCK_DELAY_MS }));
      }
      delayMs = n > 0 ? Math.round(n) : undefined;
    }
    let statusOverride: number | undefined;
    if (status.trim() !== '') {
      const s = Number(status);
      if (!Number.isInteger(s) || s < 200 || s > 599) return setError(t('mock.form.err.status'));
      statusOverride = s;
    }
    if (mode === 'none' && !delayMs && !statusOverride) {
      return setError(t('mock.form.err.noneMode'));
    }

    const prev = existing.find((r) => r.id === draft.editingRuleId);
    onSave({
      id: prev?.id ?? newRuleId(),
      enabled: prev?.enabled ?? true,
      createdAt: prev?.createdAt ?? Date.now(),
      urlPattern: url,
      method,
      operationName: showOperation && operation.trim() ? operation.trim() : undefined,
      scopeOrigin: onlyThisSite && scopeOrigin ? scopeOrigin : undefined,
      jsonPath: path,
      valueJson: value,
      bypassNetwork: mode === 'whole' && bypass ? true : undefined,
      delayMs,
      statusOverride,
    });
  };

  const modes: Array<[MockMode, string]> = [
    ['field', t('mock.form.mode.field')],
    ['whole', t('mock.form.mode.whole')],
    ['none', t('mock.form.mode.none')],
  ];

  return (
    <form onSubmit={submit} className="card space-y-3 p-3.5">
      <div className="flex items-center justify-between">
        <span className="text-[13px] font-semibold">
          {draft.editingRuleId ? t('mock.form.editTitle') : t('mock.form.newTitle')}
        </span>
        <span className="tag tag-mock">Mock</span>
      </div>

      <div>
        <label className="field-label" htmlFor="mock-url">
          {t('mock.form.urlLabel')}
        </label>
        <div className="flex gap-1.5">
          <select
            className="field w-[76px] shrink-0 font-mono"
            value={method}
            onChange={(e) => setMethod(e.target.value)}
            aria-label={t('mock.form.methodAria')}
          >
            {METHODS.map((m) => (
              <option key={m} value={m}>
                {m || t('mock.form.allMethods')}
              </option>
            ))}
          </select>
          <input
            id="mock-url"
            ref={firstRef}
            className="field font-mono"
            value={urlPattern}
            onChange={(e) => setUrlPattern(e.target.value)}
            placeholder="/api/jobs"
          />
        </div>
        {showOperation && (
          <div className="mt-2">
            <label className="field-label" htmlFor="mock-op">
              {t('mock.form.opLabel')}
            </label>
            <input
              id="mock-op"
              className="field font-mono"
              value={operation}
              onChange={(e) => setOperation(e.target.value)}
              placeholder={t('mock.form.opPlaceholder')}
            />
          </div>
        )}
      </div>

      <div>
        <span className="field-label">{t('mock.form.modeLabel')}</span>
        <div className="seg-track grid w-full grid-cols-3" role="radiogroup">
          {modes.map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={mode === key}
              onClick={() => setMode(key)}
              className="seg-btn h-[26px]"
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {mode === 'field' && (
        <div className="space-y-2.5">
          <div>
            <label className="field-label" htmlFor="mock-path">
              {t('mock.form.pathLabel')}
            </label>
            <input
              id="mock-path"
              className="field font-mono"
              value={jsonPath}
              onChange={(e) => setJsonPath(e.target.value)}
              placeholder="$.data.list[0].title"
            />
          </div>
          <div>
            <label className="field-label" htmlFor="mock-value">
              {t('mock.form.valueLabel')}
            </label>
            <input
              id="mock-value"
              className="field font-mono"
              value={valueJson}
              onChange={(e) => setValueJson(e.target.value)}
              placeholder={t('mock.form.valuePlaceholder')}
            />
            <p className="mt-1 text-[11px] text-[var(--mock-ink)]">{describeValue(valueJson, t)}</p>
          </div>
        </div>
      )}

      {mode === 'whole' && (
        <div className="space-y-2">
          <div>
            <label className="field-label" htmlFor="mock-body">
              {t('mock.form.bodyLabel')}
            </label>
            <textarea
              id="mock-body"
              className="field font-mono text-[11.5px]"
              rows={8}
              spellCheck={false}
              value={bodyJson}
              onChange={(e) => setBodyJson(e.target.value)}
              placeholder='{ "code": 0, "data": { "list": [] } }'
            />
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-[12px]">
            <input
              type="checkbox"
              className="accent-[var(--mock)]"
              checked={bypass}
              onChange={(e) => setBypass(e.target.checked)}
            />
            <span>{t('mock.form.bypassLabel')}</span>
          </label>
        </div>
      )}

      {/* Compact Network Controls */}
      <div className="grid grid-cols-2 gap-2.5 rounded-lg bg-[var(--raised)] p-2.5">
        <div>
          <span className="field-label">{t('mock.form.delayLabel')}</span>
          <div className="flex flex-wrap items-center gap-1">
            {DELAYS.map((d) => (
              <Chip key={d} on={(Number(delay) || 0) === d} onClick={() => setDelay(d ? String(d) : '')}>
                {d === 0 ? t('mock.form.delayNone') : formatMs(d)}
              </Chip>
            ))}
            <input
              className="field h-6 w-[58px] px-1.5 font-mono text-[11px]"
              inputMode="numeric"
              value={delay}
              onChange={(e) => setDelay(e.target.value.replace(/[^\d]/g, ''))}
              placeholder="ms"
              aria-label={t('mock.form.delayAria')}
            />
          </div>
        </div>
        <div>
          <span className="field-label">{t('mock.form.statusLabel')}</span>
          <div className="flex flex-wrap items-center gap-1">
            <Chip on={status === ''} onClick={() => setStatus('')}>
              {t('mock.form.statusOriginal')}
            </Chip>
            {STATUSES.map((s) => (
              <Chip key={s} on={status === String(s)} onClick={() => setStatus(String(s))}>
                {s}
              </Chip>
            ))}
            <input
              className="field h-6 w-[48px] px-1.5 font-mono text-[11px]"
              inputMode="numeric"
              value={status}
              onChange={(e) => setStatus(e.target.value.replace(/[^\d]/g, ''))}
              placeholder={t('mock.form.statusOther')}
              aria-label={t('mock.form.statusAria')}
            />
          </div>
        </div>
      </div>

      {(tabOrigin || draft.scopeOrigin) && (
        <label className="flex cursor-pointer items-center gap-2 text-[12px] text-[var(--ink-2)]">
          <input
            type="checkbox"
            className="accent-[var(--mock)]"
            checked={onlyThisSite}
            onChange={(e) => setOnlyThisSite(e.target.checked)}
          />
          <span>{t('mock.form.onlySite', { host: hostOf(scopeOrigin) })}</span>
        </label>
      )}

      {error && (
        <p className="rounded-md bg-[var(--bad-soft)] px-2.5 py-1.5 text-[11.5px] text-[var(--bad)]" role="alert">
          {error}
        </p>
      )}

      <div className="flex gap-2 pt-0.5">
        <button type="submit" className="btn btn-mock-solid flex-1">
          {draft.editingRuleId ? t('mock.form.saveEdit') : t('mock.form.saveNew')}
        </button>
        <button type="button" className="btn" onClick={onCancel}>
          {t('mock.form.cancel')}
        </button>
      </div>
    </form>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={`h-6 rounded-[5px] border px-1.5 font-mono text-[11px] transition-colors ${
        on
          ? 'border-[var(--mock-border)] bg-[var(--mock-soft)] font-semibold text-[var(--mock-ink)]'
          : 'border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink-2)] hover:bg-[var(--hover)]'
      }`}
    >
      {children}
    </button>
  );
}
