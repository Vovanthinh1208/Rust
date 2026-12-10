import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RequireAuth } from '@/modules/auth';
import { OrganizationLayout, RequireOrganizationOwner } from '@/modules/organizations';
import { errorBody, jsonResponse, renderRoutes, stubApi } from '../helpers/render';

afterEach(() => vi.unstubAllGlobals());

const member = {
  id: 'member-1',
  email: 'm@example.test',
  verified: true,
  mfa_enabled: false,
  has_password: true,
};
const organization = { id: 'org-1', name: 'Acme', owner_id: 'owner-1', version: 1 };

describe('RequireAuth', () => {
  it('redirects to sign-in with the original path when the API returns 401', async () => {
    stubApi({
      'GET /api/v1/account': jsonResponse(
        401,
        errorBody('unauthenticated', 'Authentication is required.'),
      ),
    });
    const { router } = renderRoutes(
      [
        {
          element: <RequireAuth />,
          children: [{ path: '/organizations', element: <p>Secret</p> }],
        },
        { path: '/login', element: <p>Sign-in page</p> },
      ],
      '/organizations',
    );
    expect(await screen.findByText('Sign-in page')).toBeInTheDocument();
    expect(router.state.location.search).toBe('?returnTo=%2Forganizations');
    expect(screen.queryByText('Secret')).not.toBeInTheDocument();
  });
});

describe('organization role guards', () => {
  const renderAsMember = (path: string) => {
    stubApi({
      'GET /api/v1/account': jsonResponse(200, member),
      'GET /api/v1/organizations/org-1': jsonResponse(200, organization),
    });
    return renderRoutes(
      [
        {
          element: <RequireAuth />,
          children: [
            {
              path: '/organizations/:organizationId',
              element: <OrganizationLayout />,
              children: [
                { index: true, element: <p>Overview content</p> },
                {
                  element: <RequireOrganizationOwner />,
                  children: [{ path: 'api-clients', element: <p>Clients</p> }],
                },
              ],
            },
          ],
        },
      ],
      path,
    );
  };

  it('hides owner-only navigation from members', async () => {
    renderAsMember('/organizations/org-1');
    expect(await screen.findByText('Overview content')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Posts' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'API clients' })).not.toBeInTheDocument();
  });

  it('shows access denied when a member opens an owner-only page', async () => {
    renderAsMember('/organizations/org-1/api-clients');
    expect(await screen.findByText('Access denied')).toBeInTheDocument();
    expect(screen.queryByText('Clients')).not.toBeInTheDocument();
  });

  it('shows not found when the API hides the organization', async () => {
    stubApi({
      'GET /api/v1/account': jsonResponse(200, member),
      'GET /api/v1/organizations/org-2': jsonResponse(404, errorBody('not_found', 'Not found.')),
    });
    renderRoutes(
      [
        {
          element: <RequireAuth />,
          children: [{ path: '/organizations/:organizationId', element: <OrganizationLayout /> }],
        },
      ],
      '/organizations/org-2',
    );
    expect(await screen.findByText('Organization not found')).toBeInTheDocument();
  });
});
