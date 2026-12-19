import { ApiIndex } from '../src/core/indexer';
import type { ElementSnapshot, TraceMatch } from '../src/core/types';
import {
  BENCHMARK_NOW_MS,
  BENCHMARK_SCENARIOS,
  type BenchmarkCase,
  type BenchmarkScenario,
} from './dataset';

export interface MissedCase {
  id: string;
  category: string;
  description: string;
  expected: string;
  actualTop1: string;
}

export interface CategoryStats {
  total: number;
  top1: number;
  top3: number;
}

export interface BenchmarkSummary {
  totalCases: number;
  positiveCases: number;
  negativeCases: number;
  top1Hits: number;
  top3Hits: number;
  top1Rate: number;
  top3Rate: number;
  mrr: number;
  negativeFalsePositives: number;
  avgLatencyMs: number;
  p95LatencyMs: number;
  byCategory: Record<string, CategoryStats>;
  misses: MissedCase[];
}

function makeSnapshot(partial: Partial<ElementSnapshot> = {}): ElementSnapshot {
  return {
    tagName: 'SPAN',
    selector: 'span',
    ownText: '',
    textContent: '',
    imgSrc: '',
    href: '',
    inputValue: '',
    ariaLabel: '',
    ...partial,
  };
}

function matchesExpected(match: TraceMatch, c: BenchmarkCase): boolean {
  return match.apiId === c.expectedApiId && c.expectedPaths.includes(match.jsonPath);
}

export function runMatchingBenchmark(
  scenarios: BenchmarkScenario[] = BENCHMARK_SCENARIOS,
  nowMs = BENCHMARK_NOW_MS,
): BenchmarkSummary {
  let totalCases = 0;
  let positiveCases = 0;
  let negativeCases = 0;
  let top1Hits = 0;
  let top3Hits = 0;
  let rrSum = 0;
  let negativeFalsePositives = 0;
  const latencies: number[] = [];
  const byCategory: Record<string, CategoryStats> = {};
  const misses: MissedCase[] = [];

  for (const scenario of scenarios) {
    const index = new ApiIndex(150);
    for (const rec of scenario.records) {
      index.addRecord(rec);
    }

    for (const c of scenario.cases) {
      totalCases++;
      const cat = (byCategory[c.category] ??= { total: 0, top1: 0, top3: 0 });
      cat.total++;

      const t0 = performance.now();
      const matches =
        c.mode === 'value'
          ? index.traceValue(c.query ?? '', nowMs).matches
          : index.traceElement(makeSnapshot(c.snapshot), nowMs);
      latencies.push(performance.now() - t0);

      if (c.expectedApiId === null) {
        negativeCases++;
        if (matches.length === 0) {
          cat.top1++;
          cat.top3++;
        } else {
          negativeFalsePositives++;
          const first = matches[0]!;
          misses.push({
            id: c.id,
            category: c.category,
            description: c.description,
            expected: 'NO_MATCH',
            actualTop1: `${first.apiId} :: ${first.jsonPath} (score=${first.score})`,
          });
        }
        continue;
      }

      positiveCases++;
      const hitIdx = matches.findIndex((m) => matchesExpected(m, c));
      if (hitIdx === 0) {
        top1Hits++;
        top3Hits++;
        cat.top1++;
        cat.top3++;
        rrSum += 1;
      } else if (hitIdx > 0 && hitIdx < 3) {
        top3Hits++;
        cat.top3++;
        rrSum += 1 / (hitIdx + 1);
        const first = matches[0]!;
        misses.push({
          id: c.id,
          category: c.category,
          description: c.description,
          expected: `${c.expectedApiId} :: ${c.expectedPaths.join(' | ')}`,
          actualTop1: `${first.apiId} :: ${first.jsonPath} (rank=${hitIdx + 1})`,
        });
      } else {
        if (hitIdx >= 3) rrSum += 1 / (hitIdx + 1);
        const first = matches[0];
        misses.push({
          id: c.id,
          category: c.category,
          description: c.description,
          expected: `${c.expectedApiId} :: ${c.expectedPaths.join(' | ')}`,
          actualTop1: first
            ? `${first.apiId} :: ${first.jsonPath} (score=${first.score})`
            : 'NO_MATCH',
        });
      }
    }
  }

  const sortedLat = [...latencies].sort((a, b) => a - b);
  const avgLatencyMs =
    latencies.length > 0 ? latencies.reduce((sum, x) => sum + x, 0) / latencies.length : 0;
  const p95Idx = Math.min(sortedLat.length - 1, Math.floor(sortedLat.length * 0.95));
  const p95LatencyMs = sortedLat[p95Idx] ?? 0;

  return {
    totalCases,
    positiveCases,
    negativeCases,
    top1Hits,
    top3Hits,
    top1Rate: positiveCases > 0 ? top1Hits / positiveCases : 0,
    top3Rate: positiveCases > 0 ? top3Hits / positiveCases : 0,
    mrr: positiveCases > 0 ? rrSum / positiveCases : 0,
    negativeFalsePositives,
    avgLatencyMs: Math.round(avgLatencyMs * 100) / 100,
    p95LatencyMs: Math.round(p95LatencyMs * 100) / 100,
    byCategory,
    misses,
  };
}

export function formatBenchmarkReport(
  summary: BenchmarkSummary,
  title = 'DOM2API Matching Benchmark Report',
): string {
  const pct = (n: number) => `${(n * 100).toFixed(1)}%`;
  const lines: string[] = [
    `=== ${title} ===`,
    `Total cases: ${summary.totalCases} (Positive: ${summary.positiveCases}, Negative controls: ${summary.negativeCases})`,
    `Top-1 Accuracy: ${summary.top1Hits}/${summary.positiveCases} (${pct(summary.top1Rate)})`,
    `Top-3 Accuracy: ${summary.top3Hits}/${summary.positiveCases} (${pct(summary.top3Rate)})`,
    `MRR: ${summary.mrr.toFixed(4)}`,
    `Negative False Positives: ${summary.negativeFalsePositives}/${summary.negativeCases}`,
    `Latency: avg ${summary.avgLatencyMs}ms, p95 ${summary.p95LatencyMs}ms`,
    '',
    'By Category:',
  ];

  for (const [cat, stats] of Object.entries(summary.byCategory)) {
    lines.push(
      `  - ${cat.padEnd(18)} Top-1: ${stats.top1}/${stats.total} (${pct(stats.top1 / stats.total)}) | Top-3: ${stats.top3}/${stats.total}`,
    );
  }

  if (summary.misses.length > 0) {
    lines.push('', 'Misses / Non-Top1:');
    for (const m of summary.misses) {
      lines.push(`  * [${m.id}] ${m.description}`);
      lines.push(`      expected: ${m.expected}`);
      lines.push(`      actual  : ${m.actualTop1}`);
    }
  }

  return lines.join('\n');
}
