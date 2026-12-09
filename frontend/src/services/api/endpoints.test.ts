import { describe, expect, it } from 'vitest';
import { endpoints } from './endpoints';

describe('endpoints', () => {
  it('builds nested organization paths', () => {
    expect(endpoints.posts.comment('o1', 'p1', 'c1')).toBe(
      '/api/v1/organizations/o1/posts/p1/comments/c1',
    );
    expect(endpoints.apiClients.key('o1', 'k1', 'x1')).toBe(
      '/api/v1/organizations/o1/api-clients/k1/keys/x1',
    );
  });

  it('encodes IDs so they cannot change the route', () => {
    expect(endpoints.organizations.one('../account')).toBe('/api/v1/organizations/..%2Faccount');
  });
});
