/**
 * URL paths of the Axum API (`/api/v1`). Each path is checked against docs/openapi.json.
 * Path segments are encoded so that IDs cannot change the route.
 */
const v1 = '/api/v1';
const seg = encodeURIComponent;

const organization = (organizationId: string) => `${v1}/organizations/${seg(organizationId)}`;
const post = (organizationId: string, postId: string) =>
  `${organization(organizationId)}/posts/${seg(postId)}`;
const file = (organizationId: string, fileId: string) =>
  `${organization(organizationId)}/files/${seg(fileId)}`;
const apiClient = (organizationId: string, clientId: string) =>
  `${organization(organizationId)}/api-clients/${seg(clientId)}`;

export const endpoints = {
  auth: {
    signup: `${v1}/auth/signup`,
    login: `${v1}/auth/login`,
    mfa: `${v1}/auth/mfa`,
    verification: `${v1}/auth/verification`,
    verificationConfirm: `${v1}/auth/verification/confirm`,
    passwordReset: `${v1}/auth/password/reset`,
    passwordResetConfirm: `${v1}/auth/password/reset/confirm`,
  },
  account: {
    root: `${v1}/account`,
    profile: `${v1}/account/profile`,
    password: `${v1}/account/password`,
    initialPassword: `${v1}/account/password/initial`,
    totp: `${v1}/account/totp`,
    totpConfirm: `${v1}/account/totp/confirm`,
    recoveryCodes: `${v1}/account/recovery-codes`,
    notificationPreferences: `${v1}/account/notification-preferences`,
    identities: `${v1}/account/identities`,
    identity: (identityId: string) => `${v1}/account/identities/${seg(identityId)}`,
  },
  sessions: {
    root: `${v1}/sessions`,
    one: (sessionId: string) => `${v1}/sessions/${seg(sessionId)}`,
    rotateCurrent: `${v1}/sessions/current/rotate`,
  },
  notifications: {
    root: `${v1}/notifications`,
    unreadCount: `${v1}/notifications/unread-count`,
    readBatch: `${v1}/notifications/read-batch`,
    one: (notificationId: string) => `${v1}/notifications/${seg(notificationId)}`,
    read: (notificationId: string) => `${v1}/notifications/${seg(notificationId)}/read`,
  },
  organizations: {
    root: `${v1}/organizations`,
    one: organization,
    member: (organizationId: string, accountId: string) =>
      `${organization(organizationId)}/members/${seg(accountId)}`,
  },
  posts: {
    root: (organizationId: string) => `${organization(organizationId)}/posts`,
    search: (organizationId: string) => `${organization(organizationId)}/posts/search`,
    one: post,
    comments: (organizationId: string, postId: string) =>
      `${post(organizationId, postId)}/comments`,
    comment: (organizationId: string, postId: string, commentId: string) =>
      `${post(organizationId, postId)}/comments/${seg(commentId)}`,
  },
  users: {
    root: (organizationId: string) => `${organization(organizationId)}/users`,
    search: (organizationId: string) => `${organization(organizationId)}/users/search`,
    one: (organizationId: string, accountId: string) =>
      `${organization(organizationId)}/users/${seg(accountId)}`,
  },
  files: {
    root: (organizationId: string) => `${organization(organizationId)}/files`,
    search: (organizationId: string) => `${organization(organizationId)}/files/search`,
    one: file,
    uploadUrl: (organizationId: string, fileId: string) =>
      `${file(organizationId, fileId)}/upload-url`,
    completeUpload: (organizationId: string, fileId: string) =>
      `${file(organizationId, fileId)}/complete-upload`,
    downloadUrl: (organizationId: string, fileId: string) =>
      `${file(organizationId, fileId)}/download-url`,
  },
  apiClients: {
    root: (organizationId: string) => `${organization(organizationId)}/api-clients`,
    one: apiClient,
    keys: (organizationId: string, clientId: string) =>
      `${apiClient(organizationId, clientId)}/keys`,
    key: (organizationId: string, clientId: string, keyId: string) =>
      `${apiClient(organizationId, clientId)}/keys/${seg(keyId)}`,
  },
} as const;
