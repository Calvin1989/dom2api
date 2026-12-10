import { describe, expect, it } from 'vitest';
import { generateTsInterface, inferRootTypeName } from '../src/core/tsTypeGen';

describe('tsTypeGen', () => {
  it('infers clean root type names from pathnames, GraphQL operations, and SSR sources', () => {
    expect(inferRootTypeName('/api/v1/jobs')).toBe('JobsResponse');
    expect(inferRootTypeName('/graphql', 'GetFeaturedTags')).toBe('GetFeaturedTagsResponse');
    expect(inferRootTypeName('script#__NEXT_DATA__')).toBe('NEXTDATAPayload');
  });

  it('generates TypeScript interface merging array object optional keys and unions', () => {
    const sample = {
      code: 0,
      'x-trace-id': 'abc',
      emptyArr: [],
      list: [
        { id: 1, title: 'Frontend', salary: 15000, hot: true },
        { id: '2', title: 'Backend', bonus: 5000, hot: false },
      ],
    };

    const output = generateTsInterface(sample, 'JobsResponse');
    expect(output).toContain('export interface JobsResponse {');
    expect(output).toContain('code: number;');
    expect(output).toContain('"x-trace-id": string;');
    expect(output).toContain('emptyArr: unknown[];');
    expect(output).toContain('id: number | string;');
    expect(output).toContain('salary?: number;');
    expect(output).toContain('bonus?: number;');
  });

  it('outputs export type when root is an array', () => {
    const out = generateTsInterface([{ name: 'a' }, { name: 'b' }], 'TagListResponse');
    expect(out).toContain('export type TagListResponse = {');
    expect(out).toContain('name: string;');
    expect(out).toContain('}[];');
  });
});
