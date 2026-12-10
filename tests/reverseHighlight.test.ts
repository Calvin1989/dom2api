import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flattenJson } from '../src/core/indexer';
import { filterLeavesByField, findMatchingDomNodes, toFieldPattern } from '../src/core/reverseHighlight';

describe('reverseHighlight', () => {
  let rectSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    rectSpy = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
      x: 10,
      y: 10,
      width: 120,
      height: 24,
      top: 10,
      left: 10,
      right: 130,
      bottom: 34,
      toJSON: () => ({}),
    });
  });

  afterEach(() => {
    rectSpy.mockRestore();
    document.body.innerHTML = '';
  });

  it('highlights exact text as well as formatted numbers, percentages, currency, and relative dates', () => {
    const now = Date.UTC(2026, 11, 10, 8, 0, 0);
    const twoHoursAgoSec = Math.floor((now - 2 * 3_600_000) / 1000);

    const leaves = flattenJson('api-1', {
      company: '星云智联',
      activeStudents: 12840,
      matchRate: 0.946,
      salaryMin: 15000,
      balanceCents: 258000,
      publishedAt: twoHoursAgoSec,
    });

    document.body.innerHTML = `
      <div>
        <span id="c">星云智联</span>
        <span id="s">12,840</span>
        <span id="r">94.6%</span>
        <span id="sal">15k</span>
        <span id="bal">¥2,580.00</span>
        <span id="t">2小时前</span>
        <span id="tiny">2</span>
      </div>
    `;

    const matches = findMatchingDomNodes(document, leaves, 120, now);
    const matchedIds = matches.map((m) => m.element.id);
    expect(matchedIds).toContain('c');
    expect(matchedIds).toContain('s');
    expect(matchedIds).toContain('r');
    expect(matchedIds).toContain('sal');
    expect(matchedIds).toContain('bal');
    expect(matchedIds).toContain('t');
    expect(matchedIds).not.toContain('tiny');
  });
});

describe('filterLeavesByField', () => {
  it('keeps the same field across array items and nothing else', () => {
    const leaves = flattenJson('api', {
      list: [
        { title: 'A', salary: 1 },
        { title: 'B', salary: 2 },
      ],
      title: 'top',
    });
    const picked = filterLeavesByField(leaves, '$.list[1].title').map((l) => l.path);
    expect(picked).toEqual(['$.list[0].title', '$.list[1].title']);
    expect(toFieldPattern('$.a[3].b[10]')).toBe('$.a[*].b[*]');
  });
});
