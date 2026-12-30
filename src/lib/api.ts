import type { AuthUser } from '../types/auth';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(path, {
    ...options,
    headers,
    credentials: 'include',
  });

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      data && typeof data.error === 'string'
        ? data.error
        : `Request failed (${response.status}).`;
    throw new ApiError(message, response.status);
  }
  return data as T;
}

export async function fetchAuthConfig(): Promise<{ googleEnabled: boolean }> {
  return apiRequest<{ googleEnabled: boolean }>('/api/auth/config');
}

export async function fetchCurrentUser(): Promise<AuthUser | null> {
  const res = await apiRequest<{ user: AuthUser | null }>('/api/auth/me');
  return res.user;
}

export async function registerWithEmail(input: {
  name: string;
  email: string;
  password: string;
}): Promise<AuthUser> {
  const res = await apiRequest<{ user: AuthUser }>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return res.user;
}

export async function loginWithEmail(input: {
  email: string;
  password: string;
}): Promise<AuthUser> {
  const res = await apiRequest<{ user: AuthUser }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return res.user;
}

export async function logoutSession(): Promise<void> {
  await apiRequest<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
}
