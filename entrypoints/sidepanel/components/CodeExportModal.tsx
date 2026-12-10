import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { generateCurl, generateFetchTs, generatePythonRequests } from '../../../src/core/codegen';
import { generateTsInterface, inferRootTypeName } from '../../../src/core/tsTypeGen';
import type { CapturedApiRecord } from '../../../src/core/types';
import { CopyButton, MethodLabel, shortPath } from './ui';

interface CodeExportModalProps {
  record: CapturedApiRecord | null;
  onClose: () => void;
}

type CodeLang = 'curl' | 'fetch' | 'python' | 'ts-type';

const NOTES: Record<CodeLang, string> = {
  curl: '已去掉 Cookie、User-Agent 等浏览器自带请求头，需要登录态请自行补上。',
  fetch: '已去掉 Cookie 等浏览器自带请求头。',
  python: '已去掉 Cookie 等浏览器自带请求头，需要登录态请自行补上。',
  'ts-type': '根据本次返回推导；列表里部分项缺字段时会自动标成可选（?）。',
};

export function CodeExportModal({ record, onClose }: CodeExportModalProps) {
  const [cachedRecord, setCachedRecord] = useState<CapturedApiRecord | null>(record);
  const shown = record ?? cachedRecord;
  const isSsr = shown?.source === 'ssr';
  const [lang, setLang] = useState<CodeLang>(isSsr ? 'ts-type' : 'curl');
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!record) return;
    setCachedRecord(record);
    setLang(record.source === 'ssr' ? 'ts-type' : 'curl');
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [record, onClose]);

  if (!shown) return null;

  const code =
    lang === 'ts-type'
      ? generateTsInterface(shown.responseData, inferRootTypeName(shown.pathname, shown.operationName))
      : lang === 'curl'
        ? generateCurl(shown)
        : lang === 'fetch'
          ? generateFetchTs(shown)
          : generatePythonRequests(shown);

  const tabs: Array<[CodeLang, string]> = isSsr
    ? [['ts-type', 'TS 类型']]
    : [
        ['curl', 'cURL'],
        ['fetch', 'fetch'],
        ['python', 'Python'],
        ['ts-type', 'TS 类型'],
      ];

  return (
    <div
      hidden={!record}
      inert={!record}
      className="modal-backdrop fixed inset-0 z-50 flex-col justify-center p-3"
      style={{ background: 'var(--overlay)' }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="请求代码与类型"
        className="modal-sheet flex max-h-[80vh] w-full flex-col overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--surface)]"
        style={{ boxShadow: 'var(--shadow-pop)' }}
      >
        <div className="flex items-center gap-2 px-3.5 pt-3 pb-2">
          <MethodLabel method={shown.method} />
          <span className="min-w-0 flex-1 truncate font-mono text-[12px] font-medium" title={shown.url}>
            {shortPath(shown.pathname, 38)}
          </span>
          <button ref={closeRef} type="button" className="btn btn-ghost btn-icon" onClick={onClose} aria-label="关闭">
            <X />
          </button>
        </div>

        <div className="flex items-end gap-5 border-b border-[var(--line)] px-3.5" role="tablist">
          {tabs.map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={lang === key}
              onClick={() => setLang(key)}
              className={`-mb-px border-b-2 pb-2 text-[12px] transition-colors ${
                lang === key
                  ? 'border-[var(--trace)] font-semibold text-[var(--ink)]'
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

        <div className="flex items-center gap-3 border-t border-[var(--line)] bg-[var(--surface)] px-3.5 py-2.5">
          <p className="min-w-0 flex-1 text-[11px] leading-snug text-[var(--ink-3)]">{NOTES[lang]}</p>
          <CopyButton text={code} label="复制" className="btn btn-ink shrink-0" />
        </div>
      </div>
    </div>
  );
}
