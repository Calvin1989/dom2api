import { useMemo, useRef, useState } from 'react';
import { ChevronRight, Code2, Download, Pencil, Plus, RefreshCw, Trash2, Upload } from 'lucide-react';
import { sanitizeMockRules } from '../../../src/core/bridgeValidation';
import { isWholeBodyRule } from '../../../src/core/mockEngine';
import type { CapturedApiRecord, MockRule } from '../../../src/core/types';
import { MockExportModal, type MockExportTarget } from './MockExportModal';
import { MockForm, emptyDraft, newRuleId, type MockDraft } from './MockForm';
import { PathCrumbs, Toggle, hostOf, formatMs } from './ui';
import { useI18n } from '../i18nContext';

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
  const { t } = useI18n();
  const [savedNotice, setSavedNotice] = useState(false);
  const [othersOpen, setOthersOpen] = useState(false);
  const [ioMessage, setIoMessage] = useState<string | null>(null);
  const [exportTarget, setExportTarget] = useState<MockExportTarget | null>(null);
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
      if (!Array.isArray(parsed)) throw new Error(t('mock.importInvalidArray'));
      const taken = new Set(rules.map((r) => r.id));
      const preNormalized = parsed.map((item) => {
        if (!item || typeof item !== 'object' || Array.isArray(item)) return item;
        const r = item as Record<string, unknown>;
        const rawId = typeof r.id === 'string' && r.id.trim() && !taken.has(r.id) ? r.id.trim() : newRuleId();
        taken.add(rawId);
        return {
          ...r,
          id: rawId,
          enabled: r.enabled !== false,
        };
      });
      const incoming = sanitizeMockRules(preNormalized);
      if (incoming.length === 0) throw new Error(t('mock.importEmpty'));
      onSaveRules([...incoming, ...rules]);
      setIoMessage(t('mock.importSuccess', { count: incoming.length }));
    } catch (err) {
      setIoMessage(
        t('mock.importFail', {
          reason: err instanceof Error ? err.message : t('mock.importInvalidJson'),
        }),
      );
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
      onExportCode={() => setExportTarget({ rules: [rule], single: true })}
      onDelete={() => onSaveRules(rules.filter((r) => r.id !== rule.id))}
    />
  );

  return (
    <div className="space-y-2.5 p-3 pb-6">
      {/* Status Header Card */}
      <div className="card flex items-center gap-3 p-3">
        <Toggle checked={!paused} onChange={(on) => onSetPaused(!on)} label={t('mock.toggleGlobal')} />
        <div className="min-w-0 flex-1">
          <div className="text-[12.5px] font-semibold text-[var(--ink)]">
            {paused ? t('mock.status.paused') : t('mock.status.enabled')}
          </div>
          <div className="text-[11.5px] text-[var(--ink-3)]">
            {paused ? t('mock.status.pausedDesc') : t('mock.status.activeDesc', { count: activeHere })}
          </div>
        </div>
        {!draft && (
          <button type="button" className="btn btn-ink h-7 px-2.5" onClick={() => onOpenDraft(emptyDraft())}>
            <Plus />
            <span>{t('mock.newBtn')}</span>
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
          <span className="flex-1">{t('mock.savedReload')}</span>
          <button
            type="button"
            className="btn h-7"
            onClick={() => {
              setSavedNotice(false);
              onReloadPage();
            }}
          >
            <RefreshCw />
            <span>{t('mock.refreshBtn')}</span>
          </button>
        </div>
      )}

      {rules.length === 0 && !draft ? (
        <div className="card p-4 text-[12px] leading-relaxed text-[var(--ink-2)]">
          <p className="text-[13px] font-semibold text-[var(--ink)]">{t('mock.empty.title')}</p>
          <p className="mt-1.5">{t('mock.empty.desc')}</p>
          <p className="mt-1.5 text-[var(--ink-3)]">
            {t('mock.empty.hint')}
          </p>
        </div>
      ) : (
        <>
          {forThisSite.length > 0 && (
            <section className="space-y-1.5">
              <h2 className="section-title px-0.5">{t('mock.section.thisSite', { count: forThisSite.length })}</h2>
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
                <span className="section-title">{t('mock.section.otherSites', { count: forOtherSites.length })}</span>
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
          <span>{t('mock.importBtn')}</span>
        </button>
        <button
          type="button"
          className="btn btn-ghost h-7 text-[11.5px]"
          onClick={exportRules}
          disabled={rules.length === 0}
        >
          <Download />
          <span>{t('mock.exportBtn')}</span>
        </button>
        <button
          type="button"
          className="btn btn-ghost h-7 text-[11.5px]"
          onClick={() => setExportTarget({ rules: forThisSite.length > 0 ? forThisSite : rules, single: false })}
          disabled={rules.length === 0}
        >
          <Code2 />
          <span>{t('mock.exportCodeBtn')}</span>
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

      <MockExportModal target={exportTarget} onClose={() => setExportTarget(null)} />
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
  onExportCode,
  onDelete,
}: {
  rule: MockRule;
  tabOrigin: string;
  hits: number;
  paused: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onExportCode: () => void;
  onDelete: () => void;
}) {
  const { t } = useI18n();
  const whole = isWholeBodyRule(rule);
  const hasField = !whole && rule.jsonPath.trim() !== '';
  const here = !rule.scopeOrigin || rule.scopeOrigin === tabOrigin;
  const dim = !rule.enabled || paused;

  return (
    <li className="flex gap-2.5 p-3">
      <div className="pt-0.5">
        <Toggle
          checked={rule.enabled}
          onChange={onToggle}
          label={rule.enabled ? t('mock.row.disable') : t('mock.row.enable')}
        />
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
            <span className="tag tag-trace shrink-0 font-mono" title={t('mock.row.gqlTitle')}>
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
                {rule.bypassNetwork ? t('mock.row.bypass') : t('mock.row.whole')}
              </span>
            )}
            {rule.delayMs ? <span className="tag tag-mock">+{formatMs(rule.delayMs)}</span> : null}
            {rule.statusOverride ? <span className="tag tag-mock">HTTP {rule.statusOverride}</span> : null}
            <span className="tag">
              {rule.scopeOrigin ? t('mock.row.siteScope', { host: hostOf(rule.scopeOrigin) }) : t('mock.row.globalScope')}
            </span>
            {here && rule.enabled && !paused && hits > 0 && (
              <span className="tag tag-ok">{t('mock.row.hits', { count: hits })}</span>
            )}
          </div>
        </div>
      </div>

      <div className="flex shrink-0 flex-col gap-0.5">
        <button type="button" className="btn btn-ghost btn-icon h-7 w-7" onClick={onEdit} title={t('mock.row.edit')} aria-label={t('mock.row.editAria')}>
          <Pencil />
        </button>
        <button type="button" className="btn btn-ghost btn-icon h-7 w-7" onClick={onExportCode} title={t('mock.row.exportCode')} aria-label={t('mock.row.exportCodeAria')}>
          <Code2 />
        </button>
        <button type="button" className="btn btn-ghost btn-icon h-7 w-7 hover:!text-[var(--bad)]" onClick={onDelete} title={t('mock.row.delete')} aria-label={t('mock.row.deleteAria')}>
          <Trash2 />
        </button>
      </div>
    </li>
  );
}
