import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import { GoogleGenAI } from '@google/genai';
import {
  createBriefRecord,
  deleteBriefRecord,
  listBriefsByOwner,
  updateBriefRecord,
  verifyDatabaseConnection,
} from './server/db.ts';
import {
  attachAuthUser,
  createAuthRouter,
  getAppBaseUrl,
  getGoogleOAuthConfig,
  requireAuth,
  type AuthenticatedRequest,
} from './server/auth.ts';

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

function getGeminiApiKey(): string {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  if (!key || /^MY_/i.test(key) || /^YOUR_/i.test(key) || key.includes('REPLACE_ME')) {
    return '';
  }
  return key;
}

function getAiClient(): GoogleGenAI {
  const apiKey = getGeminiApiKey();
  return new GoogleGenAI({ apiKey });
}

const ULTRA_COMPACT_SCHEMA = {
  type: 'object',
  properties: {
    t: { type: 'string' },
    c: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          g: { type: 'string' },
          d: { type: 'string' },
          q: { type: 'string' },
        },
        required: ['g', 'd', 'q'],
      },
    },
    u: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          g: { type: 'string' },
          p: { type: 'string' },
          i: { type: 'string' },
        },
        required: ['g', 'p', 'i'],
      },
    },
    m: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          g: { type: 'string' },
          k: { type: 'string' },
          e: { type: 'string' },
        },
        required: ['g', 'k', 'e'],
      },
    },
    qs: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          p: { type: 'string', enum: ['high', 'medium'] },
          r: { type: 'string' },
          q: { type: 'string' },
        },
        required: ['p', 'r', 'q'],
      },
    },
    b: {
      type: 'object',
      properties: {
        o: { type: 'string' },
        dv: { type: 'array', items: { type: 'string' } },
        tl: { type: 'string' },
        cn: { type: 'string' },
        cr: { type: 'string' },
        fr: { type: 'string' },
        dd: { type: 'string' },
      },
      required: ['o', 'dv', 'tl', 'cn', 'cr', 'fr', 'dd'],
    },
  },
  required: ['t', 'c', 'u', 'm', 'qs', 'b'],
};

const SYSTEM_INSTRUCTION = `Project brief reviewer. Use ONLY facts from the request; never invent quotes, dates, pages, or assumptions.
Return compact JSON:
- t: short neutral title (<=5 words)
- c: confirmed [{g:category, d:fact (<=10 words), q:exact verbatim quote from request}]
- u: unclear vague wording actually in request (e.g. modern, quickly, simple, ASAP, clean, affordable) [{g:category, p:exact verbatim phrase, i:specific open decision (<=12 words)}]
- m: 5-6 missing details (check objective, scope/pages, features, content ownership, constraints, deadline, responsibilities, completion criteria) [{g:category, k:item (<=5 words), e:why needed (<=10 words)}]
- qs: 5-6 neutral, client-friendly questions ordered high then medium [{p:high|medium, r:topic, q:question (<=16 words)}]
- b: {o:objective or To be confirmed, dv:ONLY explicitly named deliverables, tl:stated date or To be confirmed, cn:constraints or To be confirmed, cr:client responsibilities or To be confirmed, fr:freelancer responsibilities or To be confirmed, dd:completion criteria or To be confirmed}. If timeline uses vague words like "quickly", set tl to "To be confirmed — request states 'quickly'".`;

const CACHE_TTL_MS = 30 * 60 * 1000;
const CACHE_MAX_ENTRIES = 100;
const GEMINI_TIMEOUT_MS = 45_000;
const analysisCache = new Map<string, { expiresAt: number; value: ReturnType<typeof sanitizeCompactAnalysis> }>();

function getCachedAnalysis(key: string) {
  const entry = analysisCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    analysisCache.delete(key);
    return null;
  }
  return entry.value;
}

function setCachedAnalysis(key: string, value: ReturnType<typeof sanitizeCompactAnalysis>) {
  if (analysisCache.size >= CACHE_MAX_ENTRIES) {
    const oldestKey = analysisCache.keys().next().value;
    if (oldestKey) analysisCache.delete(oldestKey);
  }
  analysisCache.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, value });
}

function clampStr(val: unknown, max: number, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  return val.trim().slice(0, max);
}

function normalizeQuote(raw: string): string {
  return raw.trim().replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').trim();
}

function existsInRequest(sourceLower: string, phrase: string): string | null {
  const cleaned = normalizeQuote(phrase);
  if (!cleaned) return null;
  const idx = sourceLower.indexOf(cleaned.toLowerCase());
  if (idx === -1) return null;
  return cleaned;
}

function sanitizeCompactAnalysis(raw: Record<string, unknown>, originalRequest: string) {
  const sourceLower = originalRequest.toLowerCase();

  const confirmedRaw = Array.isArray(raw.c) ? raw.c : [];
  const confirmed = confirmedRaw
    .slice(0, 30)
    .map((item, idx) => {
      const rec = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      const rawQuote = clampStr(rec.q, 260);
      const matched = existsInRequest(sourceLower, rawQuote);
      if (!matched) return null;
      const start = sourceLower.indexOf(matched.toLowerCase());
      return {
        id: `c-${idx + 1}`,
        category: clampStr(rec.g, 60, 'Scope'),
        detail: clampStr(rec.d, 400),
        quote: originalRequest.slice(start, start + matched.length),
      };
    })
    .filter((x): x is { id: string; category: string; detail: string; quote: string } => Boolean(x && x.detail));

  const unclearRaw = Array.isArray(raw.u) ? raw.u : [];
  const unclear = unclearRaw
    .slice(0, 30)
    .map((item, idx) => {
      const rec = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      const rawPhrase = clampStr(rec.p, 160);
      const matched = existsInRequest(sourceLower, rawPhrase);
      if (!matched) return null;
      const start = sourceLower.indexOf(matched.toLowerCase());
      return {
        id: `u-${idx + 1}`,
        category: clampStr(rec.g, 60, 'Wording'),
        phrase: originalRequest.slice(start, start + matched.length),
        issue: clampStr(rec.i, 500),
      };
    })
    .filter((x): x is { id: string; category: string; phrase: string; issue: string } => Boolean(x && x.issue));

  const missingRaw = Array.isArray(raw.m) ? raw.m : [];
  const missing = missingRaw
    .slice(0, 30)
    .map((item, idx) => {
      const rec = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      const label = clampStr(rec.k, 140);
      const explanation = clampStr(rec.e, 500);
      if (!label || !explanation) return null;
      return {
        id: `m-${idx + 1}`,
        category: clampStr(rec.g, 60, 'Missing detail'),
        item: label,
        explanation,
      };
    })
    .filter((x): x is { id: string; category: string; item: string; explanation: string } => Boolean(x));

  const questionsRaw = Array.isArray(raw.qs) ? raw.qs : [];
  const questions = questionsRaw
    .slice(0, 30)
    .map((item, idx) => {
      const rec = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      const q = clampStr(rec.q, 400);
      if (!q) return null;
      return {
        id: `q-${idx + 1}`,
        priority: rec.p === 'high' ? ('high' as const) : ('medium' as const),
        relatedTo: clampStr(rec.r, 80, 'Clarification'),
        question: q,
        reason: '',
      };
    })
    .filter(
      (
        x
      ): x is { id: string; priority: 'high' | 'medium'; relatedTo: string; question: string; reason: string } =>
        Boolean(x)
    );

  const briefRaw = (raw.b && typeof raw.b === 'object' ? raw.b : {}) as Record<string, unknown>;
  const deliverablesRaw = Array.isArray(briefRaw.dv) ? briefRaw.dv : [];
  const deliverables = deliverablesRaw
    .slice(0, 40)
    .map((entry, idx) => {
      const text = clampStr(entry, 240);
      if (!text) return null;
      return { id: `d-${idx + 1}`, text, done: false };
    })
    .filter((x): x is { id: string; text: string; done: boolean } => Boolean(x));

  const confirmedScope =
    confirmed.length > 0
      ? confirmed.map((c) => `- ${c.detail} (quoted: "${c.quote}")`).join('\n').slice(0, 4000)
      : 'To be confirmed';
  const openQuestions =
    questions.length > 0
      ? questions.map((q, i) => `${i + 1}. ${q.question}`).join('\n').slice(0, 4000)
      : 'To be confirmed';

  return {
    title: clampStr(raw.t, 140, 'Untitled project request'),
    originalRequest,
    analysisMode: 'gemini' as const,
    confirmed,
    unclear,
    missing,
    questions,
    brief: {
      objective: clampStr(briefRaw.o, 2000, 'To be confirmed'),
      confirmedScope,
      deliverables: deliverables.length > 0 ? deliverables : [{ id: 'd-1', text: 'To be confirmed', done: false }],
      timeline: clampStr(briefRaw.tl, 1000, 'To be confirmed'),
      clientResponsibilities: clampStr(briefRaw.cr, 2000, 'To be confirmed'),
      freelancerResponsibilities: clampStr(briefRaw.fr, 2000, 'To be confirmed'),
      constraints: clampStr(briefRaw.cn, 2000, 'To be confirmed'),
      openQuestions,
      definitionOfDone: clampStr(briefRaw.dd, 2000, 'To be confirmed'),
    },
  };
}

function getErrorText(err: unknown): string {
  if (!err || typeof err !== 'object') return String(err);
  const rec = err as { message?: unknown; body?: unknown };
  const msg = typeof rec.message === 'string' ? rec.message : String(err);
  const body = typeof rec.body === 'string' ? rec.body : '';
  return body ? `${msg}\n${body}` : msg;
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${Math.round(ms / 1000)}s.`));
    }, ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

async function analyzeWithModelStream(
  model: string,
  requestText: string,
  onStage?: (stage: string) => void
) {
  const ai = getAiClient();
  const stream = await withTimeout(
    ai.interactions.create({
      model,
      system_instruction: SYSTEM_INSTRUCTION,
      input: requestText,
      store: false,
      stream: true,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: ULTRA_COMPACT_SCHEMA,
      },
      generation_config: {
        thinking_level: 'minimal',
      },
    }),
    GEMINI_TIMEOUT_MS,
    'Gemini request'
  );

  let buffer = '';
  let notifiedReading = false;
  let notifiedDrafting = false;
  let notifiedBrief = false;

  const deadline = Date.now() + GEMINI_TIMEOUT_MS;
  for await (const event of stream) {
    if (Date.now() > deadline) {
      throw new Error('Gemini stream timed out.');
    }
    if (event.event_type === 'step.delta' && event.delta.type === 'text' && event.delta.text) {
      buffer += event.delta.text;
      if (!notifiedReading) {
        notifiedReading = true;
        onStage?.('Classifying confirmed, unclear, and missing details…');
      }
      if (!notifiedDrafting && buffer.includes('"qs"')) {
        notifiedDrafting = true;
        onStage?.('Drafting client clarification questions…');
      }
      if (!notifiedBrief && buffer.includes('"b"')) {
        notifiedBrief = true;
        onStage?.('Building your editable project brief…');
      }
    }
  }

  const outputText = buffer.trim();
  if (!outputText) {
    throw new Error('Empty response received from analysis service.');
  }
  const parsed = JSON.parse(outputText) as Record<string, unknown>;
  return sanitizeCompactAnalysis(parsed, requestText);
}

async function analyzeWithRetry(
  requestText: string,
  onStage?: (stage: string) => void
) {
  const cacheKey = requestText.toLowerCase().replace(/\s+/g, ' ');
  const cached = getCachedAnalysis(cacheKey);
  if (cached) {
    return { ...cached, originalRequest: requestText };
  }

  const models = ['gemini-3.5-flash-lite', 'gemini-3.6-flash'];
  let lastError: unknown;

  for (let i = 0; i < models.length; i++) {
    try {
      const result = await analyzeWithModelStream(models[i], requestText, onStage);
      setCachedAnalysis(cacheKey, result);
      return result;
    } catch (err) {
      lastError = err;
      const msg = getErrorText(err);
      const isKeyError =
        msg.includes('API_KEY_INVALID') ||
        msg.includes('PERMISSION_DENIED') ||
        msg.includes('API key not valid') ||
        msg.includes('403');
      if (isKeyError) break;
    }
  }
  throw lastError;
}

function validateAnalyzeRequest(body: unknown): { ok: true; text: string } | { ok: false; status: number; error: string } {
  const rawText = (body && typeof body === 'object' ? (body as { requestText?: unknown }).requestText : undefined);
  if (typeof rawText !== 'string') {
    return { ok: false, status: 400, error: 'Please paste a project request as text.' };
  }
  const requestText = rawText.trim();
  if (requestText.length < 5) {
    return { ok: false, status: 400, error: 'Please enter a slightly longer project request (at least 5 characters) before reviewing.' };
  }
  if (requestText.length > 10000) {
    return { ok: false, status: 400, error: 'Project request is too long. Please keep it under 10,000 characters.' };
  }
  if (!getGeminiApiKey()) {
    return {
      ok: false,
      status: 503,
      error: 'Live review is temporarily unavailable because GEMINI_API_KEY is not configured in .env.',
    };
  }
  return { ok: true, text: requestText };
}

function mapAnalyzeError(err: unknown): { status: number; error: string; code: string } {
  const msg = getErrorText(err);
  if (
    msg.includes('API_KEY_INVALID') ||
    msg.includes('API key not valid') ||
    msg.includes('PERMISSION_DENIED') ||
    msg.includes('403')
  ) {
    return {
      status: 502,
      error: 'Could not authenticate with Gemini. Please set a valid GEMINI_API_KEY in .env.',
      code: 'KEY_INVALID',
    };
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
    return {
      status: 429,
      error: 'The review service reached its rate limit. Please wait a moment and try again.',
      code: 'RATE_LIMITED',
    };
  }
  if (msg.toLowerCase().includes('timed out')) {
    return {
      status: 504,
      error: 'The review request timed out. Please try again in a moment.',
      code: 'TIMEOUT',
    };
  }
  return {
    status: 500,
    error: 'Something went wrong while reviewing your request. Please try again in a moment.',
    code: 'ANALYSIS_FAILED',
  };
}

function sanitizeBriefInput(body: unknown, includeOriginal: boolean) {
  const rec = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const briefRec = (rec.brief && typeof rec.brief === 'object' ? rec.brief : {}) as Record<string, unknown>;

  const confirmed = (Array.isArray(rec.confirmed) ? rec.confirmed : []).slice(0, 30).map((item, idx) => {
    const r = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    return {
      id: clampStr(r.id, 60, `c-${idx + 1}`),
      category: clampStr(r.category, 60, 'Scope'),
      detail: clampStr(r.detail, 400),
      quote: clampStr(r.quote, 260),
    };
  });

  const unclear = (Array.isArray(rec.unclear) ? rec.unclear : []).slice(0, 30).map((item, idx) => {
    const r = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    return {
      id: clampStr(r.id, 60, `u-${idx + 1}`),
      category: clampStr(r.category, 60, 'Wording'),
      phrase: clampStr(r.phrase, 160),
      issue: clampStr(r.issue, 500),
    };
  });

  const missing = (Array.isArray(rec.missing) ? rec.missing : []).slice(0, 30).map((item, idx) => {
    const r = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    return {
      id: clampStr(r.id, 60, `m-${idx + 1}`),
      category: clampStr(r.category, 60, 'Missing detail'),
      item: clampStr(r.item, 140),
      explanation: clampStr(r.explanation, 500),
    };
  });

  const questions = (Array.isArray(rec.questions) ? rec.questions : []).slice(0, 30).map((item, idx) => {
    const r = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    return {
      id: clampStr(r.id, 60, `q-${idx + 1}`),
      priority: r.priority === 'high' ? 'high' : 'medium',
      relatedTo: clampStr(r.relatedTo, 80, 'Clarification'),
      question: clampStr(r.question, 400),
      reason: clampStr(r.reason, 300),
    };
  });

  const deliverables = (Array.isArray(briefRec.deliverables) ? briefRec.deliverables : [])
    .slice(0, 40)
    .map((item, idx) => {
      const r = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      return {
        id: clampStr(r.id, 60, `d-${idx + 1}`),
        text: clampStr(r.text, 240, 'To be confirmed'),
        done: Boolean(r.done),
      };
    });

  const base = {
    title: clampStr(rec.title, 140, 'Untitled brief') || 'Untitled brief',
    confirmed,
    unclear,
    missing,
    questions,
    brief: {
      objective: clampStr(briefRec.objective, 2000, 'To be confirmed'),
      confirmedScope: clampStr(briefRec.confirmedScope, 4000, 'To be confirmed'),
      deliverables,
      timeline: clampStr(briefRec.timeline, 1000, 'To be confirmed'),
      clientResponsibilities: clampStr(briefRec.clientResponsibilities, 2000, 'To be confirmed'),
      freelancerResponsibilities: clampStr(briefRec.freelancerResponsibilities, 2000, 'To be confirmed'),
      constraints: clampStr(briefRec.constraints, 2000, 'To be confirmed'),
      openQuestions: clampStr(briefRec.openQuestions, 4000, 'To be confirmed'),
      definitionOfDone: clampStr(briefRec.definitionOfDone, 2000, 'To be confirmed'),
    },
  };

  if (!includeOriginal) {
    return base;
  }

  return {
    ...base,
    originalRequest: clampStr(rec.originalRequest, 12000),
    analysisMode: rec.analysisMode === 'example' ? ('example' as const) : ('gemini' as const),
  };
}

function getAllowedCorsOrigin(reqOrigin: string | undefined): string | null {
  if (!reqOrigin) return null;
  try {
    const allowed = new URL(getAppBaseUrl()).origin;
    if (reqOrigin === allowed) return reqOrigin;
    if (!isProduction) {
      const parsed = new URL(reqOrigin);
      if (
        (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') &&
        parsed.protocol === 'http:'
      ) {
        return reqOrigin;
      }
    }
    return null;
  } catch {
    return null;
  }
}

async function startServer() {
  const dbOk = verifyDatabaseConnection();
  if (!dbOk) {
    throw new Error('Failed to verify SQLite database connection.');
  }

  const app = express();
  app.disable('x-powered-by');
  if (isProduction) {
    app.set('trust proxy', 1);
  }
  app.use(express.json({ limit: '1mb' }));

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Frame-Options', 'DENY');

    const origin = req.headers.origin;
    const allowedOrigin = getAllowedCorsOrigin(origin);
    if (allowedOrigin) {
      res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
      res.setHeader('Vary', 'Origin');
    }

    if (req.method === 'OPTIONS') {
      res.status(allowedOrigin ? 204 : 403).end();
      return;
    }

    next();
  });

  app.use(attachAuthUser);

  app.get('/api/health', (_req, res) => {
    const google = getGoogleOAuthConfig();
    res.json({
      ok: true,
      database: verifyDatabaseConnection() ? 'ok' : 'error',
      aiConfigured: Boolean(getGeminiApiKey()),
      googleAuthConfigured: google.enabled && google.isRedirectAllowed,
    });
  });

  app.use('/api/auth', createAuthRouter());

  // Protected briefs CRUD routes
  app.get('/api/briefs', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const rows = listBriefsByOwner(req.authUser!.id, 50);
      res.json({ briefs: rows });
    } catch (err) {
      console.error('List briefs error:', err instanceof Error ? err.message : String(err));
      res.status(500).json({ error: 'Could not load your saved briefs.' });
    }
  });

  app.post('/api/briefs', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const payload = sanitizeBriefInput(req.body, true) as ReturnType<typeof sanitizeBriefInput> & {
        originalRequest: string;
        analysisMode: 'gemini' | 'example';
      };
      if (!payload.originalRequest) {
        res.status(400).json({ error: 'Original request text is required to save a brief.' });
        return;
      }
      const created = createBriefRecord(req.authUser!.id, payload);
      res.status(201).json({ brief: created });
    } catch (err) {
      console.error('Create brief error:', err instanceof Error ? err.message : String(err));
      res.status(500).json({ error: 'Could not save this brief.' });
    }
  });

  app.put('/api/briefs/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const briefId = String(req.params.id || '').trim();
      if (!briefId || briefId.length > 100) {
        res.status(400).json({ error: 'Invalid brief ID.' });
        return;
      }
      const payload = sanitizeBriefInput(req.body, false);
      const updated = updateBriefRecord(briefId, req.authUser!.id, payload);
      if (!updated) {
        res.status(404).json({ error: 'Brief not found.' });
        return;
      }
      res.json({ brief: updated });
    } catch (err) {
      console.error('Update brief error:', err instanceof Error ? err.message : String(err));
      res.status(500).json({ error: 'Could not update this brief.' });
    }
  });

  app.delete('/api/briefs/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const briefId = String(req.params.id || '').trim();
      if (!briefId || briefId.length > 100) {
        res.status(400).json({ error: 'Invalid brief ID.' });
        return;
      }
      const deleted = deleteBriefRecord(briefId, req.authUser!.id);
      if (!deleted) {
        res.status(404).json({ error: 'Brief not found.' });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      console.error('Delete brief error:', err instanceof Error ? err.message : String(err));
      res.status(500).json({ error: 'Could not delete this brief.' });
    }
  });

  // Protected Gemini analysis routes
  app.post('/api/analyze', requireAuth, async (req: AuthenticatedRequest, res) => {
    const valid = validateAnalyzeRequest(req.body);
    if (!valid.ok) {
      res.status(valid.status).json({ error: valid.error });
      return;
    }

    try {
      const result = await analyzeWithRetry(valid.text);
      res.json(result);
    } catch (err) {
      const reqId = crypto.randomUUID().slice(0, 8);
      console.error(`Analyze error [${reqId}]:`, err instanceof Error ? err.message : String(err));
      const mapped = mapAnalyzeError(err);
      res.status(mapped.status).json({ error: mapped.error, code: mapped.code });
    }
  });

  app.post('/api/analyze/stream', requireAuth, async (req: AuthenticatedRequest, res) => {
    const valid = validateAnalyzeRequest(req.body);
    if (!valid.ok) {
      res.status(valid.status).json({ error: valid.error });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const sendEvent = (event: string, data: unknown) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    try {
      sendEvent('stage', { message: 'Reading client request…' });
      const result = await analyzeWithRetry(valid.text, (message) => {
        sendEvent('stage', { message });
      });
      sendEvent('result', result);
      res.end();
    } catch (err) {
      const reqId = crypto.randomUUID().slice(0, 8);
      console.error(`Analyze stream error [${reqId}]:`, err instanceof Error ? err.message : String(err));
      const mapped = mapAnalyzeError(err);
      sendEvent('error', { error: mapped.error, code: mapped.code });
      res.end();
    }
  });

  const httpServer = http.createServer(app);

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, ws: { server: httpServer } },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Not found' });
        return;
      }
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  httpServer.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`Port ${PORT} is already in use. Stop the existing server on port ${PORT} (or set a different PORT in .env) and run npm run dev again.`);
      process.exit(1);
    }
    console.error('Server failed to listen:', err.message);
    process.exit(1);
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`BriefReady server listening on http://localhost:${PORT} (${isProduction ? 'production' : 'development'})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
