import { useCallback, useEffect, useState } from 'react';
import { appwriteAccount, type AppwriteUser } from '@/lib/appwrite';
import { getMembershipAccess } from '@/lib/independentApi';

type AppwriteIdentity = {
  user: {
    id: string;
    email: string;
    emailConfirmed: boolean;
  };
};

type AuthState = {
  ready: boolean;
  session: AppwriteIdentity | null;
  isAdmin: boolean;
  isApproved: boolean;
  accessError: boolean;
  accessErrorMessage: string | null;
  maintenance: boolean;
  isPasswordRecovery: boolean;
  isEmailConfirmed: boolean;
};

const emptyState: AuthState = {
  ready: false,
  session: null,
  isAdmin: false,
  isApproved: false,
  accessError: false,
  accessErrorMessage: null,
  maintenance: false,
  isPasswordRecovery: false,
  isEmailConfirmed: false,
};

export function isTemporaryServiceFailure(error: unknown): boolean {
  const candidate = error as { message?: string; code?: number | string; httpStatus?: number };
  const message = error instanceof Error ? error.message : candidate?.message ?? String(error ?? '');
  const status = Number(candidate?.httpStatus ?? candidate?.code);
  return status >= 500 || /unable to resolve|could not resolve|failed to fetch|fetch failed|network error|load failed|timed? ?out|timeout|temporarily unavailable|service unavailable|bad gateway|gateway timeout|name not resolved|dns|enotfound|err_name_not_resolved|err_connection/i.test(message);
}

function isUnauthenticated(error: unknown): boolean {
  const candidate = error as { code?: number | string; message?: string };
  return candidate?.code === 401 || candidate?.code === '401'
    || /unauthorized|missing.*session|not authenticated/i.test(candidate?.message ?? '');
}

function identity(user: AppwriteUser): AppwriteIdentity {
  return {
    user: {
      id: user.$id,
      email: user.email,
      emailConfirmed: user.emailVerification,
    },
  };
}

export function useAuthSession(): AuthState {
  const [state, setState] = useState<AuthState>(emptyState);

  const refresh = useCallback(async () => {
    const params = new URLSearchParams(window.location.search);
    const flow = params.get('auth');

    if (flow === 'recovery' && params.get('userId') && params.get('secret')) {
      setState({
        ...emptyState,
        ready: true,
        isPasswordRecovery: true,
      });
      return;
    }

    if (flow === 'verify') {
      const userId = params.get('userId');
      const secret = params.get('secret');
      if (!userId || !secret) {
        setState({ ...emptyState, ready: true, accessError: true, accessErrorMessage: 'The verification link is missing its account ID or secure token. Open the newest verification email.' });
        return;
      }
      try {
        await appwriteAccount.completeEmailVerification(userId, secret);
        setState({ ...emptyState, ready: true, isEmailConfirmed: true });
      } catch (error) {
        const maintenance = isTemporaryServiceFailure(error);
        const detail = error instanceof Error ? error.message : 'Unknown Appwrite verification error';
        setState({ ...emptyState, ready: true, maintenance, accessError: !maintenance, accessErrorMessage: maintenance ? null : `Appwrite could not confirm this email: ${detail}` });
      }
      return;
    }

    try {
      const user = await appwriteAccount.get();
      // A stale or expired Appwrite session may yield an empty account payload; treat it as signed out.
      if (!user || typeof user !== 'object' || !user.$id) {
        await appwriteAccount.signOut().catch(() => undefined);
        setState({ ...emptyState, ready: true });
        return;
      }
      if (user.emailVerification !== true) {
        await appwriteAccount.signOut().catch(() => undefined);
        setState({ ...emptyState, ready: true });
        return;
      }
      const access = await getMembershipAccess();
      setState({
        ...emptyState,
        ready: true,
        session: identity(user),
        isApproved: access.approved,
        isAdmin: access.isAdmin,
        accessError: access.status === 'suspended',
        accessErrorMessage: access.status === 'suspended' ? 'This membership is currently suspended. Contact the SuperTech AI team.' : null,
      });
    } catch (error) {
      const maintenance = isTemporaryServiceFailure(error);
      setState({
        ...emptyState,
        ready: true,
        maintenance,
        accessError: !maintenance && !isUnauthenticated(error),
        accessErrorMessage: maintenance || isUnauthenticated(error) ? null : (error instanceof Error ? error.message : 'The Appwrite account service could not be reached.'),
      });
    }
  }, []);

  useEffect(() => {
    void refresh();
    const retry = () => { if (navigator.onLine) void refresh(); };
    window.addEventListener('appwrite-auth-changed', retry);
    window.addEventListener('online', retry);
    return () => {
      window.removeEventListener('appwrite-auth-changed', retry);
      window.removeEventListener('online', retry);
    };
  }, [refresh]);

  useEffect(() => {
    if (!state.maintenance) return;
    const retry = window.setInterval(() => {
      if (navigator.onLine) void refresh();
    }, 30_000);
    return () => window.clearInterval(retry);
  }, [state.maintenance, refresh]);

  return state;
}
