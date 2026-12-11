// In-memory Bearer token + CSRF header for cookie-backed session fallback
let inMemoryToken: string | null = null;

export function setAuthToken(token: string | null) {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

export async function apiFetch<T>(url: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (inMemoryToken) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, {
    ...init,
    headers,
    credentials: 'include',
  });

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || `Request failed with status ${res.status}`);
    }
    return data as T;
  }

  if (!res.ok) {
    throw new Error(`Request failed with status ${res.status}`);
  }
  return (await res.text()) as unknown as T;
}

export async function downloadProtectedPdf(
  documentType: 'RESUME' | 'CV',
  documentId: string,
  filename: string,
): Promise<void> {
  const headers = new Headers();
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (inMemoryToken) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }

  const res = await fetch(`/api/documents/${documentType.toLowerCase()}/${documentId}/download`, {
    method: 'GET',
    headers,
    credentials: 'include',
  });

  if (!res.ok) {
    let message = 'Unable to download PDF.';
    try {
      const err = await res.json();
      message = err.error || message;
    } catch {
      // ignore non-json
    }
    throw new Error(message);
  }

  const blob = await res.blob();
  const blobUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = `${filename.replace(/[^a-zA-Z0-9_-]+/g, '_') || 'document'}.pdf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
}
