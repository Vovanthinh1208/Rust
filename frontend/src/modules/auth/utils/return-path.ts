/** Accepts only same-app paths, to prevent open redirects through `returnTo`. */
export const safeReturnPath = (value: string | null) =>
  value && value.startsWith('/') && !value.startsWith('//') ? value : '/';
