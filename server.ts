import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import express from 'express';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import {
  getDb,
  getDocumentTable,
  newId,
  parseDocumentRow,
  type DbDocumentRow,
  type DbUserRow,
} from './server/db.ts';
import {
  clearSessionCookie,
  getAuthenticatedUser,
  hashPassword,
  requireAdmin,
  requireAuth,
  setSessionCookie,
  signSessionToken,
  verifyPassword,
  type AuthenticatedRequest,
} from './server/auth.ts';
import { createRateLimiter } from './server/middleware.ts';
import { extractResumeText, runDeterministicAtsAnalysis, validateAndDetectFileType } from './server/ats.ts';
import {
  GeminiServiceError,
  analyzeJobRequirements,
  generateCVContent,
  generateResumeContent,
  improveSectionText,
} from './server/gemini.ts';
import { generateDocumentPdf } from './server/pdf.ts';
import {
  deletePrivateObject,
  generateSecureStorageKey,
  getPrivateObject,
  getStorageConfigStatus,
  putPrivateObject,
} from './server/storage.ts';
import {
  createRazorpayOrder,
  fetchRazorpayPayment,
  getRazorpayCredentials,
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
} from './server/payments.ts';
import {
  DEFAULT_CV_ORDER,
  DEFAULT_RESUME_ORDER,
  JobInfoSchema,
  type CVContent,
  type DocumentStyleConfig,
  type DocumentType,
  type ResumeContent,
} from './shared/types.ts';

const PORT = 3000;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

const handleResumeUpload: express.RequestHandler = (req, res, next) => {
  upload.single('resumeFile')(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(400).json({ error: 'File exceeds the 5 MB maximum upload limit.' });
        return;
      }
      res.status(400).json({ error: `Upload error: ${err.message}` });
      return;
    }
    const message = err instanceof Error ? err.message : 'Unable to process uploaded file.';
    res.status(400).json({ error: message });
  });
};

const authLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, maxRequests: 30, keyPrefix: 'auth' });
const atsLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, maxRequests: 15, keyPrefix: 'ats' });
const aiLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, maxRequests: 30, keyPrefix: 'ai' });

const RegisterSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
  email: z.string().trim().email('Valid email is required').max(160),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
});

const LoginSchema = z.object({
  email: z.string().trim().email().max(160),
  password: z.string().min(1).max(128),
});

const AdminClaimSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(160),
  password: z.string().min(10, 'Admin password must be at least 10 characters').max(128),
});

function getAppOrigin(req: express.Request): string {
  if (process.env.APP_URL?.trim()) {
    return process.env.APP_URL.trim().replace(/\/+$/, '');
  }
  const proto = (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0] || req.protocol || 'https';
  const host = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host || `localhost:${PORT}`;
  return `${proto}://${host}`;
}

async function startServer() {
  // Initialize DB tables & system seed config
  getDb();

  const app = express();
  app.set('trust proxy', 1);

  // Baseline security headers (no X-Frame-Options so AI Studio preview iframe works)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Raw body route for Razorpay Webhook BEFORE express.json()
  app.post(
    '/api/payments/webhook',
    express.raw({ type: 'application/json', limit: '512kb' }),
    async (req, res) => {
      try {
        const signature = req.headers['x-razorpay-signature'] as string | undefined;
        const eventIdHeader = req.headers['x-razorpay-event-id'] as string | undefined;
        if (!signature || !(req.body instanceof Buffer)) {
          res.status(400).json({ error: 'Invalid webhook payload or missing signature.' });
          return;
        }
        if (!verifyRazorpayWebhookSignature(req.body, signature)) {
          res.status(401).json({ error: 'Invalid Razorpay webhook signature.' });
          return;
        }

        const payload = JSON.parse(req.body.toString('utf8')) as {
          event: string;
          payload?: {
            payment?: {
              entity?: {
                id: string;
                order_id: string;
                amount: number;
                currency: string;
                status: string;
                error_description?: string | null;
              };
            };
          };
        };

        const eventId =
          eventIdHeader ||
          crypto.createHash('sha256').update(req.body).digest('hex');

        const db = getDb();
        const existingEvent = db
          .prepare('SELECT id FROM webhook_events WHERE event_id = ?')
          .get(eventId);
        if (existingEvent) {
          res.json({ status: 'already_processed' });
          return;
        }

        const paymentEntity = payload.payload?.payment?.entity;
        const now = new Date().toISOString();

        db.exec('BEGIN IMMEDIATE');
        try {
          db.prepare(
            'INSERT INTO webhook_events (id, event_id, event_type, payload_json, processed_at) VALUES (?, ?, ?, ?, ?)',
          ).run(newId('whe'), eventId, payload.event, req.body.toString('utf8'), now);

          if (paymentEntity?.order_id) {
            const paymentRow = db
              .prepare('SELECT id, purchase_id, user_id, amount_paise, currency FROM payments WHERE razorpay_order_id = ?')
              .get(paymentEntity.order_id) as
              | { id: string; purchase_id: string; user_id: string; amount_paise: number; currency: string }
              | undefined;

            if (paymentRow) {
              if (payload.event === 'payment.captured' || payload.event === 'order.paid') {
                if (
                  paymentEntity.amount === paymentRow.amount_paise &&
                  paymentEntity.currency === paymentRow.currency
                ) {
                  db.prepare(
                    'UPDATE payments SET status = ?, razorpay_payment_id = COALESCE(razorpay_payment_id, ?), verified_at = ?, updated_at = ? WHERE id = ?',
                  ).run('PAID', paymentEntity.id, now, now, paymentRow.id);

                  db.prepare(
                    'UPDATE document_purchases SET status = ?, updated_at = ? WHERE id = ?',
                  ).run('PAID', now, paymentRow.purchase_id);

                  const purchase = db
                    .prepare('SELECT document_type, document_id FROM document_purchases WHERE id = ?')
                    .get(paymentRow.purchase_id) as { document_type: DocumentType; document_id: string } | undefined;

                  if (purchase) {
                    const table = getDocumentTable(purchase.document_type);
                    db.prepare(`UPDATE ${table} SET payment_status = ?, updated_at = ? WHERE id = ?`).run(
                      'PAID',
                      now,
                      purchase.document_id,
                    );
                  }
                }
              } else if (payload.event === 'payment.failed') {
                db.prepare(
                  'UPDATE payments SET status = ?, failure_reason = ?, updated_at = ? WHERE id = ? AND status != ?',
                ).run('FAILED', paymentEntity.error_description || 'Payment failed', now, paymentRow.id, 'PAID');
              }
            }
          }
          db.exec('COMMIT');
        } catch (err) {
          db.exec('ROLLBACK');
          throw err;
        }

        res.json({ status: 'ok' });
      } catch (err) {
        console.error('Webhook processing error:', err);
        res.status(500).json({ error: 'Webhook processing failed.' });
      }
    },
  );

  app.use(express.json({ limit: '2mb' }));

  // --- HEALTH & CONFIG STATUS ---
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, storage: getStorageConfigStatus().mode });
  });

  // --- AUTHENTICATION ROUTES ---
  app.get('/api/auth/providers', (_req, res) => {
    const db = getDb();
    const adminRow = db.prepare("SELECT id FROM users WHERE role = 'ADMIN' LIMIT 1").get();
    const googleConfigured = Boolean(
      process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim(),
    );
    const adminEmailConfigured = process.env.ADMIN_EMAIL?.trim() || null;

    res.json({
      googleEnabled: googleConfigured,
      adminClaimRequired: !adminRow,
      adminEmailHint: adminEmailConfigured
        ? adminEmailConfigured.replace(/^(.)(.*)(@.*)$/, (_, a, b, c) => `${a}${'*'.repeat(Math.min(4, b.length))}${c}`)
        : null,
    });
  });

  app.get('/api/auth/me', (req, res) => {
    const user = getAuthenticatedUser(req);
    if (!user) {
      res.json({ user: null });
      return;
    }
    res.json({ user });
  });

  app.post('/api/auth/register', authLimiter, (req, res) => {
    try {
      const parsed = RegisterSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration input.' });
        return;
      }

      const email = parsed.data.email.toLowerCase();
      const db = getDb();
      const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
      if (existing) {
        res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
        return;
      }

      const now = new Date().toISOString();
      const userId = newId('usr');
      const passwordHash = hashPassword(parsed.data.password);

      db.prepare(
        'INSERT INTO users (id, email, name, password_hash, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      ).run(userId, email, parsed.data.name, passwordHash, 'USER', now, now);

      const token = signSessionToken(userId, 'USER');
      setSessionCookie(res, token);

      res.status(201).json({
        token,
        user: { id: userId, email, name: parsed.data.name, role: 'USER', createdAt: now },
      });
    } catch (err) {
      console.error('Register error:', err);
      res.status(500).json({ error: 'Unable to complete registration right now.' });
    }
  });

  app.post('/api/auth/login', authLimiter, (req, res) => {
    try {
      const parsed = LoginSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Please provide a valid email and password.' });
        return;
      }

      const email = parsed.data.email.toLowerCase();
      const db = getDb();
      const userRow = db
        .prepare('SELECT id, email, name, password_hash, role, created_at FROM users WHERE email = ?')
        .get(email) as DbUserRow | undefined;

      if (!userRow || !userRow.password_hash || !verifyPassword(parsed.data.password, userRow.password_hash)) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      const token = signSessionToken(userRow.id, userRow.role);
      setSessionCookie(res, token);

      res.json({
        token,
        user: {
          id: userRow.id,
          email: userRow.email,
          name: userRow.name,
          role: userRow.role,
          createdAt: userRow.created_at,
        },
      });
    } catch (err) {
      console.error('Login error:', err);
      res.status(500).json({ error: 'Login failed. Please try again.' });
    }
  });

  app.post('/api/auth/admin-login', authLimiter, (req, res) => {
    try {
      const parsed = LoginSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Please provide a valid administrator email and password.' });
        return;
      }

      const email = parsed.data.email.toLowerCase();
      const db = getDb();
      const userRow = db
        .prepare('SELECT id, email, name, password_hash, role, created_at FROM users WHERE email = ?')
        .get(email) as DbUserRow | undefined;

      if (!userRow || !userRow.password_hash || !verifyPassword(parsed.data.password, userRow.password_hash)) {
        res.status(401).json({ error: 'Invalid administrator email or password.' });
        return;
      }

      if (userRow.role !== 'ADMIN') {
        res.status(403).json({
          error: 'Access denied. This portal is restricted to authorized administrator accounts.',
        });
        return;
      }

      const token = signSessionToken(userRow.id, userRow.role);
      setSessionCookie(res, token);

      res.json({
        token,
        user: {
          id: userRow.id,
          email: userRow.email,
          name: userRow.name,
          role: userRow.role,
          createdAt: userRow.created_at,
        },
      });
    } catch (err) {
      console.error('Admin login error:', err);
      res.status(500).json({ error: 'Administrator sign-in failed. Please try again.' });
    }
  });

  app.post('/api/auth/admin-claim', authLimiter, (req, res) => {
    try {
      const parsed = AdminClaimSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid admin setup input.' });
        return;
      }

      const configuredAdminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
      const requestedEmail = parsed.data.email.toLowerCase();
      if (configuredAdminEmail && requestedEmail !== configuredAdminEmail) {
        res.status(403).json({ error: 'Email does not match the configured ADMIN_EMAIL.' });
        return;
      }

      const db = getDb();
      db.exec('BEGIN IMMEDIATE');
      try {
        const existingAdmin = db.prepare("SELECT id FROM users WHERE role = 'ADMIN' LIMIT 1").get();
        if (existingAdmin) {
          db.exec('ROLLBACK');
          res.status(403).json({ error: 'An administrator account has already been claimed.' });
          return;
        }

        const now = new Date().toISOString();
        const passwordHash = hashPassword(parsed.data.password);
        const existingUser = db
          .prepare('SELECT id FROM users WHERE email = ?')
          .get(requestedEmail) as { id: string } | undefined;

        let adminId: string;
        if (existingUser) {
          adminId = existingUser.id;
          db.prepare('UPDATE users SET name = ?, password_hash = ?, role = ?, updated_at = ? WHERE id = ?').run(
            parsed.data.name,
            passwordHash,
            'ADMIN',
            now,
            adminId,
          );
        } else {
          adminId = newId('usr');
          db.prepare(
            'INSERT INTO users (id, email, name, password_hash, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
          ).run(adminId, requestedEmail, parsed.data.name, passwordHash, 'ADMIN', now, now);
        }
        db.exec('COMMIT');

        const token = signSessionToken(adminId, 'ADMIN');
        setSessionCookie(res, token);

        res.status(201).json({
          token,
          user: { id: adminId, email: requestedEmail, name: parsed.data.name, role: 'ADMIN', createdAt: now },
        });
      } catch (innerErr) {
        db.exec('ROLLBACK');
        throw innerErr;
      }
    } catch (err) {
      console.error('Admin claim error:', err);
      res.status(500).json({ error: 'Failed to claim administrator account.' });
    }
  });

  app.post('/api/auth/logout', (_req, res) => {
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  // Google OAuth 2.0 flow (active when GOOGLE_CLIENT_ID & GOOGLE_CLIENT_SECRET are configured)
  app.get('/api/auth/google', (req, res) => {
    const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
    if (!clientId || !clientSecret) {
      res.status(503).json({
        error: 'Google OAuth is not configured yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in environment settings.',
      });
      return;
    }
    const state = crypto.randomBytes(16).toString('hex');
    res.cookie('cairncv_oauth_state', state, {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      partitioned: true,
      maxAge: 600000,
    });
    const redirectUri = `${getAppOrigin(req)}/api/auth/google/callback`;
    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.searchParams.set('client_id', clientId);
    url.searchParams.set('redirect_uri', redirectUri);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', 'openid email profile');
    url.searchParams.set('state', state);
    res.redirect(url.toString());
  });

  app.get('/api/auth/google/callback', async (req, res) => {
    try {
      const code = req.query.code as string | undefined;
      const state = req.query.state as string | undefined;
      const cookieHeader = req.headers.cookie || '';
      const expectedState = cookieHeader
        .split(';')
        .map((s) => s.trim())
        .find((s) => s.startsWith('cairncv_oauth_state='))
        ?.split('=')[1];

      if (!code || !state || !expectedState || state !== expectedState) {
        res.status(400).send('Invalid OAuth state.');
        return;
      }

      const clientId = process.env.GOOGLE_CLIENT_ID!.trim();
      const clientSecret = process.env.GOOGLE_CLIENT_SECRET!.trim();
      const redirectUri = `${getAppOrigin(req)}/api/auth/google/callback`;

      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: redirectUri,
          grant_type: 'authorization_code',
        }),
      });
      const tokenData = (await tokenRes.json()) as { access_token?: string };
      if (!tokenData.access_token) {
        res.status(401).send('Google authentication failed.');
        return;
      }

      const profileRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      });
      const profile = (await profileRes.json()) as { id: string; email: string; name: string };
      if (!profile.email) {
        res.status(400).send('Google account did not return an email address.');
        return;
      }

      const email = profile.email.toLowerCase();
      const db = getDb();
      const now = new Date().toISOString();
      let userRow = db
        .prepare('SELECT id, role FROM users WHERE email = ? OR google_id = ?')
        .get(email, profile.id) as { id: string; role: 'USER' | 'ADMIN' } | undefined;

      if (!userRow) {
        const userId = newId('usr');
        const configuredAdmin = process.env.ADMIN_EMAIL?.trim().toLowerCase();
        const existingAdmin = db.prepare("SELECT id FROM users WHERE role = 'ADMIN' LIMIT 1").get();
        const role = configuredAdmin && configuredAdmin === email && !existingAdmin ? 'ADMIN' : 'USER';

        db.prepare(
          'INSERT INTO users (id, email, name, google_id, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        ).run(userId, email, profile.name || email.split('@')[0], profile.id, role, now, now);
        userRow = { id: userId, role };
      } else {
        db.prepare('UPDATE users SET google_id = COALESCE(google_id, ?), updated_at = ? WHERE id = ?').run(
          profile.id,
          now,
          userRow.id,
        );
      }

      const sessionToken = signSessionToken(userRow.id, userRow.role);
      setSessionCookie(res, sessionToken);
      res.redirect('/?view=dashboard');
    } catch (err) {
      console.error('Google OAuth callback error:', err);
      res.status(500).send('OAuth callback failed.');
    }
  });

  app.put('/api/auth/profile', requireAuth, (req: AuthenticatedRequest, res) => {
    const schema = z.object({ name: z.string().trim().min(2).max(100) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Name must be at least 2 characters.' });
      return;
    }
    const db = getDb();
    const now = new Date().toISOString();
    db.prepare('UPDATE users SET name = ?, updated_at = ? WHERE id = ?').run(
      parsed.data.name,
      now,
      req.authUser!.id,
    );
    res.json({ ok: true, name: parsed.data.name });
  });

  app.delete('/api/auth/account', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const userId = req.authUser!.id;
      const db = getDb();

      // Remove stored PDF objects belonging to this user
      const resumeKeys = db
        .prepare('SELECT pdf_storage_key FROM resumes WHERE user_id = ? AND pdf_storage_key IS NOT NULL')
        .all(userId) as { pdf_storage_key: string }[];
      const cvKeys = db
        .prepare('SELECT pdf_storage_key FROM cvs WHERE user_id = ? AND pdf_storage_key IS NOT NULL')
        .all(userId) as { pdf_storage_key: string }[];

      for (const row of [...resumeKeys, ...cvKeys]) {
        await deletePrivateObject(row.pdf_storage_key);
      }

      db.prepare('DELETE FROM users WHERE id = ?').run(userId);
      clearSessionCookie(res);
      res.json({ ok: true });
    } catch (err) {
      console.error('Account deletion error:', err);
      res.status(500).json({ error: 'Failed to delete account.' });
    }
  });

  // --- PUBLIC PRICING & TEMPLATES ---
  app.get('/api/pricing', (_req, res) => {
    const db = getDb();
    const rows = db
      .prepare('SELECT document_type, price_paise, currency, updated_at FROM pricing_configs')
      .all() as { document_type: DocumentType; price_paise: number; currency: string; updated_at: string }[];

    const razorpay = getRazorpayCredentials();
    res.json({
      pricing: rows.map((r) => ({
        documentType: r.document_type,
        pricePaise: r.price_paise,
        currency: r.currency,
        updatedAt: r.updated_at,
      })),
      razorpayConfigured: razorpay.configured,
      razorpayKeyId: razorpay.keyId,
    });
  });

  app.get('/api/templates', (_req, res) => {
    const db = getDb();
    const rows = db
      .prepare('SELECT * FROM resume_templates WHERE is_active = 1 ORDER BY sort_order ASC')
      .all() as {
      id: string;
      name: string;
      slug: string;
      category: string;
      supports_type: 'BOTH' | 'RESUME' | 'CV';
      description: string;
      is_ats_safe: number;
      is_active: number;
      sort_order: number;
    }[];

    res.json({
      templates: rows.map((t) => ({
        id: t.id,
        name: t.name,
        slug: t.slug,
        category: t.category,
        supportsType: t.supports_type,
        description: t.description,
        isAtsSafe: Boolean(t.is_ats_safe),
        isActive: Boolean(t.is_active),
        sortOrder: t.sort_order,
      })),
    });
  });

  // --- FREE ATS RESUME CHECKER (NO LOGIN REQUIRED) ---
  app.post('/api/ats/analyze', atsLimiter, handleResumeUpload, async (req, res) => {
    let tempBuffer: Buffer | null = req.file?.buffer ?? null;
    try {
      if (!req.file || !tempBuffer) {
        res.status(400).json({ error: 'Please upload a resume file in PDF or DOCX format.' });
        return;
      }

      const bodySchema = z.object({
        targetRole: z.string().trim().min(2, 'Target job title is required').max(120),
        jobDescription: z
          .string()
          .trim()
          .min(20, 'Please paste the job description (at least 20 characters)')
          .max(12000),
      });
      const parsed = bodySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid input.' });
        return;
      }

      const fileType = validateAndDetectFileType(tempBuffer, req.file.originalname);
      const resumeText = await extractResumeText(tempBuffer, fileType);

      // Immediately release uploaded file buffer (zero retention for anonymous uploads)
      tempBuffer = null;
      if (req.file) {
        req.file.buffer = Buffer.alloc(0);
      }

      const report = await runDeterministicAtsAnalysis({
        resumeText,
        targetRole: parsed.data.targetRole,
        jobDescription: parsed.data.jobDescription,
      });

      const user = getAuthenticatedUser(req);
      if (user) {
        const db = getDb();
        const analysisId = newId('ats');
        db.prepare(
          `INSERT INTO ats_analyses (
            id, user_id, target_role, overall_score, keyword_score, skills_score,
            experience_score, education_score, formatting_score, completeness_score,
            report_json, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).run(
          analysisId,
          user.id,
          report.targetRole,
          report.overallScore,
          report.breakdown.keywordMatch.score,
          report.breakdown.skillsMatch.score,
          report.breakdown.relevantExperience.score,
          report.breakdown.educationQualifications.score,
          report.breakdown.formattingReadability.score,
          report.breakdown.sectionsCompleteness.score,
          JSON.stringify(report),
          report.createdAt,
        );
        report.id = analysisId;
      }

      res.json({ report });
    } catch (err) {
      console.error('ATS analyze error:', err);
      if (err instanceof GeminiServiceError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      const message = err instanceof Error ? err.message : 'Unable to analyze resume.';
      res.status(400).json({ error: message });
    } finally {
      tempBuffer = null;
    }
  });

  // --- DOCUMENT GENERATION & EDITOR ROUTES (AUTH REQUIRED) ---
  app.post('/api/documents/generate', requireAuth, aiLimiter, async (req: AuthenticatedRequest, res) => {
    const wantsSse = Boolean(req.headers.accept?.includes('text/event-stream'));

    const GenerateBodySchema = z.object({
      experienceLevel: z.enum(['FRESHER', 'EXPERIENCED']),
      documentType: z.enum(['RESUME', 'CV']),
      jobInfo: JobInfoSchema,
      templateId: z.string().trim().min(2).max(80).optional(),
      title: z.string().trim().min(2).max(150).optional(),
      userData: z.object({
        personalInfo: z.object({
          fullName: z.string().trim().min(2, 'Full name is required').max(120),
          email: z.string().trim().email('A valid email address is required').max(160),
          phone: z.string().trim().max(40).optional().default(''),
          location: z.string().trim().max(120).optional().default(''),
          headline: z.string().trim().max(160).optional(),
          linkedin: z.string().trim().max(200).optional(),
          github: z.string().trim().max(200).optional(),
          portfolio: z.string().trim().max(200).optional(),
          orcid: z.string().trim().max(100).optional(),
          languages: z.array(z.string()).optional(),
        }),
      }).passthrough(),
    });

    const parsed = GenerateBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid document input.' });
      return;
    }

    const { experienceLevel, documentType, jobInfo, userData } = parsed.data;

    // Validate candidate provided actual factual details before invoking AI
    const hasSubstantiveResumeData = () => {
      const d = userData as unknown as ResumeContent;
      return Boolean(
        (d.skills?.technical?.length ?? 0) > 0 ||
          (d.skills?.soft?.length ?? 0) > 0 ||
          (d.education?.length ?? 0) > 0 ||
          (d.experience?.length ?? 0) > 0 ||
          (d.internships?.length ?? 0) > 0 ||
          (d.projects?.length ?? 0) > 0 ||
          (d.certifications?.length ?? 0) > 0 ||
          (d.achievements?.length ?? 0) > 0 ||
          (d.summary?.trim().length ?? 0) >= 15,
      );
    };

    const hasSubstantiveCVData = () => {
      const d = userData as unknown as CVContent;
      return Boolean(
        (d.additional?.skills?.length ?? 0) > 0 ||
          (d.education?.length ?? 0) > 0 ||
          (d.academicExperience?.length ?? 0) > 0 ||
          (d.employmentHistory?.length ?? 0) > 0 ||
          (d.research?.length ?? 0) > 0 ||
          (d.publications?.length ?? 0) > 0 ||
          (d.projects?.length ?? 0) > 0 ||
          (d.certifications?.length ?? 0) > 0 ||
          (d.awards?.length ?? 0) > 0 ||
          (d.professionalActivities?.length ?? 0) > 0 ||
          (d.profile?.trim().length ?? 0) >= 15,
      );
    };

    if (
      (documentType === 'RESUME' && !hasSubstantiveResumeData()) ||
      (documentType === 'CV' && !hasSubstantiveCVData())
    ) {
      res.status(400).json({
        error:
          'Please provide your skills, education, experience, or projects so Gemini can generate an accurate document without inventing information.',
      });
      return;
    }

    const emitSse = (event: string, data: Record<string, unknown>) => {
      if (!wantsSse) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    if (wantsSse) {
      res.status(200);
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();
    }

    try {
      const db = getDb();
      const userId = req.authUser!.id;
      const now = new Date().toISOString();

      // Stage 1: Validating & organizing candidate information
      emitSse('stage', { id: 'validating', status: 'active' });
      const defaultTemplateId =
        parsed.data.templateId ||
        (documentType === 'CV'
          ? 'tpl_academic_cv'
          : experienceLevel === 'FRESHER'
            ? 'tpl_fresher'
            : 'tpl_modern_professional');
      emitSse('stage', { id: 'validating', status: 'done' });

      // Stage 2: Analyzing target job role & description via Gemini
      emitSse('stage', { id: 'analyzing_job', status: 'active' });
      const jobAnalysis = await analyzeJobRequirements({
        jobTitle: jobInfo.jobTitle,
        industry: jobInfo.industry,
        jobDescription: jobInfo.jobDescription,
        requiredSkills: jobInfo.requiredSkills,
      });
      emitSse('stage', { id: 'analyzing_job', status: 'done' });

      // Stage 3: Matching relevant keywords against candidate facts
      emitSse('stage', { id: 'matching_keywords', status: 'active' });
      const keywordPool = Array.from(
        new Set([
          ...jobAnalysis.coreKeywords,
          ...jobAnalysis.technicalSkills,
          ...jobInfo.requiredSkills,
        ]),
      ).slice(0, 20);
      emitSse('stage', {
        id: 'matching_keywords',
        status: 'done',
        keywordCount: keywordPool.length,
      });

      // Stage 4: Writing role-tailored structured document content via Gemini
      emitSse('stage', { id: 'writing_content', status: 'active' });
      let finalContent: ResumeContent | CVContent;
      if (documentType === 'RESUME') {
        finalContent = await generateResumeContent({
          experienceLevel,
          jobInfo,
          jobAnalysis,
          draft: userData as unknown as ResumeContent,
        });
      } else {
        finalContent = await generateCVContent({
          experienceLevel,
          jobInfo,
          jobAnalysis,
          draft: userData as unknown as CVContent,
        });
      }
      emitSse('stage', { id: 'writing_content', status: 'done' });

      // Stage 5: Saving document atomically to SQLite database
      emitSse('stage', { id: 'saving_document', status: 'active' });
      const jobTargetId = newId('job');
      const styleConfig: DocumentStyleConfig = {
        fontFamily: documentType === 'CV' ? 'Source Serif 4' : 'Plus Jakarta Sans',
        fontSizePt: 10.5,
        lineHeight: 1.4,
        sectionSpacingPx: 16,
        accentColor: '#172554',
        sectionOrder: documentType === 'RESUME' ? DEFAULT_RESUME_ORDER : DEFAULT_CV_ORDER,
      };

      const docId = newId(documentType === 'RESUME' ? 'res' : 'cv');
      const title =
        parsed.data.title ||
        `${jobInfo.jobTitle} ${documentType === 'RESUME' ? 'Resume' : 'CV'}`;
      const table = getDocumentTable(documentType);

      db.exec('BEGIN IMMEDIATE');
      try {
        db.prepare(
          `INSERT INTO job_targets (
            id, user_id, job_title, industry, company_name, job_description,
            required_skills_json, experience_level, location, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).run(
          jobTargetId,
          userId,
          jobInfo.jobTitle,
          jobInfo.industry,
          jobInfo.companyName || null,
          jobInfo.jobDescription,
          JSON.stringify(jobInfo.requiredSkills),
          experienceLevel,
          jobInfo.location || null,
          now,
          now,
        );

        db.prepare(
          `INSERT INTO ${table} (
            id, user_id, job_target_id, template_id, title, target_role,
            experience_level, content_json, style_config_json, payment_status,
            pdf_storage_key, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'DRAFT', NULL, ?, ?)`,
        ).run(
          docId,
          userId,
          jobTargetId,
          defaultTemplateId,
          title,
          jobInfo.jobTitle,
          experienceLevel,
          JSON.stringify(finalContent),
          JSON.stringify(styleConfig),
          now,
          now,
        );
        db.exec('COMMIT');
      } catch (dbErr) {
        db.exec('ROLLBACK');
        throw dbErr;
      }

      emitSse('stage', { id: 'saving_document', status: 'done' });

      const documentPayload = {
        id: docId,
        userId,
        jobTargetId,
        templateId: defaultTemplateId,
        documentType,
        title,
        targetRole: jobInfo.jobTitle,
        experienceLevel,
        content: finalContent,
        styleConfig,
        paymentStatus: 'DRAFT' as const,
        createdAt: now,
        updatedAt: now,
      };

      if (wantsSse) {
        emitSse('complete', { document: documentPayload });
        res.end();
      } else {
        res.status(201).json({ document: documentPayload });
      }
    } catch (err) {
      console.error('Document generate error:', err);
      const statusCode = err instanceof GeminiServiceError ? err.statusCode : 500;
      const message =
        err instanceof Error ? err.message : 'Failed to generate document.';
      if (wantsSse) {
        emitSse('error', { error: message, statusCode });
        res.end();
      } else {
        res.status(statusCode).json({ error: message });
      }
    }
  });

  app.get('/api/documents', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const userId = req.authUser!.id;

    const resumes = db
      .prepare('SELECT * FROM resumes WHERE user_id = ? ORDER BY updated_at DESC')
      .all(userId) as unknown as DbDocumentRow[];
    const cvs = db
      .prepare('SELECT * FROM cvs WHERE user_id = ? ORDER BY updated_at DESC')
      .all(userId) as unknown as DbDocumentRow[];

    const combined = [
      ...resumes.map((r) => ({
        id: r.id,
        documentType: 'RESUME' as const,
        title: r.title,
        targetRole: r.target_role,
        experienceLevel: r.experience_level,
        templateId: r.template_id,
        paymentStatus: r.payment_status,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      })),
      ...cvs.map((c) => ({
        id: c.id,
        documentType: 'CV' as const,
        title: c.title,
        targetRole: c.target_role,
        experienceLevel: c.experience_level,
        templateId: c.template_id,
        paymentStatus: c.payment_status,
        createdAt: c.created_at,
        updatedAt: c.updated_at,
      })),
    ].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

    res.json({ documents: combined });
  });

  app.get('/api/documents/:type/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const docType = req.params.type.toUpperCase() as DocumentType;
    if (docType !== 'RESUME' && docType !== 'CV') {
      res.status(400).json({ error: 'Invalid document type.' });
      return;
    }

    const db = getDb();
    const table = getDocumentTable(docType);
    const row = db
      .prepare(`SELECT * FROM ${table} WHERE id = ?`)
      .get(req.params.id) as DbDocumentRow | undefined;

    if (!row || row.user_id !== req.authUser!.id) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }

    const parsed = parseDocumentRow(row, docType);
    // Never expose internal pdfStorageKey to client
    const { pdfStorageKey: _omitted, ...safeDoc } = parsed;
    res.json({ document: safeDoc });
  });

  app.put('/api/documents/:type/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const docType = req.params.type.toUpperCase() as DocumentType;
      if (docType !== 'RESUME' && docType !== 'CV') {
        res.status(400).json({ error: 'Invalid document type.' });
        return;
      }

      const db = getDb();
      const table = getDocumentTable(docType);
      const row = db
        .prepare(`SELECT * FROM ${table} WHERE id = ?`)
        .get(req.params.id) as DbDocumentRow | undefined;

      if (!row || row.user_id !== req.authUser!.id) {
        res.status(404).json({ error: 'Document not found.' });
        return;
      }

      const UpdateSchema = z.object({
        title: z.string().trim().min(2).max(150).optional(),
        templateId: z.string().trim().min(2).max(80).optional(),
        content: z.record(z.string(), z.unknown()).optional(),
        styleConfig: z.record(z.string(), z.unknown()).optional(),
      });
      const parsed = UpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid document update payload.' });
        return;
      }

      const nextTitle = parsed.data.title ?? row.title;
      const nextTemplate = parsed.data.templateId ?? row.template_id;
      const nextContent = parsed.data.content ?? JSON.parse(row.content_json);
      const nextStyle = parsed.data.styleConfig ?? JSON.parse(row.style_config_json);
      const now = new Date().toISOString();

      let nextPdfKey = row.pdf_storage_key;
      if (row.payment_status === 'PAID') {
        const pdfBuffer = await generateDocumentPdf({
          documentType: docType,
          templateId: nextTemplate,
          content: nextContent,
          styleConfig: nextStyle,
        });
        nextPdfKey = nextPdfKey || generateSecureStorageKey(req.authUser!.id, docType, row.id);
        await putPrivateObject(nextPdfKey, pdfBuffer);
      }

      db.prepare(
        `UPDATE ${table} SET title = ?, template_id = ?, content_json = ?, style_config_json = ?, pdf_storage_key = ?, updated_at = ? WHERE id = ? AND user_id = ?`,
      ).run(
        nextTitle,
        nextTemplate,
        JSON.stringify(nextContent),
        JSON.stringify(nextStyle),
        nextPdfKey,
        now,
        row.id,
        req.authUser!.id,
      );

      res.json({ ok: true, updatedAt: now });
    } catch (err) {
      console.error('Document update error:', err);
      res.status(500).json({ error: 'Failed to save document changes.' });
    }
  });

  app.post('/api/documents/:type/:id/improve-section', requireAuth, aiLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const docType = req.params.type.toUpperCase() as DocumentType;
      if (docType !== 'RESUME' && docType !== 'CV') {
        res.status(400).json({ error: 'Invalid document type.' });
        return;
      }

      const db = getDb();
      const table = getDocumentTable(docType);
      const row = db
        .prepare(`SELECT user_id, target_role FROM ${table} WHERE id = ?`)
        .get(req.params.id) as { user_id: string; target_role: string } | undefined;

      if (!row || row.user_id !== req.authUser!.id) {
        res.status(404).json({ error: 'Document not found.' });
        return;
      }

      const schema = z.object({
        sectionName: z.string().trim().min(2).max(80),
        currentText: z.string().trim().min(5).max(4000),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Please provide section text to polish.' });
        return;
      }

      const improvedText = await improveSectionText({
        documentType: docType,
        sectionName: parsed.data.sectionName,
        currentText: parsed.data.currentText,
        targetRole: row.target_role,
      });

      res.json({ improvedText });
    } catch (err) {
      console.error('Improve section error:', err);
      const statusCode = err instanceof GeminiServiceError ? err.statusCode : 500;
      const message = err instanceof Error ? err.message : 'Unable to polish section.';
      res.status(statusCode).json({ error: message });
    }
  });

  app.delete('/api/documents/:type/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
    const docType = req.params.type.toUpperCase() as DocumentType;
    if (docType !== 'RESUME' && docType !== 'CV') {
      res.status(400).json({ error: 'Invalid document type.' });
      return;
    }

    const db = getDb();
    const table = getDocumentTable(docType);
    const row = db
      .prepare(`SELECT id, user_id, payment_status, pdf_storage_key FROM ${table} WHERE id = ?`)
      .get(req.params.id) as { id: string; user_id: string; payment_status: string; pdf_storage_key: string | null } | undefined;

    if (!row || row.user_id !== req.authUser!.id) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }

    if (row.pdf_storage_key) {
      await deletePrivateObject(row.pdf_storage_key);
    }

    db.prepare(`DELETE FROM ${table} WHERE id = ? AND user_id = ?`).run(row.id, req.authUser!.id);
    res.json({ ok: true });
  });

  // Protected PDF download endpoint (verifies auth + ownership + PAID status)
  app.get('/api/documents/:type/:id/download', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const docType = req.params.type.toUpperCase() as DocumentType;
      if (docType !== 'RESUME' && docType !== 'CV') {
        res.status(400).json({ error: 'Invalid document type.' });
        return;
      }

      const db = getDb();
      const table = getDocumentTable(docType);
      const row = db
        .prepare(`SELECT * FROM ${table} WHERE id = ?`)
        .get(req.params.id) as DbDocumentRow | undefined;

      if (!row || row.user_id !== req.authUser!.id) {
        res.status(404).json({ error: 'Document not found.' });
        return;
      }

      if (row.payment_status !== 'PAID') {
        res.status(402).json({ error: 'Payment is required to download this PDF.' });
        return;
      }

      const purchase = db
        .prepare("SELECT id, status FROM document_purchases WHERE document_type = ? AND document_id = ? AND user_id = ? AND status = 'PAID'")
        .get(docType, row.id, req.authUser!.id) as { id: string; status: string } | undefined;

      if (!purchase) {
        res.status(402).json({ error: 'Verified purchase record not found.' });
        return;
      }

      let pdfBuffer: Buffer | null = null;
      if (row.pdf_storage_key) {
        pdfBuffer = await getPrivateObject(row.pdf_storage_key);
      }

      if (!pdfBuffer) {
        const parsedDoc = parseDocumentRow(row, docType);
        pdfBuffer = await generateDocumentPdf({
          documentType: docType,
          templateId: parsedDoc.templateId,
          content: parsedDoc.content,
          styleConfig: parsedDoc.styleConfig,
        });
        const newKey = generateSecureStorageKey(req.authUser!.id, docType, row.id);
        await putPrivateObject(newKey, pdfBuffer);
        db.prepare(`UPDATE ${table} SET pdf_storage_key = ? WHERE id = ?`).run(newKey, row.id);
      }

      const ip = (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim() || req.ip || null;
      const ua = req.headers['user-agent']?.slice(0, 200) || null;
      db.prepare(
        'INSERT INTO download_logs (id, user_id, purchase_id, document_type, document_id, ip_address, user_agent, downloaded_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      ).run(newId('dl'), req.authUser!.id, purchase.id, docType, row.id, ip, ua, new Date().toISOString());

      const safeFilename = row.title.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'document';
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}.pdf"`);
      res.setHeader('Cache-Control', 'no-store');
      res.send(pdfBuffer);
    } catch (err) {
      console.error('Download PDF error:', err);
      res.status(500).json({ error: 'Failed to download PDF.' });
    }
  });

  // --- RAZORPAY PAYMENT ROUTES ---
  app.post('/api/payments/create-order', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const schema = z.object({
        documentType: z.enum(['RESUME', 'CV']),
        documentId: z.string().trim().min(4),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid payment order request.' });
        return;
      }

      const { documentType, documentId } = parsed.data;
      const db = getDb();
      const table = getDocumentTable(documentType);
      const docRow = db
        .prepare(`SELECT id, user_id, title, payment_status FROM ${table} WHERE id = ?`)
        .get(documentId) as { id: string; user_id: string; title: string; payment_status: string } | undefined;

      if (!docRow || docRow.user_id !== req.authUser!.id) {
        res.status(404).json({ error: 'Document not found.' });
        return;
      }
      if (docRow.payment_status === 'PAID') {
        res.status(409).json({ error: 'This document has already been purchased.' });
        return;
      }

      const pricing = db
        .prepare('SELECT price_paise, currency FROM pricing_configs WHERE document_type = ?')
        .get(documentType) as { price_paise: number; currency: string } | undefined;

      if (!pricing) {
        res.status(500).json({ error: 'Pricing configuration missing.' });
        return;
      }

      const razorpayCreds = getRazorpayCredentials();
      if (!razorpayCreds.configured || !razorpayCreds.keyId) {
        res.status(503).json({
          error:
            'Razorpay gateway credentials (RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET) are not configured on the server yet.',
        });
        return;
      }

      const order = await createRazorpayOrder({
        amountPaise: pricing.price_paise,
        currency: pricing.currency,
        receipt: `${documentType}_${documentId}`.slice(0, 40),
        notes: {
          userId: req.authUser!.id,
          documentType,
          documentId,
        },
      });

      const now = new Date().toISOString();
      db.exec('BEGIN IMMEDIATE');
      try {
        const existingPurchase = db
          .prepare('SELECT id FROM document_purchases WHERE document_type = ? AND document_id = ?')
          .get(documentType, documentId) as { id: string } | undefined;

        const purchaseId = existingPurchase?.id ?? newId('pur');
        if (existingPurchase) {
          db.prepare(
            'UPDATE document_purchases SET amount_paise = ?, currency = ?, status = ?, updated_at = ? WHERE id = ?',
          ).run(pricing.price_paise, pricing.currency, 'PENDING', now, purchaseId);
        } else {
          db.prepare(
            'INSERT INTO document_purchases (id, user_id, document_type, document_id, amount_paise, currency, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
          ).run(purchaseId, req.authUser!.id, documentType, documentId, pricing.price_paise, pricing.currency, 'PENDING', now, now);
        }

        db.prepare(
          'INSERT INTO payments (id, purchase_id, user_id, razorpay_order_id, amount_paise, currency, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        ).run(
          newId('pay'),
          purchaseId,
          req.authUser!.id,
          order.id,
          pricing.price_paise,
          pricing.currency,
          'PENDING',
          now,
          now,
        );

        db.prepare(`UPDATE ${table} SET payment_status = ?, updated_at = ? WHERE id = ?`).run(
          'PENDING',
          now,
          documentId,
        );

        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }

      res.json({
        orderId: order.id,
        amountPaise: pricing.price_paise,
        currency: pricing.currency,
        keyId: razorpayCreds.keyId,
        documentTitle: docRow.title,
      });
    } catch (err) {
      console.error('Create order error:', err);
      const message = err instanceof Error ? err.message : 'Unable to initiate payment order.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/payments/verify', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const schema = z.object({
        razorpay_order_id: z.string().trim().min(5),
        razorpay_payment_id: z.string().trim().min(5),
        razorpay_signature: z.string().trim().min(10),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Incomplete Razorpay verification details.' });
        return;
      }

      const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = parsed.data;
      const db = getDb();

      const paymentRow = db
        .prepare('SELECT * FROM payments WHERE razorpay_order_id = ? AND user_id = ?')
        .get(razorpay_order_id, req.authUser!.id) as
        | {
            id: string;
            purchase_id: string;
            amount_paise: number;
            currency: string;
            status: string;
          }
        | undefined;

      if (!paymentRow) {
        res.status(404).json({ error: 'Payment order not found.' });
        return;
      }

      if (paymentRow.status === 'PAID') {
        res.json({ status: 'PAID', message: 'Payment already verified.' });
        return;
      }

      const sigValid = verifyRazorpayPaymentSignature({
        orderId: razorpay_order_id,
        paymentId: razorpay_payment_id,
        signature: razorpay_signature,
      });
      if (!sigValid) {
        db.prepare('UPDATE payments SET status = ?, failure_reason = ?, updated_at = ? WHERE id = ?').run(
          'FAILED',
          'Signature verification mismatch',
          new Date().toISOString(),
          paymentRow.id,
        );
        res.status(400).json({ error: 'Payment signature verification failed.' });
        return;
      }

      // Server-to-server check with Razorpay Payments API
      const rzpPayment = await fetchRazorpayPayment(razorpay_payment_id);
      if (
        rzpPayment.order_id !== razorpay_order_id ||
        rzpPayment.amount !== paymentRow.amount_paise ||
        rzpPayment.currency !== paymentRow.currency ||
        (rzpPayment.status !== 'captured' && rzpPayment.status !== 'authorized')
      ) {
        db.prepare('UPDATE payments SET status = ?, failure_reason = ?, updated_at = ? WHERE id = ?').run(
          'FAILED',
          `Payment validation mismatch (status: ${rzpPayment.status})`,
          new Date().toISOString(),
          paymentRow.id,
        );
        res.status(400).json({ error: 'Payment could not be confirmed with Razorpay.' });
        return;
      }

      const purchase = db
        .prepare('SELECT document_type, document_id FROM document_purchases WHERE id = ?')
        .get(paymentRow.purchase_id) as { document_type: DocumentType; document_id: string };

      const table = getDocumentTable(purchase.document_type);
      const docRow = db
        .prepare(`SELECT * FROM ${table} WHERE id = ?`)
        .get(purchase.document_id) as unknown as DbDocumentRow | undefined;
      if (!docRow) {
        res.status(404).json({ error: 'Purchased document record not found.' });
        return;
      }
      const parsedDoc = parseDocumentRow(docRow, purchase.document_type);

      // Generate final selectable-text PDF and store privately
      const pdfBuffer = await generateDocumentPdf({
        documentType: purchase.document_type,
        templateId: parsedDoc.templateId,
        content: parsedDoc.content,
        styleConfig: parsedDoc.styleConfig,
      });
      const storageKey = generateSecureStorageKey(req.authUser!.id, purchase.document_type, docRow.id);
      await putPrivateObject(storageKey, pdfBuffer);

      const now = new Date().toISOString();
      db.exec('BEGIN IMMEDIATE');
      try {
        db.prepare(
          'UPDATE payments SET razorpay_payment_id = ?, razorpay_signature = ?, status = ?, verified_at = ?, updated_at = ? WHERE id = ?',
        ).run(razorpay_payment_id, razorpay_signature, 'PAID', now, now, paymentRow.id);

        db.prepare('UPDATE document_purchases SET status = ?, updated_at = ? WHERE id = ?').run(
          'PAID',
          now,
          paymentRow.purchase_id,
        );

        db.prepare(
          `UPDATE ${table} SET payment_status = ?, pdf_storage_key = ?, updated_at = ? WHERE id = ?`,
        ).run('PAID', storageKey, now, docRow.id);

        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }

      res.json({
        status: 'PAID',
        documentType: purchase.document_type,
        documentId: docRow.id,
      });
    } catch (err) {
      console.error('Payment verify error:', err);
      res.status(500).json({ error: 'Payment verification failed.' });
    }
  });

  app.post('/api/payments/mark-status', requireAuth, (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      razorpay_order_id: z.string().trim().min(5),
      status: z.enum(['FAILED', 'CANCELLED']),
      reason: z.string().trim().max(240).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payment status payload.' });
      return;
    }

    const db = getDb();
    const now = new Date().toISOString();
    const paymentRow = db
      .prepare("SELECT id, purchase_id FROM payments WHERE razorpay_order_id = ? AND user_id = ? AND status != 'PAID'")
      .get(parsed.data.razorpay_order_id, req.authUser!.id) as { id: string; purchase_id: string } | undefined;

    if (!paymentRow) {
      res.json({ ok: true });
      return;
    }

    db.prepare('UPDATE payments SET status = ?, failure_reason = ?, updated_at = ? WHERE id = ?').run(
      parsed.data.status,
      parsed.data.reason || null,
      now,
      paymentRow.id,
    );
    db.prepare("UPDATE document_purchases SET status = ?, updated_at = ? WHERE id = ? AND status != 'PAID'").run(
      parsed.data.status,
      now,
      paymentRow.purchase_id,
    );

    const purchase = db
      .prepare('SELECT document_type, document_id FROM document_purchases WHERE id = ?')
      .get(paymentRow.purchase_id) as { document_type: DocumentType; document_id: string } | undefined;
    if (purchase) {
      const table = getDocumentTable(purchase.document_type);
      db.prepare(`UPDATE ${table} SET payment_status = ?, updated_at = ? WHERE id = ? AND payment_status != 'PAID'`).run(
        parsed.data.status,
        now,
        purchase.document_id,
      );
    }

    res.json({ ok: true });
  });

  // --- ADMIN PROTECTED ROUTES ---
  app.get('/api/admin/overview', requireAdmin, (_req, res) => {
    const db = getDb();
    const now = new Date();
    const todayPrefix = now.toISOString().slice(0, 10);
    const monthPrefix = now.toISOString().slice(0, 7);

    const paidPurchases = db
      .prepare(
        `SELECT dp.id, dp.document_type, dp.amount_paise, dp.updated_at
         FROM document_purchases dp
         WHERE dp.status = 'PAID'`,
      )
      .all() as { id: string; document_type: DocumentType; amount_paise: number; updated_at: string }[];

    let totalRevenuePaise = 0;
    let todayRevenuePaise = 0;
    let monthlyRevenuePaise = 0;
    let resumeSalesCount = 0;
    let cvSalesCount = 0;
    let resumeRevenuePaise = 0;
    let cvRevenuePaise = 0;

    const dailyMap = new Map<string, { date: string; revenueInr: number; resumeSales: number; cvSales: number }>();
    const monthlyMap = new Map<string, { month: string; revenueInr: number; count: number }>();

    for (const p of paidPurchases) {
      totalRevenuePaise += p.amount_paise;
      const day = p.updated_at.slice(0, 10);
      const month = p.updated_at.slice(0, 7);

      if (day === todayPrefix) todayRevenuePaise += p.amount_paise;
      if (month === monthPrefix) monthlyRevenuePaise += p.amount_paise;

      if (p.document_type === 'RESUME') {
        resumeSalesCount += 1;
        resumeRevenuePaise += p.amount_paise;
      } else {
        cvSalesCount += 1;
        cvRevenuePaise += p.amount_paise;
      }

      const dEntry = dailyMap.get(day) ?? { date: day, revenueInr: 0, resumeSales: 0, cvSales: 0 };
      dEntry.revenueInr += p.amount_paise / 100;
      if (p.document_type === 'RESUME') dEntry.resumeSales += 1;
      else dEntry.cvSales += 1;
      dailyMap.set(day, dEntry);

      const mEntry = monthlyMap.get(month) ?? { month, revenueInr: 0, count: 0 };
      mEntry.revenueInr += p.amount_paise / 100;
      mEntry.count += 1;
      monthlyMap.set(month, mEntry);
    }

    const totalUsers = (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c;
    const totalResumes = (db.prepare('SELECT COUNT(*) as c FROM resumes').get() as { c: number }).c;
    const totalCvs = (db.prepare('SELECT COUNT(*) as c FROM cvs').get() as { c: number }).c;
    const totalAtsChecks = (db.prepare('SELECT COUNT(*) as c FROM ats_analyses').get() as { c: number }).c;

    res.json({
      metrics: {
        totalRevenuePaise,
        todayRevenuePaise,
        monthlyRevenuePaise,
        successfulTransactions: paidPurchases.length,
        resumeSalesCount,
        cvSalesCount,
        resumeRevenuePaise,
        cvRevenuePaise,
        totalUsers,
        totalDocuments: totalResumes + totalCvs,
        totalAtsChecks,
      },
      dailySeries: Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date)).slice(-30),
      monthlySeries: Array.from(monthlyMap.values()).sort((a, b) => a.month.localeCompare(b.month)).slice(-12),
    });
  });

  app.get('/api/admin/users', requireAdmin, (_req, res) => {
    const db = getDb();
    const users = db
      .prepare(
        `SELECT u.id, u.email, u.name, u.role, u.created_at,
         (SELECT COUNT(*) FROM resumes r WHERE r.user_id = u.id) +
         (SELECT COUNT(*) FROM cvs c WHERE c.user_id = u.id) as document_count,
         (SELECT COUNT(*) FROM document_purchases dp WHERE dp.user_id = u.id AND dp.status = 'PAID') as paid_count
         FROM users u ORDER BY u.created_at DESC LIMIT 200`,
      )
      .all();
    res.json({ users });
  });

  app.get('/api/admin/payments', requireAdmin, (_req, res) => {
    const db = getDb();
    const payments = db
      .prepare(
        `SELECT p.id, p.razorpay_order_id, p.razorpay_payment_id, p.amount_paise, p.currency,
         p.status, p.failure_reason, p.verified_at, p.created_at,
         u.email as user_email, u.name as user_name,
         dp.document_type, dp.document_id
         FROM payments p
         JOIN users u ON p.user_id = u.id
         JOIN document_purchases dp ON p.purchase_id = dp.id
         ORDER BY p.created_at DESC LIMIT 200`,
      )
      .all();
    res.json({ payments });
  });

  app.get('/api/admin/documents', requireAdmin, (_req, res) => {
    const db = getDb();
    const resumes = db
      .prepare(
        `SELECT r.id, 'RESUME' as document_type, r.title, r.target_role, r.experience_level, r.template_id, r.payment_status, r.created_at, u.email as user_email
         FROM resumes r JOIN users u ON r.user_id = u.id`,
      )
      .all();
    const cvs = db
      .prepare(
        `SELECT c.id, 'CV' as document_type, c.title, c.target_role, c.experience_level, c.template_id, c.payment_status, c.created_at, u.email as user_email
         FROM cvs c JOIN users u ON c.user_id = u.id`,
      )
      .all();
    const allDocs = [...resumes, ...cvs].sort((a: any, b: any) =>
      String(b.created_at).localeCompare(String(a.created_at)),
    );
    res.json({ documents: allDocs.slice(0, 200) });
  });

  app.put('/api/admin/pricing', requireAdmin, (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      resumePriceInr: z.number().min(1).max(50000),
      cvPriceInr: z.number().min(1).max(50000),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Prices must be positive amounts in INR.' });
      return;
    }

    const db = getDb();
    const now = new Date().toISOString();
    db.prepare('UPDATE pricing_configs SET price_paise = ?, updated_by = ?, updated_at = ? WHERE document_type = ?').run(
      Math.round(parsed.data.resumePriceInr * 100),
      req.authUser!.id,
      now,
      'RESUME',
    );
    db.prepare('UPDATE pricing_configs SET price_paise = ?, updated_by = ?, updated_at = ? WHERE document_type = ?').run(
      Math.round(parsed.data.cvPriceInr * 100),
      req.authUser!.id,
      now,
      'CV',
    );

    res.json({ ok: true });
  });

  app.get('/api/admin/templates', requireAdmin, (_req, res) => {
    const db = getDb();
    const rows = db.prepare('SELECT * FROM resume_templates ORDER BY sort_order ASC').all() as any[];
    res.json({
      templates: rows.map((t) => ({
        id: t.id,
        name: t.name,
        slug: t.slug,
        category: t.category,
        supportsType: t.supports_type,
        description: t.description,
        isAtsSafe: Boolean(t.is_ats_safe),
        isActive: Boolean(t.is_active),
        sortOrder: t.sort_order,
      })),
    });
  });

  app.put('/api/admin/templates/:id', requireAdmin, (req, res) => {
    const schema = z.object({
      isActive: z.boolean().optional(),
      description: z.string().trim().min(5).max(300).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid template update.' });
      return;
    }

    const db = getDb();
    const existing = db
      .prepare('SELECT id, is_active, description FROM resume_templates WHERE id = ?')
      .get(req.params.id) as { id: string; is_active: number; description: string } | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Template not found.' });
      return;
    }

    db.prepare('UPDATE resume_templates SET is_active = ?, description = ?, updated_at = ? WHERE id = ?').run(
      parsed.data.isActive !== undefined ? (parsed.data.isActive ? 1 : 0) : existing.is_active,
      parsed.data.description ?? existing.description,
      new Date().toISOString(),
      existing.id,
    );
    res.json({ ok: true });
  });

  // --- VITE / STATIC FRONTEND SERVING ---
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CairnCV server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
