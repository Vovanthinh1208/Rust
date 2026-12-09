import { ApiError, apiRequest, endpoints, type Schemas } from '@/services/api';

export type Profile = Schemas['ProfileOutput'];
export type MfaProof = Schemas['MfaProofInput'];
export type TotpEnrollment = Schemas['TotpEnrollmentOutput'];
export type ExternalIdentity = Schemas['ExternalIdentityOutput'];

export const accountApi = {
  /** @returns The own profile, or `null` when none exists yet (404). */
  getProfile: async (signal?: AbortSignal): Promise<Profile | null> => {
    try {
      return await apiRequest<Profile>(endpoints.account.profile, { signal });
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return null;
      throw error;
    }
  },
  /** `expected_version: 0` creates the profile; later saves send the current version. */
  saveProfile: (input: { display_name: string; bio: string; expected_version: number }) =>
    apiRequest<Profile>(endpoints.account.profile, { method: 'PUT', body: input }),
  changePassword: (input: { current_password: string; new_password: string }) =>
    apiRequest<void>(endpoints.account.password, { method: 'PUT', body: input }),
  /** For OIDC-only accounts. Revokes every session, including this one. */
  setInitialPassword: (input: { new_password: string }) =>
    apiRequest<void>(endpoints.account.initialPassword, { method: 'POST', body: input }),
  beginTotp: () => apiRequest<TotpEnrollment>(endpoints.account.totp, { method: 'POST' }),
  confirmTotp: (input: { challenge: string; code: string }) =>
    apiRequest<Schemas['RecoveryCodesOutput']>(endpoints.account.totpConfirm, {
      method: 'POST',
      body: input,
    }),
  /** Revokes every session. */
  disableTotp: (proof: MfaProof) =>
    apiRequest<void>(endpoints.account.totp, { method: 'DELETE', body: proof }),
  /** Returns ten new codes once, revokes every session, and clears the cookie. */
  regenerateRecoveryCodes: (proof: MfaProof) =>
    apiRequest<Schemas['RecoveryCodesOutput']>(endpoints.account.recoveryCodes, {
      method: 'POST',
      body: proof,
    }),
  listIdentities: (signal?: AbortSignal) =>
    apiRequest<ExternalIdentity[]>(endpoints.account.identities, { signal }),
  unlinkIdentity: (identityId: string) =>
    apiRequest<void>(endpoints.account.identity(identityId), { method: 'DELETE' }),
  deactivate: () => apiRequest<void>(endpoints.account.root, { method: 'DELETE' }),
};
