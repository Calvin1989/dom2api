import { useEffect, useRef, useState } from 'react';
import { Code2, Download, X } from 'lucide-react';
import {
  generateMswHandlers,
  generatePlaywrightRoutes,
  type MockExportFormat,
} from '../../../src/core/mockExport';
import type { MockRule } from '../../../src/core/types';
import { CopyButton } from './ui';
import { useI18n } from '../i18nContext';

export interface MockExportTarget {
  rules: MockRule[];
  single: boolean;
}

interface MockExportModalProps {
  target: MockExportTarget | null;
  onClose: () => void;
}

export function MockExportModal({ target, onClose }: MockExportModalProps) {
  const { t } = useI18n();
  const [cachedTarget, setCachedTarget] = useState<MockExportTarget | null>(target);
  const shown = target ?? cachedTarget;
  const [format, setFormat] = useState<MockExportFormat>('msw');
  const [onlyEnabled, setOnlyEnabled] = useState(true);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!target) return;
    setCachedTarget(target);
    setOnlyEnabled(!target.single && target.rules.some((r) => r.enabled));
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [target, onClose]);

  if (!shown) return null;

  const totalCount = shown.rules.length;
  const enabledRules = shown.rules.filter((r) => r.enabled);
  const showEnabledToggle = !shown.single && totalCount > 1;
  const selectedRules =
    showEnabledToggle && onlyEnabled ? enabledRules : shown.rules;

  const code =
    format === 'msw'
      ? generateMswHandlers(selectedRules)
      : generatePlaywrightRoutes(selectedRules);

  const downloadTs = () => {
    const filename = format === 'msw' ? 'handlers.ts' : 'dom2api-mocks.ts';
    const blob = new Blob([code], { type: 'text/typescript;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  return (
    <div
      hidden={!target}
      inert={!target}
      className="modal-backdrop fixed inset-0 z-50 flex-col justify-center p-3"
      style={{ background: 'var(--overlay)' }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('mock.exportModal.dialogAria')}
        className="modal-sheet flex max-h-[82vh] w-full flex-col overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--surface)]"
        style={{ boxShadow: 'var(--shadow-pop)' }}
      >
        <div className="flex items-center gap-2 px-3.5 pt-3 pb-2">
          <Code2 className="h-4 w-4 text-[var(--mock)]" />
          <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-[var(--ink)]">
            {shown.single
              ? t('mock.exportModal.titleSingle')
              : t('mock.exportModal.title', { count: selectedRules.length })}
          </span>
          <button
            ref={closeRef}
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={onClose}
            aria-label={t('code.close')}
          >
            <X />
          </button>
        </div>

        <div className="flex items-end gap-5 border-b border-[var(--line)] px-3.5" role="tablist">
          {(
            [
              ['msw', 'MSW v2'],
              ['playwright', 'Playwright'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={format === key}
              onClick={() => setFormat(key)}
              className={`-mb-px border-b-2 pb-2 text-[12px] transition-colors ${
                format === key
                  ? 'border-[var(--mock)] font-semibold text-[var(--ink)]'
                  : 'border-transparent text-[var(--ink-2)] hover:text-[var(--ink)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <pre className="min-h-0 flex-1 overflow-auto bg-[var(--paper)] px-3.5 py-3 text-[11.5px] leading-[1.6] whitespace-pre">
          {code}
        </pre>

        <div className="space-y-2 border-t border-[var(--line)] bg-[var(--surface)] px-3.5 py-2.5">
          {showEnabledToggle && (
            <label className="flex cursor-pointer items-center gap-2 text-[11.5px] text-[var(--ink-2)]">
              <input
                type="checkbox"
                className="accent-[var(--mock)]"
                checked={onlyEnabled}
                onChange={(e) => setOnlyEnabled(e.target.checked)}
              />
              <span>
                {t('mock.exportModal.onlyEnabled', {
                  enabled: enabledRules.length,
                  total: totalCount,
                })}
              </span>
            </label>
          )}
          <div className="flex items-center gap-2">
            <p className="min-w-0 flex-1 text-[11px] leading-snug text-[var(--ink-3)]">
              {format === 'msw'
                ? t('mock.exportModal.noteMsw')
                : t('mock.exportModal.notePlaywright')}
            </p>
            <button
              type="button"
              className="btn shrink-0"
              onClick={downloadTs}
              disabled={selectedRules.length === 0}
            >
              <Download />
              <span>{t('mock.exportModal.download')}</span>
            </button>
            <CopyButton text={code} className="btn btn-ink shrink-0" />
          </div>
        </div>
      </div>
    </div>
  );
}
