import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

export interface DbUser {
  id: string;
  name: string;
  email: string;
  password_hash: string | null;
  google_sub: string | null;
  photo_url: string | null;
  email_verified: number;
  created_at: string;
  updated_at: string;
}

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  photoURL: string | null;
  emailVerified: boolean;
  hasPassword: boolean;
  hasGoogle: boolean;
}

export interface BriefPayload {
  title: string;
  originalRequest: string;
  analysisMode: 'gemini' | 'example';
  confirmed: unknown[];
  unclear: unknown[];
  missing: unknown[];
  questions: unknown[];
  brief: Record<string, unknown>;
}

export interface StoredBrief extends BriefPayload {
  id: string;
  ownerId: string;
  createdAt: string;
  updatedAt: string;
}

const DEFAULT_DB_PATH = path.resolve(process.cwd(), 'data', 'briefready.db');
const dbPath = process.env.DATABASE_PATH
  ? path.resolve(process.cwd(), process.env.DATABASE_PATH)
  : DEFAULT_DB_PATH;

fs.mkdirSync(path.dirname(dbPath), { recursive: true });

export const db = new DatabaseSync(dbPath);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT,
    google_sub TEXT UNIQUE,
    photo_url TEXT,
    email_verified INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
  CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

  CREATE TABLE IF NOT EXISTS briefs (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    title TEXT NOT NULL,
    original_request TEXT NOT NULL,
    analysis_mode TEXT NOT NULL,
    confirmed_json TEXT NOT NULL,
    unclear_json TEXT NOT NULL,
    missing_json TEXT NOT NULL,
    questions_json TEXT NOT NULL,
    brief_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_briefs_owner_updated ON briefs(owner_id, updated_at DESC);
`);

export function getDatabasePath(): string {
  return dbPath;
}

export function verifyDatabaseConnection(): boolean {
  const row = db.prepare('SELECT 1 AS ok').get() as { ok: number } | undefined;
  return row?.ok === 1;
}

export function toPublicUser(row: DbUser): PublicUser {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    photoURL: row.photo_url || null,
    emailVerified: row.email_verified === 1,
    hasPassword: Boolean(row.password_hash),
    hasGoogle: Boolean(row.google_sub),
  };
}

export function findUserByEmail(email: string): DbUser | undefined {
  return db
    .prepare('SELECT * FROM users WHERE email = ? COLLATE NOCASE')
    .get(email.trim().toLowerCase()) as DbUser | undefined;
}

export function findUserById(id: string): DbUser | undefined {
  return db.prepare('SELECT * FROM users WHERE id = ?').get(id) as DbUser | undefined;
}

export function findUserByGoogleSub(sub: string): DbUser | undefined {
  return db.prepare('SELECT * FROM users WHERE google_sub = ?').get(sub) as DbUser | undefined;
}

export function createUser(input: {
  name: string;
  email: string;
  passwordHash?: string | null;
  googleSub?: string | null;
  photoUrl?: string | null;
  emailVerified?: boolean;
}): DbUser {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const email = input.email.trim().toLowerCase();
  const name = input.name.trim().slice(0, 120) || email.split('@')[0] || 'Workspace User';
  const photoUrl = input.photoUrl && /^https?:\/\//i.test(input.photoUrl)
    ? input.photoUrl.slice(0, 500)
    : null;

  db.prepare(
    `INSERT INTO users (id, name, email, password_hash, google_sub, photo_url, email_verified, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    name,
    email,
    input.passwordHash ?? null,
    input.googleSub ?? null,
    photoUrl,
    input.emailVerified ? 1 : 0,
    now,
    now
  );

  return findUserById(id)!;
}

export function linkGoogleAccount(
  userId: string,
  googleSub: string,
  photoUrl?: string | null,
  name?: string | null
): DbUser {
  const existing = findUserById(userId)!;
  const now = new Date().toISOString();
  const safePhoto =
    photoUrl && /^https?:\/\//i.test(photoUrl)
      ? photoUrl.slice(0, 500)
      : existing.photo_url;
  const safeName = existing.name || (name ? name.trim().slice(0, 120) : existing.email.split('@')[0]);

  db.prepare(
    `UPDATE users
     SET google_sub = ?, photo_url = ?, name = ?, email_verified = 1, updated_at = ?
     WHERE id = ?`
  ).run(googleSub, safePhoto, safeName, now, userId);

  return findUserById(userId)!;
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function createSessionRecord(userId: string, ttlMs: number): { token: string; expiresAt: number } {
  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashSessionToken(token);
  const now = Date.now();
  const expiresAt = now + ttlMs;

  db.prepare(
    `INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)`
  ).run(tokenHash, userId, expiresAt, new Date(now).toISOString());

  return { token, expiresAt };
}

export function getSessionUser(rawToken: string): DbUser | null {
  const tokenHash = hashSessionToken(rawToken);
  const now = Date.now();

  const row = db
    .prepare(
      `SELECT u.*, s.expires_at AS session_expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as (DbUser & { session_expires_at: number }) | undefined;

  if (!row) return null;
  if (row.session_expires_at <= now) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }

  return row;
}

export function deleteSessionRecord(rawToken: string): void {
  const tokenHash = hashSessionToken(rawToken);
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
}

export function cleanupExpiredSessions(): void {
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(Date.now());
}

function safeJsonParse<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

interface DbBriefRow {
  id: string;
  owner_id: string;
  title: string;
  original_request: string;
  analysis_mode: string;
  confirmed_json: string;
  unclear_json: string;
  missing_json: string;
  questions_json: string;
  brief_json: string;
  created_at: string;
  updated_at: string;
}

function mapBriefRow(row: DbBriefRow): StoredBrief {
  return {
    id: row.id,
    ownerId: row.owner_id,
    title: row.title,
    originalRequest: row.original_request,
    analysisMode: row.analysis_mode === 'example' ? 'example' : 'gemini',
    confirmed: safeJsonParse<unknown[]>(row.confirmed_json, []),
    unclear: safeJsonParse<unknown[]>(row.unclear_json, []),
    missing: safeJsonParse<unknown[]>(row.missing_json, []),
    questions: safeJsonParse<unknown[]>(row.questions_json, []),
    brief: safeJsonParse<Record<string, unknown>>(row.brief_json, {
      objective: 'To be confirmed',
      confirmedScope: 'To be confirmed',
      deliverables: [],
      timeline: 'To be confirmed',
      clientResponsibilities: 'To be confirmed',
      freelancerResponsibilities: 'To be confirmed',
      constraints: 'To be confirmed',
      openQuestions: 'To be confirmed',
      definitionOfDone: 'To be confirmed',
    }),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function listBriefsByOwner(ownerId: string, maxRows = 50): StoredBrief[] {
  const rows = db
    .prepare(
      `SELECT * FROM briefs WHERE owner_id = ? ORDER BY updated_at DESC LIMIT ?`
    )
    .all(ownerId, maxRows) as unknown as DbBriefRow[];

  return rows.map(mapBriefRow);
}

export function getBriefByIdForOwner(briefId: string, ownerId: string): StoredBrief | null {
  const row = db
    .prepare('SELECT * FROM briefs WHERE id = ? AND owner_id = ?')
    .get(briefId, ownerId) as DbBriefRow | undefined;

  return row ? mapBriefRow(row) : null;
}

export function createBriefRecord(ownerId: string, payload: BriefPayload): StoredBrief {
  const id = crypto.randomUUID().replace(/[^a-zA-Z0-9_-]/g, '');
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO briefs (
      id, owner_id, title, original_request, analysis_mode,
      confirmed_json, unclear_json, missing_json, questions_json, brief_json,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    ownerId,
    payload.title,
    payload.originalRequest,
    payload.analysisMode,
    JSON.stringify(payload.confirmed),
    JSON.stringify(payload.unclear),
    JSON.stringify(payload.missing),
    JSON.stringify(payload.questions),
    JSON.stringify(payload.brief),
    now,
    now
  );

  return getBriefByIdForOwner(id, ownerId)!;
}

export function updateBriefRecord(
  briefId: string,
  ownerId: string,
  payload: Omit<BriefPayload, 'originalRequest' | 'analysisMode'>
): StoredBrief | null {
  const existing = getBriefByIdForOwner(briefId, ownerId);
  if (!existing) return null;

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE briefs
     SET title = ?, confirmed_json = ?, unclear_json = ?, missing_json = ?, questions_json = ?, brief_json = ?, updated_at = ?
     WHERE id = ? AND owner_id = ?`
  ).run(
    payload.title,
    JSON.stringify(payload.confirmed),
    JSON.stringify(payload.unclear),
    JSON.stringify(payload.missing),
    JSON.stringify(payload.questions),
    JSON.stringify(payload.brief),
    now,
    briefId,
    ownerId
  );

  return getBriefByIdForOwner(briefId, ownerId);
}

export function deleteBriefRecord(briefId: string, ownerId: string): boolean {
  const result = db
    .prepare('DELETE FROM briefs WHERE id = ? AND owner_id = ?')
    .run(briefId, ownerId);
  return result.changes > 0;
}
