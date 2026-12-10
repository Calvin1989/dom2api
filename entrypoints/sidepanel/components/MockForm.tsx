import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { MAX_MOCK_DELAY_MS, parseJsonPath } from '../../../src/core/mockEngine';
import type { MockRule } from '../../../src/core/types';
import { formatMs, hostOf } from './ui';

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

function describeValue(raw: string): string {
  const t = raw.trim();
  if (t === '') return '将写入空字符串 ""';
  try {
    const v: unknown = JSON.parse(t);
    if (Array.isArray(v)) return `将写入数组（${v.length} 项）`;
    if (v === null) return '将写入 null';
    if (typeof v === 'object') return '将写入对象';
    if (typeof v === 'number') return '将写入数字';
    if (typeof v === 'boolean') return '将写入布尔值';
    return '将写入字符串';
  } catch {
    return '不是 JSON，将按字符串写入';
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
    if (!url) return setError('请填写接口 URL 片段（如 /api/jobs）');

    let path = '';
    let value = '';
    if (mode === 'field') {
      path = jsonPath.trim();
      if (!path || path === '$') return setError('请填写字段路径（如 $.data.list[0].title）');
      try {
        parseJsonPath(path);
      } catch (err) {
        return setError(err instanceof Error ? err.message : '字段路径格式有误');
      }
      value = valueJson.trim() === '' ? '""' : valueJson.trim();
    } else if (mode === 'whole') {
      try {
        JSON.parse(bodyJson);
      } catch (err) {
        return setError(`响应内容不是合法 JSON：${err instanceof Error ? err.message : ''}`);
      }
      path = '$';
      value = JSON.stringify(JSON.parse(bodyJson));
    }

    let delayMs: number | undefined;
    if (delay.trim() !== '') {
      const n = Number(delay);
      if (!Number.isFinite(n) || n < 0 || n > MAX_MOCK_DELAY_MS) {
        return setError(`延迟要在 0 到 ${MAX_MOCK_DELAY_MS} 毫秒之间`);
      }
      delayMs = n > 0 ? Math.round(n) : undefined;
    }
    let statusOverride: number | undefined;
    if (status.trim() !== '') {
      const s = Number(status);
      if (!Number.isInteger(s) || s < 200 || s > 599) return setError('状态码须为 200–599 之间的整数');
      statusOverride = s;
    }
    if (mode === 'none' && !delayMs && !statusOverride) {
      return setError('「只改网络」至少需设置延迟或状态码');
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
    ['field', '改字段'],
    ['whole', '整包替换'],
    ['none', '只改网络'],
  ];

  return (
    <form onSubmit={submit} className="card space-y-3 p-3.5">
      <div className="flex items-center justify-between">
        <span className="text-[13px] font-semibold">
          {draft.editingRuleId ? '编辑规则' : '新建 Mock 规则'}
        </span>
        <span className="tag tag-mock">Mock</span>
      </div>

      <div>
        <label className="field-label" htmlFor="mock-url">
          匹配请求（URL 片段或 /正则/）
        </label>
        <div className="flex gap-1.5">
          <select
            className="field w-[76px] shrink-0 font-mono"
            value={method}
            onChange={(e) => setMethod(e.target.value)}
            aria-label="请求方法"
          >
            {METHODS.map((m) => (
              <option key={m} value={m}>
                {m || '全部'}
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
              GraphQL 操作名（可选）
            </label>
            <input
              id="mock-op"
              className="field font-mono"
              value={operation}
              onChange={(e) => setOperation(e.target.value)}
              placeholder="留空则匹配该地址全部操作"
            />
          </div>
        )}
      </div>

      <div>
        <span className="field-label">改写模式</span>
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
              字段路径（[0] 改为 [*] 可批量改列表）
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
              替换为
            </label>
            <input
              id="mock-value"
              className="field font-mono"
              value={valueJson}
              onChange={(e) => setValueJson(e.target.value)}
              placeholder='[] 或 0 或 "超长测试文本"'
            />
            <p className="mt-1 text-[11px] text-[var(--mock-ink)]">{describeValue(valueJson)}</p>
          </div>
        </div>
      )}

      {mode === 'whole' && (
        <div className="space-y-2">
          <div>
            <label className="field-label" htmlFor="mock-body">
              响应 JSON 内容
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
            <span>跳过真实网络请求，本地直接返回</span>
          </label>
        </div>
      )}

      {/* Compact Network Controls */}
      <div className="grid grid-cols-2 gap-2.5 rounded-lg bg-[var(--raised)] p-2.5">
        <div>
          <span className="field-label">延迟</span>
          <div className="flex flex-wrap items-center gap-1">
            {DELAYS.map((d) => (
              <Chip key={d} on={(Number(delay) || 0) === d} onClick={() => setDelay(d ? String(d) : '')}>
                {d === 0 ? '无' : formatMs(d)}
              </Chip>
            ))}
            <input
              className="field h-6 w-[58px] px-1.5 font-mono text-[11px]"
              inputMode="numeric"
              value={delay}
              onChange={(e) => setDelay(e.target.value.replace(/[^\d]/g, ''))}
              placeholder="ms"
              aria-label="自定义延迟毫秒"
            />
          </div>
        </div>
        <div>
          <span className="field-label">状态码</span>
          <div className="flex flex-wrap items-center gap-1">
            <Chip on={status === ''} onClick={() => setStatus('')}>
              原样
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
              placeholder="其他"
              aria-label="自定义状态码"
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
          <span>仅对当前站点生效 ({hostOf(scopeOrigin)})</span>
        </label>
      )}

      {error && (
        <p className="rounded-md bg-[var(--bad-soft)] px-2.5 py-1.5 text-[11.5px] text-[var(--bad)]" role="alert">
          {error}
        </p>
      )}

      <div className="flex gap-2 pt-0.5">
        <button type="submit" className="btn btn-mock-solid flex-1">
          {draft.editingRuleId ? '保存修改' : '保存规则'}
        </button>
        <button type="button" className="btn" onClick={onCancel}>
          取消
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
