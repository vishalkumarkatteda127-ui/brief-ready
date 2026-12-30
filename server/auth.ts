import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { OAuth2Client } from 'google-auth-library';
import type { NextFunction, Request, Response, Router } from 'express';
import express from 'express';
import {
  cleanupExpiredSessions,
  createSessionRecord,
  createUser,
  deleteSessionRecord,
  findUserByEmail,
  findUserByGoogleSub,
  getSessionUser,
  linkGoogleAccount,
  toPublicUser,
  type DbUser,
} from './db.ts';

const SESSION_COOKIE = 'br_session';
const OAUTH_STATE_COOKIE = 'br_oauth_state';
const OAUTH_NONCE_COOKIE = 'br_oauth_nonce';
const OAUTH_VERIFIER_COOKIE = 'br_oauth_verifier';
const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000; // 14 days
const OAUTH_COOKIE_TTL_SEC = 600; // 10 minutes
const BCRYPT_ROUNDS = 12;

export interface AuthenticatedRequest extends Request {
  authUser?: DbUser;
  sessionToken?: string;
}

export function parseCookies(cookieHeader?: string): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!cookieHeader) return cookies;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    const rawVal = part.slice(eqIdx + 1).trim();
    if (!key) continue;
    try {
      cookies[key] = decodeURIComponent(rawVal);
    } catch {
      cookies[key] = rawVal;
    }
  }
  return cookies;
}

export function getAppBaseUrl(): string {
  const configured = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured;
  }
  const port = Number(process.env.PORT) || 3000;
  return `http://localhost:${port}`;
}

export function getGoogleOAuthConfig() {
  const clientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
  const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || '').trim();
  const appBaseUrl = getAppBaseUrl();
  const defaultRedirect = `${appBaseUrl}/api/auth/google/callback`;
  const configuredRedirect = (process.env.GOOGLE_REDIRECT_URI || '').trim();
  const redirectUri = configuredRedirect || defaultRedirect;

  const isPlaceholder = (val: string) =>
    !val ||
    /^MY_/i.test(val) ||
    /^YOUR_/i.test(val) ||
    val.includes('REPLACE_ME');

  const enabled = !isPlaceholder(clientId) && !isPlaceholder(clientSecret);

  return {
    enabled,
    clientId,
    clientSecret,
    redirectUri,
    appBaseUrl,
    isRedirectAllowed: isAllowedRedirectUri(redirectUri, appBaseUrl),
  };
}

function isAllowedRedirectUri(redirectUri: string, appBaseUrl: string): boolean {
  try {
    const target = new URL(redirectUri);
    const allowedOrigin = new URL(appBaseUrl).origin;
    if (target.pathname !== '/api/auth/google/callback') return false;
    if (target.origin === allowedOrigin) return true;
    // Allow explicit loopback dev mismatch (localhost vs 127.0.0.1) only in non-production
    if (
      process.env.NODE_ENV !== 'production' &&
      (target.hostname === 'localhost' || target.hostname === '127.0.0.1') &&
      target.protocol === 'http:'
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function shouldUseSecureCookies(req: Request): boolean {
  if (process.env.NODE_ENV === 'production') return true;
  if (getAppBaseUrl().startsWith('https://')) return true;
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.split(',')[0].trim() === 'https') return true;
  return req.secure;
}

function setCookie(
  res: Response,
  name: string,
  value: string,
  options: { maxAgeSec: number; secure: boolean; httpOnly?: boolean; sameSite?: 'Lax' | 'Strict'; path?: string }
) {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    `Path=${options.path || '/'}`,
    `Max-Age=${Math.max(0, Math.floor(options.maxAgeSec))}`,
    `SameSite=${options.sameSite || 'Lax'}`,
  ];
  if (options.httpOnly !== false) parts.push('HttpOnly');
  if (options.secure) parts.push('Secure');
  res.append('Set-Cookie', parts.join('; '));
}

function clearCookie(res: Response, name: string, secure: boolean, path = '/') {
  setCookie(res, name, '', { maxAgeSec: 0, secure, httpOnly: true, sameSite: 'Lax', path });
}

function issueSessionCookie(req: Request, res: Response, userId: string): void {
  const { token } = createSessionRecord(userId, SESSION_TTL_MS);
  setCookie(res, SESSION_COOKIE, token, {
    maxAgeSec: SESSION_TTL_MS / 1000,
    secure: shouldUseSecureCookies(req),
    httpOnly: true,
    sameSite: 'Lax',
  });
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function createRateLimiter(maxRequests: number, windowMs: number) {
  const buckets = new Map<string, { count: number; resetAt: number }>();
  return (req: Request, res: Response, next: NextFunction) => {
    const key = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const current = buckets.get(key);
    if (!current || now > current.resetAt) {
      if (buckets.size > 5000) {
        for (const [k, v] of buckets) {
          if (now > v.resetAt) buckets.delete(k);
        }
      }
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (current.count >= maxRequests) {
      res.status(429).json({ error: 'Too many requests. Please wait a minute and try again.' });
      return;
    }
    current.count += 1;
    next();
  };
}

export function attachAuthUser(req: AuthenticatedRequest, _res: Response, next: NextFunction): void {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[SESSION_COOKIE];
  if (token && token.length >= 20 && token.length <= 200) {
    const user = getSessionUser(token);
    if (user) {
      req.authUser = user;
      req.sessionToken = token;
    }
  }
  next();
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required. Please sign in to continue.' });
    return;
  }
  next();
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function validateEmailPassword(emailRaw: unknown, passwordRaw: unknown): { email: string; password: string } | string {
  if (typeof emailRaw !== 'string' || !EMAIL_RE.test(emailRaw.trim()) || emailRaw.trim().length > 254) {
    return 'Please enter a valid email address.';
  }
  if (typeof passwordRaw !== 'string' || passwordRaw.length < 8) {
    return 'Password must be at least 8 characters long.';
  }
  if (passwordRaw.length > 128) {
    return 'Password must be 128 characters or fewer.';
  }
  return { email: emailRaw.trim().toLowerCase(), password: passwordRaw };
}

function redirectWithAuthError(res: Response, code: string) {
  res.redirect(302, `/?authError=${encodeURIComponent(code)}`);
}

export function createAuthRouter(): Router {
  const router = express.Router();
  const authLimiter = createRateLimiter(20, 15 * 60 * 1000);

  // Periodically prune expired sessions
  const cleanupTimer = setInterval(() => {
    try {
      cleanupExpiredSessions();
    } catch {
      // Non-fatal
    }
  }, 60 * 60 * 1000);
  cleanupTimer.unref?.();

  router.get('/config', (_req, res) => {
    const google = getGoogleOAuthConfig();
    res.json({
      googleEnabled: google.enabled && google.isRedirectAllowed,
    });
  });

  router.get('/me', (req: AuthenticatedRequest, res) => {
    res.json({
      user: req.authUser ? toPublicUser(req.authUser) : null,
    });
  });

  router.post('/register', authLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
      const rawName = typeof body.name === 'string' ? body.name.trim() : '';
      if (!rawName || rawName.length < 2) {
        res.status(400).json({ error: 'Please enter your name (at least 2 characters).' });
        return;
      }
      if (rawName.length > 120) {
        res.status(400).json({ error: 'Name must be 120 characters or fewer.' });
        return;
      }

      const validated = validateEmailPassword(body.email, body.password);
      if (typeof validated === 'string') {
        res.status(400).json({ error: validated });
        return;
      }

      const existing = findUserByEmail(validated.email);
      if (existing) {
        if (!existing.password_hash && existing.google_sub) {
          res.status(409).json({
            error: 'An account with this email already exists via Google Sign-In. Please continue with Google.',
          });
          return;
        }
        res.status(409).json({
          error: 'An account with this email already exists. Try signing in instead.',
        });
        return;
      }

      const passwordHash = await bcrypt.hash(validated.password, BCRYPT_ROUNDS);
      const user = createUser({
        name: rawName,
        email: validated.email,
        passwordHash,
        emailVerified: false,
      });

      issueSessionCookie(req, res, user.id);
      res.status(201).json({ user: toPublicUser(user) });
    } catch (err) {
      console.error('Register error:', err instanceof Error ? err.message : String(err));
      res.status(500).json({ error: 'Could not create your account right now. Please try again.' });
    }
  });

  router.post('/login', authLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const password = typeof body.password === 'string' ? body.password : '';

      if (!email || !EMAIL_RE.test(email) || !password) {
        res.status(400).json({ error: 'Please enter a valid email address and password.' });
        return;
      }

      const user = findUserByEmail(email);
      if (!user) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      if (!user.password_hash) {
        res.status(401).json({
          error: 'This account uses Google Sign-In. Please click "Continue with Google".',
        });
        return;
      }

      const match = await bcrypt.compare(password, user.password_hash);
      if (!match) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      issueSessionCookie(req, res, user.id);
      res.json({ user: toPublicUser(user) });
    } catch (err) {
      console.error('Login error:', err instanceof Error ? err.message : String(err));
      res.status(500).json({ error: 'Unable to sign in right now. Please try again.' });
    }
  });

  router.post('/logout', (req: AuthenticatedRequest, res) => {
    if (req.sessionToken) {
      deleteSessionRecord(req.sessionToken);
    }
    clearCookie(res, SESSION_COOKIE, shouldUseSecureCookies(req));
    res.json({ ok: true });
  });

  router.get('/google/start', (req, res) => {
    const google = getGoogleOAuthConfig();
    if (!google.enabled) {
      redirectWithAuthError(res, 'google_not_configured');
      return;
    }
    if (!google.isRedirectAllowed) {
      redirectWithAuthError(res, 'google_redirect_invalid');
      return;
    }

    const state = crypto.randomBytes(24).toString('base64url');
    const nonce = crypto.randomBytes(24).toString('base64url');
    const codeVerifier = crypto.randomBytes(32).toString('base64url');
    const codeChallenge = crypto
      .createHash('sha256')
      .update(codeVerifier)
      .digest('base64url');

    const secure = shouldUseSecureCookies(req);
    setCookie(res, OAUTH_STATE_COOKIE, state, {
      maxAgeSec: OAUTH_COOKIE_TTL_SEC,
      secure,
      httpOnly: true,
      sameSite: 'Lax',
      path: '/api/auth/google',
    });
    setCookie(res, OAUTH_NONCE_COOKIE, nonce, {
      maxAgeSec: OAUTH_COOKIE_TTL_SEC,
      secure,
      httpOnly: true,
      sameSite: 'Lax',
      path: '/api/auth/google',
    });
    setCookie(res, OAUTH_VERIFIER_COOKIE, codeVerifier, {
      maxAgeSec: OAUTH_COOKIE_TTL_SEC,
      secure,
      httpOnly: true,
      sameSite: 'Lax',
      path: '/api/auth/google',
    });

    const params = new URLSearchParams({
      client_id: google.clientId,
      redirect_uri: google.redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      nonce,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
      prompt: 'select_account',
    });

    res.redirect(302, `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
  });

  router.get('/google/callback', async (req, res) => {
    const secure = shouldUseSecureCookies(req);
    const clearOAuthCookies = () => {
      clearCookie(res, OAUTH_STATE_COOKIE, secure, '/api/auth/google');
      clearCookie(res, OAUTH_NONCE_COOKIE, secure, '/api/auth/google');
      clearCookie(res, OAUTH_VERIFIER_COOKIE, secure, '/api/auth/google');
    };

    try {
      const google = getGoogleOAuthConfig();
      if (!google.enabled || !google.isRedirectAllowed) {
        clearOAuthCookies();
        redirectWithAuthError(res, 'google_not_configured');
        return;
      }

      if (typeof req.query.error === 'string') {
        clearOAuthCookies();
        redirectWithAuthError(res, req.query.error === 'access_denied' ? 'google_cancelled' : 'google_failed');
        return;
      }

      const code = typeof req.query.code === 'string' ? req.query.code : '';
      const returnedState = typeof req.query.state === 'string' ? req.query.state : '';
      const cookies = parseCookies(req.headers.cookie);
      const expectedState = cookies[OAUTH_STATE_COOKIE] || '';
      const expectedNonce = cookies[OAUTH_NONCE_COOKIE] || '';
      const codeVerifier = cookies[OAUTH_VERIFIER_COOKIE] || '';

      clearOAuthCookies();

      if (!code || !returnedState || !expectedState || !safeEqual(returnedState, expectedState)) {
        redirectWithAuthError(res, 'google_state_mismatch');
        return;
      }

      if (!expectedNonce || !codeVerifier) {
        redirectWithAuthError(res, 'google_state_mismatch');
        return;
      }

      // Exchange authorization code for tokens server-side (secret never leaves backend)
      const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: google.clientId,
          client_secret: google.clientSecret,
          redirect_uri: google.redirectUri,
          grant_type: 'authorization_code',
          code_verifier: codeVerifier,
        }).toString(),
        signal: AbortSignal.timeout(15000),
      });

      if (!tokenResponse.ok) {
        console.error('Google token exchange failed with status:', tokenResponse.status);
        redirectWithAuthError(res, 'google_token_failed');
        return;
      }

      const tokenData = (await tokenResponse.json()) as { id_token?: string };
      if (!tokenData.id_token) {
        redirectWithAuthError(res, 'google_token_failed');
        return;
      }

      // Cryptographically verify Google ID token signature, audience, issuer, expiration, and nonce
      const oauthClient = new OAuth2Client(google.clientId);
      const ticket = await oauthClient.verifyIdToken({
        idToken: tokenData.id_token,
        audience: google.clientId,
      });
      const payload = ticket.getPayload();

      if (!payload || !payload.sub || !payload.email) {
        redirectWithAuthError(res, 'google_invalid_token');
        return;
      }
      if (!payload.nonce || !safeEqual(payload.nonce, expectedNonce)) {
        redirectWithAuthError(res, 'google_state_mismatch');
        return;
      }
      if (!payload.email_verified) {
        redirectWithAuthError(res, 'google_email_unverified');
        return;
      }

      let user = findUserByGoogleSub(payload.sub);
      if (!user) {
        const byEmail = findUserByEmail(payload.email);
        if (byEmail) {
          // Safely link Google identity to existing account (preserving email/password login)
          user = linkGoogleAccount(byEmail.id, payload.sub, payload.picture, payload.name);
        } else {
          user = createUser({
            name: payload.name || payload.email.split('@')[0],
            email: payload.email,
            googleSub: payload.sub,
            photoUrl: payload.picture,
            emailVerified: true,
          });
        }
      }

      issueSessionCookie(req, res, user.id);
      res.redirect(302, '/');
    } catch (err) {
      clearOAuthCookies();
      console.error('Google OAuth callback error:', err instanceof Error ? err.message : String(err));
      redirectWithAuthError(res, 'google_failed');
    }
  });

  return router;
}
