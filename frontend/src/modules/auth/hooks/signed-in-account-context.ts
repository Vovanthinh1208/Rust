import { createContext, useContext } from 'react';
import type { Account } from '../api/auth.api';

/**
 * Account of the signed-in route tree. RequireAuth provides it only while a session exists,
 * so pages never render with a missing account during sign-out.
 */
export const SignedInAccountContext = createContext<Account | null>(null);

export const useSignedInAccount = () => {
  const account = useContext(SignedInAccountContext);
  if (!account) throw new Error('useSignedInAccount must be used below RequireAuth.');
  return account;
};
