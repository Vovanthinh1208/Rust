import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LoginPage } from '@/modules/auth';
import { currentSession } from '@/services/auth/current-session';
import { errorBody, jsonResponse, renderRoutes, stubApi } from '../helpers/render';

// UI integration with a mocked API. Real API behavior is covered in tests/integration and tests/e2e.
afterEach(() => vi.unstubAllGlobals());

const account = {
  id: 'acc-1',
  email: 'demo@example.test',
  verified: true,
  mfa_enabled: false,
  has_password: true,
};
const authenticated = {
  status: 'authenticated',
  session_id: 'session-1',
  expires_at: '2027-01-01T00:00:00Z',
  token: null,
};

const renderLogin = () =>
  renderRoutes(
    [
      { path: '/login', element: <LoginPage /> },
      { path: '/organizations', element: <p>Organizations page</p> },
    ],
    '/login?returnTo=%2Forganizations',
  );

const fillCredentials = async () => {
  await userEvent.type(screen.getByLabelText('Email'), 'demo@example.test');
  await userEvent.type(screen.getByLabelText('Password'), 'correct horse battery staple');
  await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
};

describe('LoginPage', () => {
  it('validates input before calling the API', async () => {
    const calls = stubApi({});
    renderLogin();
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Enter a valid email address.')).toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });

  it('signs in with the cookie transport and returns to the requested page', async () => {
    const calls = stubApi({
      'POST /api/v1/auth/login': jsonResponse(200, authenticated),
      'GET /api/v1/account': jsonResponse(200, account),
    });
    renderLogin();
    await fillCredentials();

    expect(await screen.findByText('Organizations page')).toBeInTheDocument();
    expect(calls[0]).toMatchObject({
      method: 'POST',
      body: { email: 'demo@example.test', transport: 'cookie' },
    });
    expect(currentSession.get()).toBe('session-1');
  });

  it('asks for a second factor when the API requires MFA', async () => {
    const calls = stubApi({
      'POST /api/v1/auth/login': jsonResponse(200, {
        status: 'mfa_required',
        challenge: 'challenge-1',
      }),
      'POST /api/v1/auth/mfa': jsonResponse(200, authenticated),
      'GET /api/v1/account': jsonResponse(200, { ...account, mfa_enabled: true }),
    });
    renderLogin();
    await fillCredentials();

    await userEvent.type(await screen.findByLabelText('Code'), '123456');
    await userEvent.click(screen.getByRole('button', { name: 'Verify' }));

    expect(await screen.findByText('Organizations page')).toBeInTheDocument();
    const mfaCall = calls.find((call) => call.path === '/api/v1/auth/mfa');
    expect(mfaCall?.body).toEqual({
      challenge: 'challenge-1',
      proof: { kind: 'totp', code: '123456' },
      transport: 'cookie',
    });
  });

  it('shows the API error for wrong credentials', async () => {
    stubApi({
      'POST /api/v1/auth/login': jsonResponse(
        401,
        errorBody('unauthenticated', 'The email or password is incorrect.'),
      ),
    });
    renderLogin();
    await fillCredentials();
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('The email or password is incorrect.'),
    );
  });
});
