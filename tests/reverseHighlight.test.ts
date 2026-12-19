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

  it('highlights matching elements inside open Shadow DOM while skipping overlay host', () => {
    const leaves = flattenJson('api-shadow', {
      targetRole: '全栈 / AI 应用开发',
      uid: 'u_2026_09',
    });

    const host = document.createElement('div');
    host.id = 'shadow-host';
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `<span id="inside-shadow">全栈 / AI 应用开发</span>`;
    document.body.appendChild(host);

    const overlayHost = document.createElement('div');
    overlayHost.id = 'dom2api-overlay-root';
    const overlayShadow = overlayHost.attachShadow({ mode: 'open' });
    overlayShadow.innerHTML = `<span>u_2026_09</span>`;
    document.body.appendChild(overlayHost);

    const matches = findMatchingDomNodes(document, leaves);
    expect(matches).toHaveLength(1);
    expect(matches[0]?.element.id).toBe('inside-shadow');
    expect(matches[0]?.jsonPath).toBe('$.targetRole');
  });

  it('highlights rounded shorthand numbers and <relative-time datetime="..."> elements', () => {
    const leaves = flattenJson('api-real', {
      viewCount: 338412,
      updatedAt: '2026-12-16T23:17:28.000Z',
    });

    document.body.innerHTML = `
      <div>
        <span id="views">33.8万</span>
        <relative-time id="rt" datetime="2026-12-16T23:17:28.000Z">Dec 16, 2026</relative-time>
      </div>
    `;

    const matches = findMatchingDomNodes(document, leaves);
    const ids = matches.map((m) => m.element.id);
    expect(ids).toContain('views');
    expect(ids).toContain('rt');
  });

  it('highlights matching elements inside reachable same-origin <iframe> documents', () => {
    const leaves = flattenJson('api-iframe', {
      kpi: '42.8%',
    });

    const iframe = document.createElement('iframe');
    document.body.appendChild(iframe);
    const childDoc = iframe.contentDocument!;
    childDoc.body.innerHTML = `<span id="child-kpi">42.8%</span>`;
    const childProto = childDoc.defaultView?.Element.prototype;
    if (childProto) {
      vi.spyOn(childProto, 'getBoundingClientRect').mockReturnValue({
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
    }

    const matches = findMatchingDomNodes(document, leaves);
    expect(matches.some((m) => m.element.id === 'child-kpi')).toBe(true);
  });

  it('highlights all repeated formatted leaf nodes consistently via fallback cache', () => {
    const leaves = flattenJson('api-dup', {
      balanceCents: 258000,
      matchRate: 0.946,
    });

    document.body.innerHTML = Array.from(
      { length: 20 },
      (_, i) =>
        `<div class="card"><span class="p" id="p-${i}">¥2,580.00</span><span class="r" id="r-${i}">94.6%</span></div>`,
    ).join('');

    const matches = findMatchingDomNodes(document, leaves);
    expect(matches).toHaveLength(40);
    expect(matches.filter((m) => m.jsonPath === '$.balanceCents')).toHaveLength(20);
    expect(matches.filter((m) => m.jsonPath === '$.matchRate')).toHaveLength(20);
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
