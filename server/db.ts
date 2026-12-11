import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import type {
  DocumentStyleConfig,
  DocumentType,
  ExperienceLevel,
  PaymentStatus,
  TemplateDefinition,
  UserRole,
} from '../shared/types.ts';

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DB_PATH = path.join(DATA_DIR, 'cairncv.sqlite');

let _db: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (_db) return _db;

  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      password_hash TEXT,
      google_id TEXT UNIQUE,
      role TEXT NOT NULL DEFAULT 'USER' CHECK (role IN ('USER', 'ADMIN')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
    CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);

    CREATE TABLE IF NOT EXISTS user_profiles (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      phone TEXT,
      location TEXT,
      linkedin_url TEXT,
      github_url TEXT,
      portfolio_url TEXT,
      headline TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS job_targets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      job_title TEXT NOT NULL,
      industry TEXT NOT NULL,
      company_name TEXT,
      job_description TEXT NOT NULL,
      required_skills_json TEXT NOT NULL,
      experience_level TEXT NOT NULL CHECK (experience_level IN ('FRESHER', 'EXPERIENCED')),
      location TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_job_targets_user ON job_targets(user_id);

    CREATE TABLE IF NOT EXISTS resume_templates (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      category TEXT NOT NULL,
      supports_type TEXT NOT NULL CHECK (supports_type IN ('BOTH', 'RESUME', 'CV')),
      description TEXT NOT NULL,
      is_ats_safe INTEGER NOT NULL DEFAULT 1,
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS resumes (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      job_target_id TEXT REFERENCES job_targets(id) ON DELETE SET NULL,
      template_id TEXT NOT NULL REFERENCES resume_templates(id),
      title TEXT NOT NULL,
      target_role TEXT NOT NULL,
      experience_level TEXT NOT NULL CHECK (experience_level IN ('FRESHER', 'EXPERIENCED')),
      content_json TEXT NOT NULL,
      style_config_json TEXT NOT NULL,
      payment_status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (payment_status IN ('DRAFT', 'PENDING', 'PAID', 'FAILED', 'CANCELLED')),
      pdf_storage_key TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_resumes_user ON resumes(user_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_resumes_status ON resumes(payment_status);

    CREATE TABLE IF NOT EXISTS cvs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      job_target_id TEXT REFERENCES job_targets(id) ON DELETE SET NULL,
      template_id TEXT NOT NULL REFERENCES resume_templates(id),
      title TEXT NOT NULL,
      target_role TEXT NOT NULL,
      experience_level TEXT NOT NULL CHECK (experience_level IN ('FRESHER', 'EXPERIENCED')),
      content_json TEXT NOT NULL,
      style_config_json TEXT NOT NULL,
      payment_status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (payment_status IN ('DRAFT', 'PENDING', 'PAID', 'FAILED', 'CANCELLED')),
      pdf_storage_key TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_cvs_user ON cvs(user_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_cvs_status ON cvs(payment_status);

    CREATE TABLE IF NOT EXISTS ats_analyses (
      id TEXT PRIMARY KEY,
      user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      target_role TEXT NOT NULL,
      overall_score INTEGER NOT NULL,
      keyword_score INTEGER NOT NULL,
      skills_score INTEGER NOT NULL,
      experience_score INTEGER NOT NULL,
      education_score INTEGER NOT NULL,
      formatting_score INTEGER NOT NULL,
      completeness_score INTEGER NOT NULL,
      report_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_ats_user ON ats_analyses(user_id);

    CREATE TABLE IF NOT EXISTS document_purchases (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      document_type TEXT NOT NULL CHECK (document_type IN ('RESUME', 'CV')),
      document_id TEXT NOT NULL,
      amount_paise INTEGER NOT NULL,
      currency TEXT NOT NULL DEFAULT 'INR',
      status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('DRAFT', 'PENDING', 'PAID', 'FAILED', 'CANCELLED')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(document_type, document_id)
    );
    CREATE INDEX IF NOT EXISTS idx_purchases_user ON document_purchases(user_id);
    CREATE INDEX IF NOT EXISTS idx_purchases_status ON document_purchases(status, created_at);

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      purchase_id TEXT NOT NULL REFERENCES document_purchases(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      razorpay_order_id TEXT NOT NULL UNIQUE,
      razorpay_payment_id TEXT UNIQUE,
      razorpay_signature TEXT,
      amount_paise INTEGER NOT NULL,
      currency TEXT NOT NULL DEFAULT 'INR',
      status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('DRAFT', 'PENDING', 'PAID', 'FAILED', 'CANCELLED')),
      failure_reason TEXT,
      verified_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_payments_user ON payments(user_id);
    CREATE INDEX IF NOT EXISTS idx_payments_status ON payments(status, created_at);

    CREATE TABLE IF NOT EXISTS webhook_events (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL UNIQUE,
      event_type TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      processed_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS pricing_configs (
      id TEXT PRIMARY KEY,
      document_type TEXT NOT NULL UNIQUE CHECK (document_type IN ('RESUME', 'CV')),
      price_paise INTEGER NOT NULL,
      currency TEXT NOT NULL DEFAULT 'INR',
      updated_by TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS download_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      purchase_id TEXT REFERENCES document_purchases(id) ON DELETE SET NULL,
      document_type TEXT NOT NULL CHECK (document_type IN ('RESUME', 'CV')),
      document_id TEXT NOT NULL,
      ip_address TEXT,
      user_agent TEXT,
      downloaded_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_downloads_user ON download_logs(user_id);
  `);

  seedInitialConfig(db);
  _db = db;
  return db;
}

function seedInitialConfig(db: DatabaseSync) {
  const now = new Date().toISOString();

  // Seed default configurable pricing if missing (₹49 Resume, ₹99 CV)
  const insertPricing = db.prepare(`
    INSERT OR IGNORE INTO pricing_configs (id, document_type, price_paise, currency, updated_by, updated_at)
    VALUES (?, ?, ?, 'INR', NULL, ?)
  `);
  insertPricing.run('price_resume', 'RESUME', 4900, now);
  insertPricing.run('price_cv', 'CV', 9900, now);

  // Seed the 8 professional templates
  const templates: Omit<TemplateDefinition, 'isAtsSafe' | 'isActive'>[] & { isAtsSafe: number; isActive: number }[] = [
    {
      id: 'tpl_modern_professional',
      name: 'Modern Professional',
      slug: 'modern-professional',
      category: 'Industry Standard',
      supportsType: 'BOTH',
      description: 'Balanced navy-accented header with crisp section rules and clean readability.',
      isAtsSafe: 1,
      isActive: 1,
      sortOrder: 1,
    },
    {
      id: 'tpl_minimal_ats',
      name: 'Minimal ATS-Friendly',
      slug: 'minimal-ats',
      category: 'Maximum Parser Accuracy',
      supportsType: 'BOTH',
      description: 'Single-column black-on-white typography tuned for strict enterprise ATS parsers.',
      isAtsSafe: 1,
      isActive: 1,
      sortOrder: 2,
    },
    {
      id: 'tpl_corporate',
      name: 'Corporate',
      slug: 'corporate',
      category: 'Enterprise & Finance',
      supportsType: 'BOTH',
      description: 'Structured formal layout suited for consulting, banking, accounting, and management.',
      isAtsSafe: 1,
      isActive: 1,
      sortOrder: 3,
    },
    {
      id: 'tpl_fresher',
      name: 'Fresher',
      slug: 'fresher',
      category: 'Entry-Level & Graduates',
      supportsType: 'RESUME',
      description: 'Prioritizes education, projects, internships, and technical skills for new graduates.',
      isAtsSafe: 1,
      isActive: 1,
      sortOrder: 4,
    },
    {
      id: 'tpl_technical',
      name: 'Technical',
      slug: 'technical',
      category: 'Engineering & Product',
      supportsType: 'BOTH',
      description: 'Highlights core stack, systems architecture, and open-source/engineering projects.',
      isAtsSafe: 1,
      isActive: 1,
      sortOrder: 5,
    },
    {
      id: 'tpl_academic_cv',
      name: 'Academic CV',
      slug: 'academic-cv',
      category: 'Research & Academia',
      supportsType: 'CV',
      description: 'Dedicated multi-page scholarly format with publications, research, teaching, and awards.',
      isAtsSafe: 1,
      isActive: 1,
      sortOrder: 6,
    },
    {
      id: 'tpl_executive',
      name: 'Executive',
      slug: 'executive',
      category: 'Leadership & Director',
      supportsType: 'BOTH',
      description: 'Commanding typographic hierarchy emphasizing leadership scope and measurable outcomes.',
      isAtsSafe: 1,
      isActive: 1,
      sortOrder: 7,
    },
    {
      id: 'tpl_creative',
      name: 'Creative',
      slug: 'creative',
      category: 'Design & Marketing',
      supportsType: 'RESUME',
      description: 'Refined violet-accented editorial header tailored for design, brand, and product roles.',
      isAtsSafe: 1,
      isActive: 1,
      sortOrder: 8,
    },
  ];

  const insertTpl = db.prepare(`
    INSERT OR IGNORE INTO resume_templates (id, name, slug, category, supports_type, description, is_ats_safe, is_active, sort_order, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const t of templates) {
    insertTpl.run(t.id, t.name, t.slug, t.category, t.supportsType, t.description, t.isAtsSafe, t.isActive, t.sortOrder, now, now);
  }
}

export function newId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '')}`;
}

export interface DbUserRow {
  id: string;
  email: string;
  name: string;
  password_hash: string | null;
  google_id: string | null;
  role: UserRole;
  created_at: string;
  updated_at: string;
}

export interface DbDocumentRow {
  id: string;
  user_id: string;
  job_target_id: string | null;
  template_id: string;
  title: string;
  target_role: string;
  experience_level: ExperienceLevel;
  content_json: string;
  style_config_json: string;
  payment_status: PaymentStatus;
  pdf_storage_key: string | null;
  created_at: string;
  updated_at: string;
}

export function getDocumentTable(docType: DocumentType): 'resumes' | 'cvs' {
  return docType === 'RESUME' ? 'resumes' : 'cvs';
}

export function parseDocumentRow(row: DbDocumentRow, documentType: DocumentType) {
  return {
    id: row.id,
    userId: row.user_id,
    jobTargetId: row.job_target_id,
    templateId: row.template_id,
    documentType,
    title: row.title,
    targetRole: row.target_role,
    experienceLevel: row.experience_level,
    content: JSON.parse(row.content_json),
    styleConfig: JSON.parse(row.style_config_json) as DocumentStyleConfig,
    paymentStatus: row.payment_status,
    pdfStorageKey: row.pdf_storage_key,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
