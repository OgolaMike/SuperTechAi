// Appwrite client for the independent SuperTech AI platform.
// Production uses the same-origin Cloudflare Pages proxy so the Appwrite
// session cookie is first-party and works in mobile browsers.
const endpoint = (
  import.meta.env.DEV
    ? (import.meta.env.VITE_APPWRITE_ENDPOINT || 'https://fra.cloud.appwrite.io/v1')
    : '/appwrite'
).replace(/\/$/, '');

const projectId = import.meta.env.VITE_APPWRITE_PROJECT_ID || '6b06de46003dde834eb6';

export const appwriteConfigured = Boolean(endpoint && projectId);
export const APPWRITE_ENDPOINT = endpoint;
export const APPWRITE_PROJECT_ID = projectId;

type AppwriteRequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  headers?: Record<string, string>;
};

export type AppwriteUser = {
  $id: string;
  $createdAt: string;
  name: string;
  email: string;
  emailVerification: boolean;
  status: boolean;
};

export type AppwriteSession = {
  $id: string;
  userId: string;
  expire: string;
};

export async function appwriteRequest<T>(
  path: string,
  options: AppwriteRequestOptions = {},
): Promise<T> {
  if (!appwriteConfigured) throw new Error('Appwrite is not configured.');
  const response = await fetch(`${endpoint}${path}`, {
    method: options.method || 'GET',
    credentials: 'include',
    headers: {
      'X-Appwrite-Project': projectId,
      ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...options.headers,
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    cache: 'no-store',
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const message = payload && typeof payload.message === 'string' ? payload.message : `Appwrite request failed (${response.status}).`;
    // Preserve safe routing metadata so intermittent 405s can be attributed
    // to the Pages proxy or the Appwrite upstream instead of guessing.
    const proxy = response.headers.get('x-supertech-appwrite-proxy') || 'missing';
    const upstreamStatus = response.headers.get('x-supertech-appwrite-upstream-status') || 'missing';
    const diagnostic = ` [auth-route proxy=${proxy}; upstream=${upstreamStatus}; http=${response.status}]`;
    const error = new Error(`${message}${diagnostic}`) as Error & { code?: string; type?: string; response?: unknown; proxy?: string; upstreamStatus?: string; httpStatus?: number };
    error.code = payload?.code;
    error.type = payload?.type;
    error.response = payload;
    error.proxy = proxy;
    error.upstreamStatus = upstreamStatus;
    error.httpStatus = response.status;
    throw error;
  }
  return payload as T;
}

const callbackUrl = (flow: 'verify' | 'recovery') => {
  const url = new URL('/', window.location.origin);
  url.searchParams.set('auth', flow);
  return url.toString();
};

export async function appwriteUploadFile(bucketId: string, file: File, permissions: string[]): Promise<{ $id: string }> {
  if (!appwriteConfigured) throw new Error('Appwrite is not configured.');
  const form = new FormData();
  form.append('fileId', globalThis.crypto.randomUUID());
  form.append('file', file, file.name);
  // Appwrite's multipart REST endpoint expects one permissions[] field per
  // permission. Sending JSON.stringify(...) under `permissions` makes the
  // server parse it as a single string instead of an array.
  for (const permission of permissions) {
    form.append('permissions[]', permission);
  }
  const response = await fetch(`${endpoint}/storage/buckets/${encodeURIComponent(bucketId)}/files`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'X-Appwrite-Project': projectId },
    body: form,
    cache: 'no-store',
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof payload.message === 'string' ? payload.message : 'The profile image could not be uploaded.');
  return payload as { $id: string };
}

export function appwriteFilePreviewUrl(bucketId: string, fileId: string): string {
  return `${endpoint}/storage/buckets/${encodeURIComponent(bucketId)}/files/${encodeURIComponent(fileId)}/view?project=${encodeURIComponent(projectId)}`;
}

export const appwriteAccount = {
  get: () => appwriteRequest<AppwriteUser>('/account'),
  createJWT: () => appwriteRequest<{ jwt: string }>('/account/jwt', { method: 'POST', body: {} }),
  getPrefs: () => appwriteRequest<Record<string, unknown>>('/account/prefs'),
  updatePrefs: (prefs: Record<string, unknown>) => appwriteRequest<Record<string, unknown>>('/account/prefs', { method: 'PUT', body: { prefs } }),
  deleteFile: (bucketId: string, fileId: string) => appwriteRequest<void>(`/storage/buckets/${encodeURIComponent(bucketId)}/files/${encodeURIComponent(fileId)}`, { method: 'DELETE' }),

  create: async (email: string, password: string, name = '', prefs?: Record<string, unknown>) => {
    const userId = globalThis.crypto?.randomUUID?.();
    if (!userId) throw new Error('Secure account creation is unavailable in this browser. Please update your browser and try again.');
    const user = await appwriteRequest<AppwriteUser>('/account', {
      method: 'POST',
      body: { userId, email: email.trim().toLowerCase(), password, name: name.trim() || undefined },
    });
    await appwriteRequest<AppwriteSession>('/account/sessions/email', {
      method: 'POST',
      body: { email: email.trim().toLowerCase(), password },
    });
    if (prefs) await appwriteRequest('/account/prefs', { method: 'PUT', body: { prefs } });
    await appwriteRequest('/account/verification', { method: 'POST', body: { url: callbackUrl('verify') } });
    await appwriteRequest<void>('/account/sessions/current', { method: 'DELETE' });
    return user;
  },

  signIn: async (email: string, password: string) => {
    await appwriteRequest<AppwriteSession>('/account/sessions/email', {
      method: 'POST',
      body: { email: email.trim().toLowerCase(), password },
    });
    const user = await appwriteRequest<AppwriteUser>('/account');
    if (!user.emailVerification) {
      await appwriteRequest<void>('/account/sessions/current', { method: 'DELETE' });
      const error = new Error('Please verify your email address before signing in.') as Error & { code?: string };
      error.code = 'email_not_confirmed';
      throw error;
    }
    return user;
  },

  signOut: () => appwriteRequest<void>('/account/sessions/current', { method: 'DELETE' }),
  requestPasswordRecovery: (email: string) =>
    appwriteRequest('/account/recovery', { method: 'POST', body: { email: email.trim().toLowerCase(), url: callbackUrl('recovery') } }),
  completePasswordRecovery: (userId: string, secret: string, password: string) =>
    appwriteRequest('/account/recovery', { method: 'PUT', body: { userId, secret, password, passwordAgain: password } }),
  resendEmailVerification: async (email: string, password: string) => {
    await appwriteRequest<AppwriteSession>('/account/sessions/email', {
      method: 'POST',
      body: { email: email.trim().toLowerCase(), password },
    });
    try {
      await appwriteRequest<void>('/account/verification', {
        method: 'POST',
        body: { url: callbackUrl('verify') },
      });
    } finally {
      // Verification requires an authenticated account session. Always close
      // this temporary session so an unverified account is not left signed in.
      await appwriteRequest<void>('/account/sessions/current', { method: 'DELETE' }).catch(() => undefined);
    }
  },
  completeEmailVerification: (userId: string, secret: string) =>
    appwriteRequest('/account/verification', { method: 'PUT', body: { userId, secret } }),
};
