import { createContext, useContext } from 'react';
import type { Session } from '@supabase/supabase-js';

export type SessionContextSession = Pick<Session, 'access_token' | 'refresh_token' | 'expires_in' | 'token_type'> & {
  user: Pick<Session['user'], 'id' | 'email' | 'user_metadata'>;
};

export type SessionContextValue = {
  session: SessionContextSession;
  isAdmin: boolean;
};

export const SessionContext = createContext<SessionContextValue | null>(null);

export function useSession(): SessionContextValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession must be used inside the sign-in gate');
  return value;
}
