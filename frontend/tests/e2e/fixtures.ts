import { expect, type Page } from '@playwright/test';
import { BrowserLikeClient, waitForMailToken } from '../integration/api-client';

export const PASSWORD = 'end to end passphrase for the console';

/** Creates and verifies a fresh account through the real API and Mailpit. */
export const createVerifiedAccount = async (label: string) => {
  const email = `e2e-${label}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.test`;
  const client = new BrowserLikeClient();
  const signup = await client.request('POST', '/api/v1/auth/signup', {
    body: { email, password: PASSWORD },
  });
  expect(signup.status).toBe(202);
  const token = await waitForMailToken(email, 'verify-email');
  const verify = await client.request('POST', '/api/v1/auth/verification/confirm', {
    body: { token },
  });
  expect(verify.status).toBe(204);
  return email;
};

/** Returns an API client signed in as `email`, for fast test setup. */
export const apiAs = async (email: string) => {
  const client = new BrowserLikeClient();
  const login = await client.request('POST', '/api/v1/auth/login', {
    body: { email, password: PASSWORD, transport: 'cookie' },
  });
  expect(login.status).toBe(200);
  return client;
};

export const signIn = async (page: Page, email: string) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /Welcome/ })).toBeVisible();
};
