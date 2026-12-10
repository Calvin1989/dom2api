import { useMemo, useRef, useState } from 'react';
import { ChevronRight, Download, Pencil, Plus, RefreshCw, Trash2, Upload } from 'lucide-react';
import { isWholeBodyRule } from '../../../src/core/mockEngine';
import type { CapturedApiRecord, MockRule } from '../../../src/core/types';
import { MockForm, emptyDraft, newRuleId, type MockDraft } from './MockForm';
import { PathCrumbs, Toggle, hostOf, formatMs } from './ui';

export { emptyDraft, type MockDraft };

function draftFromRule(rule: MockRule): MockDraft {
  const whole = isWholeBodyRule(rule);
  const hasPath = rule.jsonPath.trim() !== '';
  let body = rule.valueJson;
  if (whole) {
    try {
      body = JSON.stringify(JSON.parse(rule.valueJson), null, 2);
    } catch {
      // keep raw text
    }
  }
  return {
    editingRuleId: rule.id,
    urlPattern: rule.urlPattern,
    method: rule.method ?? '',
    operationName: rule.operationName,
    mode: whole ? 'whole' : hasPath ? 'field' : 'none',
    jsonPath: whole ? '' : rule.jsonPath,
    valueJson: whole ? '' : rule.valueJson,
    bodyJson: whole ? body : '',
    bypassNetwork: Boolean(rule.bypassNetwork),
    delayMs: rule.delayMs,
    statusOverride: rule.statusOverride,
    scopeOrigin: rule.scopeOrigin ?? null,
  };
}

interface MockViewProps {
  rules: MockRule[];
  paused: boolean;
  draft: MockDraft | null;
  tabOrigin: string;
  apis: CapturedApiRecord[];
  onSaveRules: (next: MockRule[]) => void;
  onSetPaused: (paused: boolean) => void;
  onOpenDraft: (draft: MockDraft | null) => void;
  onReloadPage: () => void;
}

export function MockView({
  rules,
  paused,
  draft,
  tabOrigin,
  apis,
  onSaveRules,
  onSetPaused,
  onOpenDraft,
  onReloadPage,
}: MockViewProps) {
  const [savedNotice, setSavedNotice] = useState(false);
  const [othersOpen, setOthersOpen] = useState(false);
  const [ioMessage, setIoMessage] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const hits = useMemo(() => {
    const out = new Map<string, number>();
    for (const api of apis) {
      for (const id of api.appliedMockRuleIds ?? []) out.set(id, (out.get(id) ?? 0) + 1);
    }
    return out;
  }, [apis]);

  const forThisSite = rules.filter((r) => !r.scopeOrigin || r.scopeOrigin === tabOrigin);
  const forOtherSites = rules.filter((r) => r.scopeOrigin && r.scopeOrigin !== tabOrigin);
  const activeHere = forThisSite.filter((r) => r.enabled).length;

  const save = (rule: MockRule) => {
    const exists = rules.some((r) => r.id === rule.id);
    onSaveRules(exists ? rules.map((r) => (r.id === rule.id ? rule : r)) : [rule, ...rules]);
    onOpenDraft(null);
    setSavedNotice(!rule.scopeOrigin || rule.scopeOrigin === tabOrigin);
  };

  const exportRules = () => {
    const blob = new Blob([JSON.stringify(rules, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'dom2api-mock-rules.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  const importRules = async (file: File) => {
    try {
      const parsed: unknown = JSON.parse(await file.text());
      if (!Array.isArray(parsed)) throw new Error('文件内容应是规则数组');
      const taken = new Set(rules.map((r) => r.id));
      const incoming: MockRule[] = [];
      for (const item of parsed) {
        if (!item || typeof item !== 'object' || typeof (item as MockRule).urlPattern !== 'string') continue;
        const r = item as MockRule;
        const id = typeof r.id === 'string' && !taken.has(r.id) ? r.id : newRuleId();
        taken.add(id);
        incoming.push({
          id,
          enabled: r.enabled !== false,
          urlPattern: r.urlPattern,
          method: typeof r.method === 'string' ? r.method : undefined,
          operationName: typeof r.operationName === 'string' ? r.operationName : undefined,
          scopeOrigin: typeof r.scopeOrigin === 'string' ? r.scopeOrigin : undefined,
          jsonPath: typeof r.jsonPath === 'string' ? r.jsonPath : '',
          valueJson: typeof r.valueJson === 'string' ? r.valueJson : '',
          delayMs: typeof r.delayMs === 'number' ? r.delayMs : undefined,
          statusOverride: typeof r.statusOverride === 'number' ? r.statusOverride : undefined,
          bypassNetwork: typeof r.bypassNetwork === 'boolean' ? r.bypassNetwork : undefined,
          createdAt: typeof r.createdAt === 'number' ? r.createdAt : Date.now(),
        });
      }
      if (incoming.length === 0) throw new Error('文件里没有可用的规则');
      onSaveRules([...incoming, ...rules]);
      setIoMessage(`已导入 ${incoming.length} 条规则`);
    } catch (err) {
      setIoMessage(`导入失败：${err instanceof Error ? err.message : '文件不是合法 JSON'}`);
    }
  };

  const renderRule = (rule: MockRule) => (
    <RuleRow
      key={rule.id}
      rule={rule}
      tabOrigin={tabOrigin}
      hits={hits.get(rule.id) ?? 0}
      paused={paused}
      onToggle={() => onSaveRules(rules.map((r) => (r.id === rule.id ? { ...r, enabled: !r.enabled } : r)))}
      onEdit={() => onOpenDraft(draftFromRule(rule))}
      onDelete={() => onSaveRules(rules.filter((r) => r.id !== rule.id))}
    />
  );

  return (
    <div className="space-y-2.5 p-3 pb-6">
      {/* Status Header Card */}
      <div className="card flex items-center gap-3 p-3">
        <Toggle checked={!paused} onChange={(on) => onSetPaused(!on)} label="Mock 总开关" />
        <div className="min-w-0 flex-1">
          <div className="text-[12.5px] font-semibold text-[var(--ink)]">
            {paused ? 'Mock 已暂停' : 'Mock 已启用'}
          </div>
          <div className="text-[11.5px] text-[var(--ink-3)]">
            {paused ? '当前返回真实接口数据' : `当前站点 ${activeHere} 条规则生效`}
          </div>
        </div>
        {!draft && (
          <button type="button" className="btn btn-ink h-7 px-2.5" onClick={() => onOpenDraft(emptyDraft())}>
            <Plus />
            <span>新建</span>
          </button>
        )}
      </div>

      {draft && (
        <div className="motion-enter">
          <MockForm
            key={draft.editingRuleId ?? `new:${draft.urlPattern}:${draft.jsonPath}:${draft.mode}`}
            draft={draft}
            tabOrigin={tabOrigin}
            existing={rules}
            onCancel={() => onOpenDraft(null)}
            onSave={save}
          />
        </div>
      )}

      {savedNotice && !draft && !paused && (
        <div className="motion-banner flex items-center gap-2 rounded-lg border border-[var(--mock-border)] bg-[var(--mock-soft)] px-3 py-2 text-[12px] text-[var(--mock-ink)]">
          <span className="flex-1">规则已保存，刷新页面后生效。</span>
          <button
            type="button"
            className="btn h-7"
            onClick={() => {
              setSavedNotice(false);
              onReloadPage();
            }}
          >
            <RefreshCw />
            <span>刷新</span>
          </button>
        </div>
      )}

      {rules.length === 0 && !draft ? (
        <div className="card p-4 text-[12px] leading-relaxed text-[var(--ink-2)]">
          <p className="text-[13px] font-semibold text-[var(--ink)]">还没有 Mock 规则</p>
          <p className="mt-1.5">在不改后端的前提下模拟空列表、超长文本、错误状态码或慢网延迟。</p>
          <p className="mt-1.5 text-[var(--ink-3)]">
            在「查来源」点选元素后点击 Mock，或在「接口」详情里点击「改响应」即可快速创建。
          </p>
        </div>
      ) : (
        <>
          {forThisSite.length > 0 && (
            <section className="space-y-1.5">
              <h2 className="section-title px-0.5">本站可用 ({forThisSite.length})</h2>
              <ul className="card divide-y divide-[var(--line)] overflow-hidden">
                {forThisSite.map(renderRule)}
              </ul>
            </section>
          )}
          {forOtherSites.length > 0 && (
            <section className="space-y-1.5">
              <button
                type="button"
                className="flex w-full items-center gap-1 px-0.5 text-left"
                onClick={() => setOthersOpen((v) => !v)}
                aria-expanded={othersOpen}
              >
                <ChevronRight
                  className={`h-3.5 w-3.5 text-[var(--ink-3)] transition-transform duration-200 ease-[var(--ease-out)] ${
                    othersOpen ? 'rotate-90' : ''
                  }`}
                />
                <span className="section-title">其他网站的规则 ({forOtherSites.length})</span>
              </button>
              <div className="collapse-grid" data-open={othersOpen} inert={!othersOpen}>
                <div className="collapse-inner">
                  <ul className="card divide-y divide-[var(--line)] overflow-hidden">
                    {forOtherSites.map(renderRule)}
                  </ul>
                </div>
              </div>
            </section>
          )}
        </>
      )}

      <div className="flex flex-wrap items-center gap-1 pt-1">
        <button type="button" className="btn btn-ghost h-7 text-[11.5px]" onClick={() => fileRef.current?.click()}>
          <Upload />
          <span>导入规则</span>
        </button>
        <button
          type="button"
          className="btn btn-ghost h-7 text-[11.5px]"
          onClick={exportRules}
          disabled={rules.length === 0}
        >
          <Download />
          <span>导出全部</span>
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void importRules(f);
            e.target.value = '';
          }}
        />
        {ioMessage && <span className="ml-1 text-[11.5px] text-[var(--ink-2)]">{ioMessage}</span>}
      </div>
    </div>
  );
}

function RuleRow({
  rule,
  tabOrigin,
  hits,
  paused,
  onToggle,
  onEdit,
  onDelete,
}: {
  rule: MockRule;
  tabOrigin: string;
  hits: number;
  paused: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const whole = isWholeBodyRule(rule);
  const hasField = !whole && rule.jsonPath.trim() !== '';
  const here = !rule.scopeOrigin || rule.scopeOrigin === tabOrigin;
  const dim = !rule.enabled || paused;

  return (
    <li className="flex gap-2.5 p-3">
      <div className="pt-0.5">
        <Toggle checked={rule.enabled} onChange={onToggle} label={rule.enabled ? '停用这条规则' : '启用这条规则'} />
      </div>
      <div className={`min-w-0 flex-1 ${dim ? 'opacity-50' : ''}`}>
        <div className="flex items-center gap-1.5">
          <span className="font-mono text-[11px] font-semibold text-[var(--ink-2)]">
            {rule.method || 'ALL'}
          </span>
          <span className="truncate font-mono text-[12px] font-semibold text-[var(--ink)]" title={rule.urlPattern}>
            {rule.urlPattern}
          </span>
          {rule.operationName && (
            <span className="tag tag-trace shrink-0 font-mono" title="GraphQL 操作名">
              {rule.operationName}
            </span>
          )}
        </div>

        <div className="mt-1.5 space-y-1.5">
          {hasField && (
            <div className="flex min-w-0 items-baseline gap-1.5 rounded-md bg-[var(--raised)] px-2 py-1">
              <PathCrumbs path={rule.jsonPath} className="min-w-0 flex-1 truncate" />
              <span className="shrink-0 truncate font-mono text-[11.5px] font-medium text-[var(--mock-ink)]" style={{ maxWidth: '42%' }}>
                = {rule.valueJson}
              </span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-1">
            {whole && (
              <span className="tag tag-mock">
                {rule.bypassNetwork ? '本地直接返回' : '整包替换'}
              </span>
            )}
            {rule.delayMs ? <span className="tag tag-mock">+{formatMs(rule.delayMs)}</span> : null}
            {rule.statusOverride ? <span className="tag tag-mock">HTTP {rule.statusOverride}</span> : null}
            <span className="tag">{rule.scopeOrigin ? `限 ${hostOf(rule.scopeOrigin)}` : '全局'}</span>
            {here && rule.enabled && !paused && hits > 0 && (
              <span className="tag tag-ok">命中 {hits} 次</span>
            )}
          </div>
        </div>
      </div>

      <div className="flex shrink-0 flex-col gap-0.5">
        <button type="button" className="btn btn-ghost btn-icon h-7 w-7" onClick={onEdit} title="编辑" aria-label="编辑规则">
          <Pencil />
        </button>
        <button type="button" className="btn btn-ghost btn-icon h-7 w-7 hover:!text-[var(--bad)]" onClick={onDelete} title="删除" aria-label="删除规则">
          <Trash2 />
        </button>
      </div>
    </li>
  );
}
