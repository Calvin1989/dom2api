import { describe, expect, it } from 'vitest';
import { formatBenchmarkReport, runMatchingBenchmark } from './evaluator';

describe('DOM2API matching accuracy benchmark', () => {
  it('meets Top-1 >= 90%, Top-3 >= 95%, and 0 negative false positives', () => {
    const result = runMatchingBenchmark();
    console.info(`\n${formatBenchmarkReport(result)}\n`);

    expect(result.top1Rate).toBeGreaterThanOrEqual(0.9);
    expect(result.top3Rate).toBeGreaterThanOrEqual(0.95);
    expect(result.negativeFalsePositives).toBe(0);
  });
});
