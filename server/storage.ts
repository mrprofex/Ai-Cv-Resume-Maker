import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const PRIVATE_STORAGE_ROOT = path.resolve(process.cwd(), '.data', 'private-storage');

export interface StorageConfigStatus {
  mode: 's3' | 'private-local';
  bucket: string | null;
}

export function getStorageConfigStatus(): StorageConfigStatus {
  const s3Bucket = process.env.S3_BUCKET?.trim();
  if (s3Bucket && process.env.S3_ACCESS_KEY_ID && process.env.S3_SECRET_ACCESS_KEY) {
    return { mode: 's3', bucket: s3Bucket };
  }
  return { mode: 'private-local', bucket: null };
}

function ensurePrivateRoot(): void {
  if (!fs.existsSync(PRIVATE_STORAGE_ROOT)) {
    fs.mkdirSync(PRIVATE_STORAGE_ROOT, { recursive: true });
  }
}

function resolveConfinedPath(storageKey: string): string {
  ensurePrivateRoot();
  const safeKey = storageKey.replace(/^\/+/, '');
  const resolved = path.resolve(PRIVATE_STORAGE_ROOT, safeKey);
  if (!resolved.startsWith(PRIVATE_STORAGE_ROOT + path.sep)) {
    throw new Error('Invalid storage key path.');
  }
  return resolved;
}

export function generateSecureStorageKey(userId: string, documentType: 'RESUME' | 'CV', documentId: string): string {
  const cleanUser = userId.replace(/[^a-zA-Z0-9_-]/g, '');
  const cleanDoc = documentId.replace(/[^a-zA-Z0-9_-]/g, '');
  const nonce = crypto.randomBytes(6).toString('hex');
  return `pdfs/${cleanUser}/${documentType.toLowerCase()}_${cleanDoc}_${nonce}.pdf`;
}

export async function putPrivateObject(storageKey: string, data: Buffer): Promise<void> {
  // Note: When S3_BUCKET + S3 credentials are provisioned in Vercel/production,
  // an S3 PutObject adapter can be plugged in here without changing callers.
  const fullPath = resolveConfinedPath(storageKey);
  const dir = path.dirname(fullPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(fullPath, data);
}

export async function getPrivateObject(storageKey: string): Promise<Buffer | null> {
  const fullPath = resolveConfinedPath(storageKey);
  if (!fs.existsSync(fullPath)) {
    return null;
  }
  return fs.readFileSync(fullPath);
}

export async function deletePrivateObject(storageKey: string): Promise<void> {
  try {
    const fullPath = resolveConfinedPath(storageKey);
    if (fs.existsSync(fullPath)) {
      fs.unlinkSync(fullPath);
    }
  } catch {
    // Ignore cleanup error if already removed
  }
}
