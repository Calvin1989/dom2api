import { describe, expect, it } from 'vitest';
import { formatBenchmarkReport, runMatchingBenchmark } from './evaluator';
import { HOLDOUT_NOW_MS, HOLDOUT_SCENARIOS } from './holdout';

describe('DOM2API frozen blind holdout benchmark (unseen real sites)', () => {
  it('measures honest out-of-sample generalization without tuning', () => {
    const result = runMatchingBenchmark(HOLDOUT_SCENARIOS, HOLDOUT_NOW_MS);
    console.info(
      `\n${formatBenchmarkReport(result, 'DOM2API Frozen Blind Holdout Report (Unseen Real Sites)')}\n`,
    );

    // Sanity guards only — we intentionally do NOT require 100% on an un-tuned blind set.
    expect(result.top1Rate).toBeGreaterThanOrEqual(0.5);
    expect(result.negativeFalsePositives).toBe(0);
  });
});
