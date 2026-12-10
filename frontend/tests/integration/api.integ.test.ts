import { beforeAll, describe, expect, it } from 'vitest';
import { API_URL, BrowserLikeClient, waitForMailToken } from './api-client';

/**
 * Integration tests against the real Axum API (no mocks). They create their own account,
 * so they need the API, the worker (mail jobs), PostgreSQL, Mailpit, and for files SeaweedFS.
 */
type Account = { id: string; email: string; verified: boolean };
type Organization = { id: string; owner_id: string; name: string; version: number };
type Post = { id: string; version: number; title: string; state: string; attachment_ids: string[] };
type Page<T> = { items: T[]; next_cursor?: string | null };

const email = `fe-integ-${Date.now()}@example.test`;
const password = 'integration passphrase for the frontend';
const client = new BrowserLikeClient();
let account: Account;
let organization: Organization;

beforeAll(async () => {
  const health = await fetch(`${API_URL}/health/ready`).catch(() => null);
  if (!health || health.status !== 204)
    throw new Error(`The API at ${API_URL} is not ready. Start it with \`just api\`.`);
});

describe('authentication', () => {
  it('signs up, verifies the email link, and signs in with a cookie session', async () => {
    const signup = await client.request('POST', '/api/v1/auth/signup', {
      body: { email, password },
    });
    expect(signup.status).toBe(202);

    const unverified = await client.request('POST', '/api/v1/auth/login', {
      body: { email, password, transport: 'cookie' },
    });
    expect(unverified.status).toBe(401);

    const token = await waitForMailToken(email, 'verify-email');
    const verify = await client.request('POST', '/api/v1/auth/verification/confirm', {
      body: { token },
    });
    expect(verify.status).toBe(204);

    const login = await client.request<{
      status: string;
      session_id: string;
      token: string | null;
    }>('POST', '/api/v1/auth/login', {
      body: { email, password, transport: 'cookie' },
    });
    expect(login.status).toBe(200);
    expect(login.body.status).toBe('authenticated');
    expect(login.body.token ?? null).toBeNull();
    expect(client.hasSessionCookie).toBe(true);

    const me = await client.request<Account>('GET', '/api/v1/account');
    expect(me.status).toBe(200);
    expect(me.body).toMatchObject({
      email,
      verified: true,
      mfa_enabled: false,
      has_password: true,
    });
    account = me.body;
  }, 60_000);

  it('rejects login from an origin outside ALLOWED_ORIGINS', async () => {
    const other = new BrowserLikeClient();
    const login = await other.request<{ error: { code: string } }>('POST', '/api/v1/auth/login', {
      body: { email, password, transport: 'cookie' },
      origin: 'https://evil.example',
    });
    expect(login.status).toBe(403);
  });
});

describe('organizations, profiles, posts, and comments', () => {
  it('creates and renames an organization with optimistic versions', async () => {
    const created = await client.request<Organization>('POST', '/api/v1/organizations', {
      body: { name: 'Frontend Integ Org' },
    });
    expect(created.status).toBe(201);
    expect(created.body.owner_id).toBe(account.id);
    organization = created.body;

    const renamed = await client.request<Organization>(
      'PUT',
      `/api/v1/organizations/${organization.id}`,
      {
        body: { name: 'Frontend Integ Org 2', expected_version: organization.version },
      },
    );
    expect(renamed.status).toBe(200);
    const stale = await client.request('PUT', `/api/v1/organizations/${organization.id}`, {
      body: { name: 'Stale', expected_version: organization.version },
    });
    expect(stale.status).toBe(409);
    organization = renamed.body;

    const list = await client.request<Page<Organization>>('GET', '/api/v1/organizations?limit=100');
    expect(list.body.items.map((item) => item.id)).toContain(organization.id);
  });

  it('creates a profile that appears in the member list', async () => {
    const missing = await client.request('GET', '/api/v1/account/profile');
    expect(missing.status).toBe(404);
    const saved = await client.request('PUT', '/api/v1/account/profile', {
      body: { display_name: 'Integ User', bio: 'Hello', expected_version: 0 },
    });
    expect(saved.status).toBe(200);
    const users = await client.request<Page<{ account_id: string }>>(
      'GET',
      `/api/v1/organizations/${organization.id}/users`,
    );
    expect(users.body.items.map((user) => user.account_id)).toContain(account.id);
  });

  it('pages posts with cursors and filters drafts', async () => {
    const titles = ['Post A', 'Post B', 'Post C'];
    for (const title of titles) {
      const created = await client.request(
        'POST',
        `/api/v1/organizations/${organization.id}/posts`,
        {
          body: {
            title,
            body: `${title} body`,
            state: 'published',
            attachment_ids: [],
            expected_version: 0,
          },
        },
      );
      expect(created.status).toBe(201);
    }
    await client.request('POST', `/api/v1/organizations/${organization.id}/posts`, {
      body: {
        title: 'Draft',
        body: 'Draft body',
        state: 'draft',
        attachment_ids: [],
        expected_version: 0,
      },
    });

    const first = await client.request<Page<Post>>(
      'GET',
      `/api/v1/organizations/${organization.id}/posts?limit=2&state=published`,
    );
    expect(first.body.items.map((post) => post.title)).toEqual(['Post C', 'Post B']);
    expect(first.body.next_cursor).toBeTruthy();
    const second = await client.request<Page<Post>>(
      'GET',
      `/api/v1/organizations/${organization.id}/posts?limit=2&state=published&cursor=${encodeURIComponent(first.body.next_cursor ?? '')}`,
    );
    expect(second.body.items.map((post) => post.title)).toEqual(['Post A']);

    const drafts = await client.request<Page<Post>>(
      'GET',
      `/api/v1/organizations/${organization.id}/posts?state=draft`,
    );
    expect(drafts.body.items.map((post) => post.title)).toEqual(['Draft']);
  });

  it('comments on a post, rejects stale updates, and deletes with the version', async () => {
    const list = await client.request<Page<Post>>(
      'GET',
      `/api/v1/organizations/${organization.id}/posts?limit=1`,
    );
    const post = list.body.items[0]!;

    const comment = await client.request<{ id: string; version: number }>(
      'POST',
      `/api/v1/organizations/${organization.id}/posts/${post.id}/comments`,
      {
        body: { body: 'Nice post' },
      },
    );
    expect(comment.status).toBe(201);
    const comments = await client.request<Page<{ id: string }>>(
      'GET',
      `/api/v1/organizations/${organization.id}/posts/${post.id}/comments`,
    );
    expect(comments.body.items).toHaveLength(1);

    const updated = await client.request<Post>(
      'PUT',
      `/api/v1/organizations/${organization.id}/posts/${post.id}`,
      {
        body: {
          title: 'Edited',
          body: 'Edited body',
          state: 'published',
          attachment_ids: [],
          expected_version: post.version,
        },
      },
    );
    expect(updated.status).toBe(200);
    const stale = await client.request(
      'PUT',
      `/api/v1/organizations/${organization.id}/posts/${post.id}`,
      {
        body: {
          title: 'Stale',
          body: 'Stale',
          state: 'published',
          attachment_ids: [],
          expected_version: post.version,
        },
      },
    );
    expect(stale.status).toBe(409);

    const deletedComment = await client.request(
      'DELETE',
      `/api/v1/organizations/${organization.id}/posts/${post.id}/comments/${comment.body.id}?expected_version=${comment.body.version}`,
    );
    expect(deletedComment.status).toBe(204);
    const deleted = await client.request(
      'DELETE',
      `/api/v1/organizations/${organization.id}/posts/${post.id}?expected_version=${updated.body.version}`,
    );
    expect(deleted.status).toBe(204);
    const gone = await client.request(
      'GET',
      `/api/v1/organizations/${organization.id}/posts/${post.id}`,
    );
    expect(gone.status).toBe(404);
  });

  it('rejects a cookie-authenticated write without an Origin header (CSRF)', async () => {
    const response = await client.request<{ error: { code: string } }>(
      'POST',
      '/api/v1/organizations',
      {
        body: { name: 'No origin' },
        origin: null,
      },
    );
    expect(response.status).toBe(403);
  });

  it('returns the shared error envelope for invalid input', async () => {
    const response = await client.request<{
      error: { code: string; message: string };
      request_id: string;
    }>('POST', '/api/v1/organizations', {
      body: { name: 'x', unexpected: true },
    });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('invalid_input');
    expect(response.body.request_id).toBeTruthy();
  });
});

describe('files', () => {
  it('uploads through a presigned URL, completes, downloads, and deletes', async () => {
    const bytes = new TextEncoder().encode('hello from the frontend integration test');
    const reserved = await client.request<{ id: string; state: string }>(
      'POST',
      `/api/v1/organizations/${organization.id}/files`,
      {
        body: { filename: 'integ.txt', byte_size: bytes.byteLength, media_type: 'text/plain' },
      },
    );
    if (reserved.status === 503) {
      throw new Error(
        'File storage is not configured on this API (503). Run `just infra-up-files` and set S3_* settings.',
      );
    }
    expect(reserved.status).toBe(201);
    expect(reserved.body.state).toBe('uploading');

    const transfer = await client.request<{
      url: string;
      method: string;
      headers: { name: string; value: string }[];
    }>('POST', `/api/v1/organizations/${organization.id}/files/${reserved.body.id}/upload-url`);
    expect(transfer.status).toBe(200);
    const uploadHeaders = new Headers();
    for (const header of transfer.body.headers) {
      if (header.name.toLowerCase() !== 'content-length')
        uploadHeaders.set(header.name, header.value);
    }
    const upload = await fetch(transfer.body.url, {
      method: transfer.body.method,
      headers: uploadHeaders,
      body: bytes,
    });
    expect(upload.ok).toBe(true);

    const completed = await client.request<{ state: string; byte_size: number }>(
      'POST',
      `/api/v1/organizations/${organization.id}/files/${reserved.body.id}/complete-upload`,
    );
    expect(completed.status).toBe(200);
    expect(completed.body.state).toBe('ready');

    const download = await client.request<{ url: string }>(
      'POST',
      `/api/v1/organizations/${organization.id}/files/${reserved.body.id}/download-url`,
      {
        body: { method: 'GET' },
      },
    );
    expect(download.status).toBe(200);
    const downloaded = await fetch(download.body.url);
    expect(await downloaded.text()).toBe('hello from the frontend integration test');

    const removed = await client.request(
      'DELETE',
      `/api/v1/organizations/${organization.id}/files/${reserved.body.id}`,
    );
    expect(removed.status).toBe(204);
  }, 30_000);
});

describe('sign-out', () => {
  it('revokes the current session so the account is no longer readable', async () => {
    const sessions = await client.request<Page<{ id: string }>>('GET', '/api/v1/sessions');
    expect(sessions.body.items.length).toBeGreaterThan(0);
    const login = await new BrowserLikeClient().request<{ session_id: string }>(
      'POST',
      '/api/v1/auth/login',
      {
        body: { email, password, transport: 'cookie' },
      },
    );
    expect(login.status).toBe(200);

    const revokeAll = await client.request('DELETE', '/api/v1/sessions');
    expect(revokeAll.status).toBe(204);
    const after = await client.request('GET', '/api/v1/account');
    expect(after.status).toBe(401);
  });
});
