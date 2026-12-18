import { memo, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { formatJsonPath } from '../../../src/core/indexer';
import { useI18n } from '../i18nContext';

type Seg = string | number;

interface JsonTreeProps {
  data: unknown;
  selectedPath: string | null;
  onSelect: (path: string, value: unknown) => void;
}

const PAGE = 40;

function valueClass(v: unknown): string {
  if (typeof v === 'string') return 'text-[var(--code-str)]';
  if (typeof v === 'number') return 'text-[var(--code-num)]';
  return 'text-[var(--code-lit)]';
}

function preview(v: unknown): string {
  if (typeof v === 'string') return JSON.stringify(v.length > 80 ? `${v.slice(0, 80)}…` : v);
  return String(v);
}

export function JsonTree({ data, selectedPath, onSelect }: JsonTreeProps) {
  return (
    <div className="font-mono text-[11.5px] leading-[22px]" role="tree">
      <JsonNode
        label={null}
        value={data}
        segments={[]}
        depth={0}
        autoOpen
        selectedPath={selectedPath}
        onSelect={onSelect}
      />
    </div>
  );
}

const JsonNode = memo(function JsonNode({
  label,
  value,
  segments,
  depth,
  autoOpen,
  selectedPath,
  onSelect,
}: {
  label: Seg | null;
  value: unknown;
  segments: Seg[];
  depth: number;
  /** On the "first item of every list" chain: opened by default so one full row is visible. */
  autoOpen: boolean;
  selectedPath: string | null;
  onSelect: (path: string, value: unknown) => void;
}) {
  const { t } = useI18n();
  const isContainer = value !== null && typeof value === 'object';
  const [open, setOpen] = useState(autoOpen && depth < 10);
  const [limit, setLimit] = useState(PAGE);
  const path = formatJsonPath(segments);
  const indent = { paddingLeft: depth * 12 + 6 };
  const keyEl =
    label === null ? null : (
      <span className={typeof label === 'number' ? 'text-[var(--ink-3)]' : 'text-[var(--code-key)]'}>
        {typeof label === 'number' ? `[${label}]` : label}
        <span className="text-[var(--ink-3)]">: </span>
      </span>
    );

  if (!isContainer) {
    const selected = selectedPath === path;
    return (
      <button
        type="button"
        role="treeitem"
        aria-selected={selected}
        onClick={() => onSelect(path, value)}
        className={`flex w-full min-w-0 rounded-[4px] pr-2 text-left transition-colors hover:bg-[var(--raised)] ${
          selected ? 'bg-[var(--trace-soft)] ring-1 ring-inset ring-[var(--trace-border)]' : ''
        }`}
        style={indent}
        title={t('tree.leafTitle', { path })}
      >
        <span className="w-4 shrink-0" />
        <span className="truncate">
          {keyEl}
          <span className={valueClass(value)}>{value === null ? 'null' : preview(value)}</span>
        </span>
      </button>
    );
  }

  const isArray = Array.isArray(value);
  const entries: Array<[Seg, unknown]> = isArray
    ? (value as unknown[]).map((v, i) => [i, v])
    : Object.entries(value as Record<string, unknown>);
  const summary = isArray
    ? t('tree.arraySummary', { count: entries.length })
    : t('tree.objectSummary', { count: entries.length });

  return (
    <div role="group">
      {label !== null && (
        <button
          type="button"
          role="treeitem"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className="flex w-full min-w-0 items-center rounded-[4px] pr-2 text-left transition-colors hover:bg-[var(--raised)]"
          style={indent}
        >
          <ChevronRight
            className={`mr-0.5 h-3.5 w-3.5 shrink-0 text-[var(--ink-3)] transition-transform duration-150 ease-[var(--ease-out)] ${
              open ? 'rotate-90' : ''
            }`}
          />
          <span className="truncate">
            {keyEl}
            <span className="text-[var(--ink-3)]">{summary}</span>
          </span>
        </button>
      )}
      {(open || label === null) && (
        <>
          {entries.slice(0, limit).map(([k, v]) => (
            <JsonNode
              key={String(k)}
              label={k}
              value={v}
              segments={[...segments, k]}
              depth={label === null ? depth : depth + 1}
              autoOpen={autoOpen && (!isArray || k === 0)}
              selectedPath={selectedPath}
              onSelect={onSelect}
            />
          ))}
          {entries.length > limit && (
            <button
              type="button"
              className="w-full text-left text-[var(--trace-ink)] hover:underline"
              style={{ paddingLeft: (depth + 1) * 12 + 22 }}
              onClick={() => setLimit((n) => n + PAGE * 3)}
            >
              {t('tree.loadMore', { count: entries.length - limit })}
            </button>
          )}
          {entries.length === 0 && (
            <div className="text-[var(--ink-3)]" style={{ paddingLeft: (depth + 1) * 12 + 22 }}>
              {t('tree.empty')}
            </div>
          )}
        </>
      )}
    </div>
  );
});
