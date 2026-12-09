/**
 * Validated build-time configuration. `VITE_API_URL` is empty for same-origin deployments.
 * A value must be an absolute http(s) origin without a path, because the API serves `/api/v1/`.
 */
export const parseApiBaseUrl = (raw: string | undefined): string => {
  const value = raw?.trim() ?? '';
  if (value === '') return '';
  const url = new URL(value);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('VITE_API_URL must use http or https.');
  }
  if (url.pathname !== '/' || url.search !== '' || url.hash !== '') {
    throw new Error(
      'VITE_API_URL must be an origin without a path, for example https://api.example.com.',
    );
  }
  return url.origin;
};

export const appConfig = {
  apiBaseUrl: parseApiBaseUrl(import.meta.env.VITE_API_URL),
} as const;
