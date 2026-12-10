import { describe, expect, it } from 'vitest';
import { extractGraphqlOperation } from '../src/core/graphql';

describe('graphql', () => {
  it('extracts explicit operationName from POST JSON body', () => {
    const op = extractGraphqlOperation(
      'https://api.example.com/graphql',
      'POST',
      JSON.stringify({
        operationName: 'GetFeaturedTags',
        variables: { limit: 5 },
        query: 'query GetFeaturedTags { featuredTags { name } }',
      }),
    );
    expect(op).toBe('GetFeaturedTags');
  });

  it('extracts named query or mutation when operationName field is omitted', () => {
    expect(
      extractGraphqlOperation(
        'https://api.example.com/graphql',
        'POST',
        JSON.stringify({ query: 'mutation UpdateUserProfile($id: ID!) { updateUser(id: $id) { id } }' }),
      ),
    ).toBe('UpdateUserProfile');

    expect(
      extractGraphqlOperation(
        'https://api.example.com/graphql',
        'POST',
        JSON.stringify({ query: '{ viewer { login name } }' }),
      ),
    ).toBe('viewer');
  });

  it('extracts batched GraphQL operations and GET query params', () => {
    expect(
      extractGraphqlOperation(
        'https://api.example.com/graphql',
        'POST',
        JSON.stringify([
          { operationName: 'GetUser', query: 'query GetUser { user { id } }' },
          { operationName: 'GetFeed', query: 'query GetFeed { feed { id } }' },
          { operationName: 'GetAlerts', query: 'query GetAlerts { alerts { id } }' },
        ]),
      ),
    ).toBe('GetUser, GetFeed (+1)');

    expect(
      extractGraphqlOperation(
        'https://api.example.com/graphql?operationName=RepoTree&query=query%20RepoTree%20%7B%20repo%20%7D',
        'GET',
      ),
    ).toBe('RepoTree');
  });

  it('returns null for normal REST JSON requests', () => {
    expect(
      extractGraphqlOperation(
        'https://api.example.com/api/jobs',
        'POST',
        JSON.stringify({ title: 'Frontend Engineer', city: 'Hangzhou' }),
      ),
    ).toBeNull();
  });
});
