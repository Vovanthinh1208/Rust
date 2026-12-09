/** Reads the base32 secret from an otpauth:// URL, for manual entry in an authenticator app. */
export const totpSecretFromUrl = (authenticatorUrl: string) => {
  try {
    return new URL(authenticatorUrl).searchParams.get('secret');
  } catch {
    return null;
  }
};
