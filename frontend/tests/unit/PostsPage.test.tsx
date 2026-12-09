import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RequireAuth } from '@/modules/auth';
import { OrganizationLayout } from '@/modules/organizations';
import { PostsPage } from '@/modules/posts';
import { errorBody, jsonResponse, renderRoutes, stubApi } from '../helpers/render';

afterEach(() => vi.unstubAllGlobals());

const account = {
  id: 'owner-1',
  email: 'o@example.test',
  verified: true,
  mfa_enabled: false,
  has_password: true,
};
const organization = { id: 'org-1', name: 'Acme', owner_id: 'owner-1', version: 1 };
const post = (id: string, title: string) => ({
  id,
  organization_id: 'org-1',
  author_id: 'owner-1',
  title,
  body: 'Body',
  state: 'published',
  version: 1,
  created_at: '2026-12-01T10:00:00Z',
  updated_at: '2026-12-01T10:00:00Z',
  attachment_ids: [],
});

const renderPosts = () =>
  renderRoutes(
    [
      {
        element: <RequireAuth />,
        children: [
          {
            path: '/organizations/:organizationId',
            element: <OrganizationLayout />,
            children: [{ path: 'posts', element: <PostsPage /> }],
          },
        ],
      },
    ],
    '/organizations/org-1/posts',
  );

describe('PostsPage', () => {
  it('lists posts, loads the next cursor page, and filters drafts', async () => {
    const requests: string[] = [];
    stubApi({
      'GET /api/v1/account': jsonResponse(200, account),
      'GET /api/v1/organizations/org-1': jsonResponse(200, organization),
      'GET /api/v1/organizations/org-1/users/owner-1': jsonResponse(
        404,
        errorBody('not_found', 'Not found.'),
      ),
      'GET /api/v1/organizations/org-1/posts': (_init, url) => {
        requests.push(url.search);
        if (url.searchParams.get('state') === 'draft')
          return jsonResponse(200, { items: [], next_cursor: null });
        if (url.searchParams.get('cursor') === 'c2')
          return jsonResponse(200, { items: [post('p2', 'Second post')], next_cursor: null });
        return jsonResponse(200, { items: [post('p1', 'First post')], next_cursor: 'c2' });
      },
    });
    renderPosts();

    expect(await screen.findByText('First post')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Load more' }));
    expect(await screen.findByText('Second post')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('radio', { name: 'Drafts' }));
    expect(await screen.findByText('No drafts')).toBeInTheDocument();
    expect(requests).toEqual([
      '?limit=25&state=published',
      '?limit=25&cursor=c2&state=published',
      '?limit=25&state=draft',
    ]);
  });

  it('shows an error state when the API fails', async () => {
    stubApi({
      'GET /api/v1/account': jsonResponse(200, account),
      'GET /api/v1/organizations/org-1': jsonResponse(200, organization),
      'GET /api/v1/organizations/org-1/posts': jsonResponse(
        400,
        errorBody('invalid_input', 'The request is invalid.'),
      ),
    });
    renderPosts();
    expect(await screen.findByText('The request is invalid.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });
});
