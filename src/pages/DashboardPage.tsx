import * as React from 'react';
import { Download, Edit3, FileText, Loader2, LogOut, Plus, RotateCcw, Settings, Trash2 } from 'lucide-react';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { Dialog, Skeleton } from '../components/ui/dialog';
import { Input, Label } from '../components/ui/inputs';
import { apiFetch, downloadProtectedPdf } from '../lib/api';
import type { DocumentSummary, DocumentType, UserSession } from '../../shared/types';

export function DashboardPage({
  user,
  onUserUpdated,
  onLogout,
  onOpenEditor,
  onCreateNew,
}: {
  user: UserSession;
  onUserUpdated: (next: UserSession | null) => void;
  onLogout: () => void;
  onOpenEditor: (docType: DocumentType, docId: string) => void;
  onCreateNew: (docType: DocumentType) => void;
}) {
  const [tab, setTab] = React.useState<'documents' | 'settings'>('documents');
  const [docs, setDocs] = React.useState<DocumentSummary[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [downloadingId, setDownloadingId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  // Account settings state
  const [displayName, setDisplayName] = React.useState(user.name);
  const [savingName, setSavingName] = React.useState(false);
  const [settingsMsg, setSettingsMsg] = React.useState<string | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = React.useState(false);
  const [deletingAccount, setDeletingAccount] = React.useState(false);

  const loadDocuments = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ documents: DocumentSummary[] }>('/api/documents');
      setDocs(res.documents);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load your documents.');
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    loadDocuments();
  }, [loadDocuments]);

  const handleDownload = async (doc: DocumentSummary) => {
    setDownloadingId(doc.id);
    setError(null);
    try {
      await downloadProtectedPdf(doc.documentType, doc.id, doc.title);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to download PDF.');
    } finally {
      setDownloadingId(null);
    }
  };

  const handleDeleteDoc = async (doc: DocumentSummary) => {
    try {
      await apiFetch(`/api/documents/${doc.documentType.toLowerCase()}/${doc.id}`, {
        method: 'DELETE',
      });
      setDocs((prev) => prev.filter((d) => d.id !== doc.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete document.');
    }
  };

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingName(true);
    setSettingsMsg(null);
    try {
      await apiFetch('/api/auth/profile', {
        method: 'PUT',
        body: JSON.stringify({ name: displayName }),
      });
      onUserUpdated({ ...user, name: displayName.trim() });
      setSettingsMsg('Account name updated.');
    } catch (err) {
      setSettingsMsg(err instanceof Error ? err.message : 'Failed to update profile.');
    } finally {
      setSavingName(false);
    }
  };

  const handleDeleteAccount = async () => {
    setDeletingAccount(true);
    try {
      await apiFetch('/api/auth/account', { method: 'DELETE' });
      onUserUpdated(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete account.');
      setDeletingAccount(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1200px] px-4 sm:px-6 py-8">
      <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-start">
        {/* Clean Simple Sidebar */}
        <aside className="md:col-span-3 rounded-xl border border-slate-200 bg-white p-4 space-y-1">
          <div className="px-3 py-2 mb-2 border-b border-slate-100">
            <p className="font-display text-sm font-semibold text-[#172554] truncate">{user.name}</p>
            <p className="text-xs text-slate-500 truncate">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={() => setTab('documents')}
            className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors cursor-pointer ${
              tab === 'documents'
                ? 'bg-[#6D5AE6]/10 text-[#6D5AE6]'
                : 'text-slate-700 hover:bg-slate-50'
            }`}
          >
            <FileText className="h-4 w-4" />
            My Documents
          </button>
          <button
            type="button"
            onClick={() => setTab('settings')}
            className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors cursor-pointer ${
              tab === 'settings'
                ? 'bg-[#6D5AE6]/10 text-[#6D5AE6]'
                : 'text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Settings className="h-4 w-4" />
            Account Settings
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 hover:text-red-600 transition-colors cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            Logout
          </button>
        </aside>

        {/* Main Viewport */}
        <main className="md:col-span-9 space-y-6">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 flex items-center justify-between gap-3">
              <span>{error}</span>
              <Button type="button" variant="outline" size="sm" onClick={loadDocuments} className="bg-white shrink-0">
                <RotateCcw className="h-3.5 w-3.5" />
                Retry
              </Button>
            </div>
          )}

          {tab === 'documents' && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="font-display text-2xl font-bold text-[#172554]">My Documents</h1>
                  <p className="text-sm text-slate-500 mt-0.5">
                    Edit drafts or download unlocked PDFs. Only verified paid documents are downloadable.
                  </p>
                </div>
                <div className="flex items-center gap-2.5">
                  <Button variant="outline" size="sm" onClick={() => onCreateNew('CV')}>
                    <Plus className="h-3.5 w-3.5" /> New CV
                  </Button>
                  <Button size="sm" onClick={() => onCreateNew('RESUME')}>
                    <Plus className="h-3.5 w-3.5" /> New Resume
                  </Button>
                </div>
              </div>

              {loading ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {[1, 2, 3, 4].map((n) => (
                    <Skeleton key={n} className="h-40 w-full rounded-xl" />
                  ))}
                </div>
              ) : docs.length === 0 ? (
                <Card>
                  <CardContent className="p-10 text-center">
                    <FileText className="h-8 w-8 text-slate-400 mx-auto mb-3" />
                    <h2 className="font-display text-lg font-semibold text-[#172554]">
                      No documents created yet
                    </h2>
                    <p className="mt-1.5 text-sm text-slate-500 max-w-md mx-auto">
                      Start with a Fresher or Experienced Resume, or build an Academic &amp; Executive CV tailored to your target role.
                    </p>
                    <div className="mt-5 flex justify-center gap-3">
                      <Button onClick={() => onCreateNew('RESUME')}>Create Resume</Button>
                      <Button variant="outline" onClick={() => onCreateNew('CV')}>Create CV</Button>
                    </div>
                  </CardContent>
                </Card>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {docs.map((doc) => {
                    const isPaid = doc.paymentStatus === 'PAID';
                    return (
                      <Card key={doc.id}>
                        <CardContent className="p-5 flex flex-col justify-between h-full">
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <h3 className="font-display text-base font-semibold text-[#172554] truncate">
                                {doc.title}
                              </h3>
                              <span
                                className={`text-xs font-medium shrink-0 ${
                                  isPaid ? 'text-[#16A34A]' : 'text-[#D97706]'
                                }`}
                              >
                                {isPaid ? 'Paid · Unlocked' : doc.paymentStatus}
                              </span>
                            </div>
                            <p className="mt-1 text-xs text-slate-500">
                              {doc.documentType} · {doc.targetRole} ·{' '}
                              {new Date(doc.createdAt).toLocaleDateString('en-IN', {
                                day: 'numeric',
                                month: 'short',
                                year: 'numeric',
                              })}
                            </p>
                          </div>

                          <div className="mt-5 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => onOpenEditor(doc.documentType, doc.id)}
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                                {isPaid ? 'Edit' : 'Edit & Pay'}
                              </Button>
                              {!isPaid && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteDoc(doc)}
                                  aria-label="Delete draft"
                                  className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              )}
                            </div>

                            <Button
                              size="sm"
                              disabled={!isPaid || downloadingId === doc.id}
                              onClick={() => handleDownload(doc)}
                              title={isPaid ? 'Download PDF' : 'Complete payment in Editor to unlock PDF'}
                            >
                              {downloadingId === doc.id ? (
                                <Loader2 className="h-3.5 w-3.5 motion-safe:animate-spin motion-reduce:animate-none" />
                              ) : (
                                <Download className="h-3.5 w-3.5" />
                              )}
                              {downloadingId === doc.id ? 'Preparing PDF...' : 'Download PDF'}
                            </Button>
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {tab === 'settings' && (
            <div className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle>Account Settings</CardTitle>
                  <CardDescription>Manage your profile details.</CardDescription>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleSaveName} className="space-y-4 max-w-md">
                    <div>
                      <Label>Email Address</Label>
                      <Input value={user.email} disabled className="bg-slate-50" />
                    </div>
                    <div>
                      <Label htmlFor="settings-name">Full Name</Label>
                      <Input
                        id="settings-name"
                        required
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                      />
                    </div>
                    {settingsMsg && (
                      <p className="text-sm text-[#16A34A]">{settingsMsg}</p>
                    )}
                    <Button type="submit" disabled={savingName}>
                      {savingName && <Loader2 className="h-4 w-4 motion-safe:animate-spin motion-reduce:animate-none" />}
                      {savingName ? 'Saving...' : 'Save Changes'}
                    </Button>
                  </form>
                </CardContent>
              </Card>

              <Card className="border-red-200">
                <CardHeader>
                  <CardTitle className="text-red-700">Delete Account &amp; Data</CardTitle>
                  <CardDescription>
                    Permanently remove your account, saved drafts, purchase history, and stored PDFs.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <Button variant="destructive" onClick={() => setDeleteDialogOpen(true)}>
                    Delete My Account
                  </Button>
                </CardContent>
              </Card>
            </div>
          )}
        </main>
      </div>

      <Dialog
        open={deleteDialogOpen}
        onClose={() => !deletingAccount && setDeleteDialogOpen(false)}
        title="Confirm Permanent Account Deletion"
        description="This immediately deletes your user record, drafts, and private PDF files. This action cannot be undone."
      >
        <div className="flex justify-end gap-3 mt-4">
          <Button variant="outline" onClick={() => setDeleteDialogOpen(false)} disabled={deletingAccount}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={handleDeleteAccount} disabled={deletingAccount}>
            {deletingAccount ? 'Deleting...' : 'Permanently Delete Account'}
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
