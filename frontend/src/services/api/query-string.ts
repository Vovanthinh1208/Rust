export type QueryValue = string | number | boolean | null | undefined;

/** Builds `?a=1&b=2`. It omits null, undefined, and empty-string values. */
export const toQueryString = (query: Record<string, QueryValue> | undefined): string => {
  if (!query) return '';
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === null || value === undefined || value === '') continue;
    params.append(key, String(value));
  }
  const text = params.toString();
  return text === '' ? '' : `?${text}`;
};
