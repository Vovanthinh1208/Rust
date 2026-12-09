import { expect, test } from '@playwright/test';
import { apiAs, createVerifiedAccount, signIn } from './fixtures';

// These tests drive the real app against the real API. See playwright.config.ts.
test.describe.configure({ mode: 'serial' });

let ownerEmail: string;
let memberEmail: string;

test.beforeAll(async () => {
  ownerEmail = await createVerifiedAccount('owner');
  memberEmail = await createVerifiedAccount('member');
});

test('redirects anonymous visitors to sign-in and rejects a wrong password', async ({ page }) => {
  await page.goto('/organizations');
  await expect(page).toHaveURL(/\/login\?returnTo=%2Forganizations$/);
  await page.getByLabel('Email').fill(ownerEmail);
  await page.getByLabel('Password').fill('a wrong password value');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
});

test('owner manages an organization, posts, comments, and files', async ({ page }) => {
  await signIn(page, ownerEmail);

  // Profile, so that the owner appears in the member list.
  await page.getByRole('link', { name: 'Account' }).click();
  await page.getByLabel('Display name').fill('E2E Owner');
  await page.getByRole('button', { name: 'Create profile' }).click();
  await expect(page.getByText('Profile saved.')).toBeVisible();

  // Organization.
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Organizations' })
    .click();
  await expect(page.locator('#main').getByText('No organizations yet')).toBeVisible();
  await page.getByRole('button', { name: 'New organization' }).first().click();
  await page.getByLabel('Organization name').fill('E2E Org');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'E2E Org' })).toBeVisible();
  await expect(page.getByText('Owner', { exact: true }).first()).toBeVisible();

  // Rename with validation.
  await page.getByRole('button', { name: 'Rename' }).click();
  await page.getByLabel('Organization name').fill('');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Enter a name.')).toBeVisible();
  await page.getByLabel('Organization name').fill('E2E Org Renamed');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'E2E Org Renamed' })).toBeVisible();

  // File upload through the presigned URL (browser → storage, checked by bucket CORS).
  await page
    .getByRole('navigation', { name: 'Organization sections' })
    .getByRole('link', { name: 'Files' })
    .click();
  await page.getByLabel('Choose a file to upload').setInputFiles({
    name: 'e2e-notes.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('e2e file body'),
  });
  await expect(page.getByText('e2e-notes.txt uploaded.')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('cell', { name: 'e2e-notes.txt', exact: true })).toBeVisible();
  await expect(page.getByText('Ready')).toBeVisible();

  // Post with an attachment.
  await page
    .getByRole('navigation', { name: 'Organization sections' })
    .getByRole('link', { name: 'Posts' })
    .click();
  await page.getByRole('link', { name: 'New post' }).first().click();
  await page.getByRole('button', { name: 'Create post' }).click();
  await expect(page.getByText('Enter a title.')).toBeVisible();
  await page.getByLabel('Title').fill('Hello from E2E');
  await page.getByLabel('Text').fill('First post body.\nSecond line.');
  await page.getByLabel('e2e-notes.txt').check();
  await page.getByRole('button', { name: 'Create post' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Hello from E2E' })).toBeVisible();
  await expect(page.locator('#main').getByText('e2e-notes.txt', { exact: true })).toBeVisible();

  // Comment, then delete it with confirmation.
  await page.getByLabel('Add a comment').fill('A comment from E2E');
  await page.getByRole('button', { name: 'Post comment' }).click();
  await expect(page.getByText('A comment from E2E')).toBeVisible();
  await page.getByRole('button', { name: 'Delete comment' }).click();
  await page
    .getByRole('dialog', { name: 'Delete comment' })
    .getByRole('button', { name: 'Delete' })
    .click();
  await expect(page.getByText('No comments yet')).toBeVisible();

  // Edit.
  await page.getByRole('link', { name: 'Edit' }).click();
  await page.getByLabel('Title').fill('Hello from E2E (edited)');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Hello from E2E (edited)' }),
  ).toBeVisible();

  // Delete with confirmation.
  await page.getByRole('button', { name: 'Delete' }).click();
  await page
    .getByRole('dialog', { name: 'Delete post' })
    .getByRole('button', { name: 'Delete' })
    .click();
  await expect(page).toHaveURL(/\/posts$/);
  await expect(page.getByText('No published posts yet')).toBeVisible();
});

test('post list pages with the cursor and filters drafts', async ({ page }) => {
  const api = await apiAs(ownerEmail);
  const organizations = await api.request<{ items: { id: string }[] }>(
    'GET',
    '/api/v1/organizations',
  );
  const organizationId = organizations.body.items[0]!.id;
  for (let index = 1; index <= 27; index += 1) {
    await api.request('POST', `/api/v1/organizations/${organizationId}/posts`, {
      body: {
        title: `Bulk post ${index}`,
        body: 'Bulk',
        state: 'published',
        attachment_ids: [],
        expected_version: 0,
      },
    });
  }
  await api.request('POST', `/api/v1/organizations/${organizationId}/posts`, {
    body: {
      title: 'Only a draft',
      body: 'Draft',
      state: 'draft',
      attachment_ids: [],
      expected_version: 0,
    },
  });

  await signIn(page, ownerEmail);
  await page.goto(`/organizations/${organizationId}/posts`);
  await expect(page.getByText('Bulk post 27')).toBeVisible();
  await expect(page.getByText('Bulk post 2', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Load more' }).click();
  await expect(page.getByText('Bulk post 1', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Load more' })).toHaveCount(0);

  await page.getByRole('radio', { name: 'Drafts' }).click();
  await expect(page.getByText('Only a draft')).toBeVisible();
  await expect(page.getByText('Bulk post 27')).toHaveCount(0);
});

test('owner adds a member; the member cannot open owner-only pages', async ({ page, browser }) => {
  const memberApi = await apiAs(memberEmail);
  const member = await memberApi.request<{ id: string }>('GET', '/api/v1/account');

  await signIn(page, ownerEmail);
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Organizations' })
    .click();
  await page.locator('#main').getByRole('link', { name: 'E2E Org Renamed' }).click();
  await page.getByRole('button', { name: 'Add member' }).click();
  await page.getByLabel('Account ID').fill('not-a-uuid');
  await page.getByRole('dialog').getByRole('button', { name: 'Add member' }).click();
  await expect(page.getByText('Enter a valid ID (UUID).')).toBeVisible();
  await page.getByLabel('Account ID').fill(member.body.id);
  await page.getByRole('dialog').getByRole('button', { name: 'Add member' }).click();
  await expect(page.getByText('Member added.')).toBeVisible();

  // Owner-only: create an API client and issue a key that is shown once.
  const organizationUrl = page.url();
  await page.getByRole('link', { name: 'API clients' }).click();
  await page.getByRole('button', { name: 'New client' }).first().click();
  await page.getByLabel('Client name').fill('E2E integration');
  await page.getByLabel('posts:read').check();
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.getByRole('link', { name: 'E2E integration' }).click();
  await page.getByRole('button', { name: 'Issue key' }).click();
  await page.getByLabel('Key name').fill('ci');
  await page.getByRole('dialog').getByRole('button', { name: 'Issue key' }).click();
  await expect(page.getByRole('dialog', { name: 'Copy the API key now' })).toBeVisible();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('cell', { name: 'ci', exact: true })).toBeVisible();

  // The member sees the organization but not its owner-only navigation or pages.
  const memberContext = await browser.newContext();
  const memberPage = await memberContext.newPage();
  await signIn(memberPage, memberEmail);
  await memberPage.goto(organizationUrl);
  await expect(memberPage.getByText('Member', { exact: true }).first()).toBeVisible();
  await expect(memberPage.getByRole('button', { name: 'Rename' })).toHaveCount(0);
  await expect(memberPage.getByRole('link', { name: 'API clients' })).toHaveCount(0);
  await memberPage.goto(`${organizationUrl}/api-clients`);
  await expect(memberPage.getByText('Access denied')).toBeVisible();
  await memberContext.close();
});

test('shows not found for an unknown organization and signs out', async ({ page }) => {
  await signIn(page, ownerEmail);
  await page.goto('/organizations/0190f0f0-0000-7000-8000-000000000000');
  await expect(page.getByText('Organization not found')).toBeVisible();
  await page.goto('/no-such-page');
  await expect(page.getByText('Page not found')).toBeVisible();

  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.goto('/');
  await expect(page).toHaveURL(/\/login/);
});
