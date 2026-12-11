import * as React from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CheckCircle2,
  Download,
  Loader2,
  Lock,
  Plus,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Dialog } from '../components/ui/dialog';
import { Input, Label, Select, Textarea } from '../components/ui/inputs';
import { DocumentPreview } from '../components/DocumentPreview';
import { apiFetch, downloadProtectedPdf } from '../lib/api';
import { formatInrFromPaise } from '../lib/utils';
import type {
  CVContent,
  DocumentStyleConfig,
  DocumentType,
  ExperienceLevel,
  PaymentStatus,
  PricingItem,
  ResumeContent,
  TemplateDefinition,
  UserSession,
} from '../../shared/types';

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
      on: (event: string, cb: (resp: any) => void) => void;
    };
  }
}

interface LoadedDocument {
  id: string;
  userId: string;
  templateId: string;
  documentType: DocumentType;
  title: string;
  targetRole: string;
  experienceLevel: ExperienceLevel;
  content: ResumeContent | CVContent;
  styleConfig: DocumentStyleConfig;
  paymentStatus: PaymentStatus;
}

const SECTION_LABELS: Record<string, string> = {
  summary: 'Professional Summary',
  skills: 'Skills',
  experience: 'Work Experience / Internships',
  projects: 'Projects',
  education: 'Education',
  achievements: 'Achievements',
  certifications: 'Certifications',
  profile: 'Personal & Professional Profile',
  academicExperience: 'Academic Experience',
  employmentHistory: 'Employment History',
  research: 'Research',
  publications: 'Publications',
  awards: 'Honors & Awards',
  professionalActivities: 'Professional Activities',
  additional: 'Additional Skills & Languages',
};

function loadRazorpayCheckoutScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (window.Razorpay) {
      resolve(true);
      return;
    }
    const existing = document.querySelector('script[src="https://checkout.razorpay.com/v1/checkout.js"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(true));
      existing.addEventListener('error', () => resolve(false));
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export function EditorPage({
  user,
  docType,
  docId,
  templates,
  pricing,
  onBack,
}: {
  user: UserSession;
  docType: DocumentType;
  docId: string;
  templates: TemplateDefinition[];
  pricing: PricingItem[];
  onBack: () => void;
}) {
  const [doc, setDoc] = React.useState<LoadedDocument | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [polishing, setPolishing] = React.useState(false);
  const [downloading, setDownloading] = React.useState(false);
  const [checkoutOpen, setCheckoutOpen] = React.useState(false);
  const [paying, setPaying] = React.useState(false);
  const [mobileTab, setMobileTab] = React.useState<'edit' | 'preview'>('edit');
  const [notice, setNotice] = React.useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  React.useEffect(() => {
    let active = true;
    setLoading(true);
    apiFetch<{ document: LoadedDocument }>(`/api/documents/${docType.toLowerCase()}/${docId}`)
      .then((res) => {
        if (active) setDoc(res.document);
      })
      .catch((err) => {
        if (active) setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Failed to load document.' });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [docType, docId]);

  const activePricePaise =
    pricing.find((p) => p.documentType === docType)?.pricePaise ?? (docType === 'RESUME' ? 4900 : 9900);

  const handleSave = async () => {
    if (!doc) return;
    setSaving(true);
    setNotice(null);
    try {
      await apiFetch(`/api/documents/${docType.toLowerCase()}/${doc.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          title: doc.title,
          templateId: doc.templateId,
          content: doc.content,
          styleConfig: doc.styleConfig,
        }),
      });
      setNotice({ type: 'ok', text: 'Document saved.' });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Failed to save changes.' });
    } finally {
      setSaving(false);
    }
  };

  const handlePolishSummary = async () => {
    if (!doc) return;
    const text =
      doc.documentType === 'RESUME'
        ? (doc.content as ResumeContent).summary
        : (doc.content as CVContent).profile;
    if (!text || text.trim().length < 8) {
      setNotice({ type: 'err', text: 'Add a short draft summary first before polishing with AI.' });
      return;
    }

    setPolishing(true);
    setNotice(null);
    try {
      const res = await apiFetch<{ improvedText: string }>(
        `/api/documents/${docType.toLowerCase()}/${doc.id}/improve-section`,
        {
          method: 'POST',
          body: JSON.stringify({
            sectionName: doc.documentType === 'RESUME' ? 'Professional Summary' : 'Personal Profile',
            currentText: text,
          }),
        },
      );
      setDoc((prev) => {
        if (!prev) return prev;
        if (prev.documentType === 'RESUME') {
          return { ...prev, content: { ...(prev.content as ResumeContent), summary: res.improvedText } };
        }
        return { ...prev, content: { ...(prev.content as CVContent), profile: res.improvedText } };
      });
      setNotice({ type: 'ok', text: 'Summary refined with Gemini.' });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Unable to polish section.' });
    } finally {
      setPolishing(false);
    }
  };

  const handleCheckout = async () => {
    if (!doc) return;
    setPaying(true);
    setNotice(null);
    try {
      // Always save latest draft before initiating payment
      await apiFetch(`/api/documents/${docType.toLowerCase()}/${doc.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          title: doc.title,
          templateId: doc.templateId,
          content: doc.content,
          styleConfig: doc.styleConfig,
        }),
      });

      const orderRes = await apiFetch<{
        orderId: string;
        amountPaise: number;
        currency: string;
        keyId: string;
        documentTitle: string;
      }>('/api/payments/create-order', {
        method: 'POST',
        body: JSON.stringify({ documentType: doc.documentType, documentId: doc.id }),
      });

      const scriptLoaded = await loadRazorpayCheckoutScript();
      if (!scriptLoaded || !window.Razorpay) {
        throw new Error('Could not load Razorpay Checkout script.');
      }

      const rzp = new window.Razorpay({
        key: orderRes.keyId,
        amount: orderRes.amountPaise,
        currency: orderRes.currency,
        name: 'CairnCV',
        description: `${doc.documentType} PDF Unlock: ${orderRes.documentTitle}`,
        order_id: orderRes.orderId,
        prefill: { name: user.name, email: user.email },
        theme: { color: '#6D5AE6' },
        modal: {
          ondismiss: async () => {
            await apiFetch('/api/payments/mark-status', {
              method: 'POST',
              body: JSON.stringify({
                razorpay_order_id: orderRes.orderId,
                status: 'CANCELLED',
                reason: 'Checkout modal closed by user',
              }),
            }).catch(() => null);
            setPaying(false);
            setNotice({ type: 'err', text: 'Payment cancelled. Your draft remains saved.' });
          },
        },
        handler: async (resp: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          try {
            await apiFetch('/api/payments/verify', {
              method: 'POST',
              body: JSON.stringify(resp),
            });
            setDoc((prev) => (prev ? { ...prev, paymentStatus: 'PAID' } : prev));
            setCheckoutOpen(false);
            setNotice({ type: 'ok', text: 'Payment verified! Your selectable-text PDF is unlocked for download.' });
          } catch (verifyErr) {
            setNotice({
              type: 'err',
              text: verifyErr instanceof Error ? verifyErr.message : 'Payment verification failed.',
            });
          } finally {
            setPaying(false);
          }
        },
      });

      rzp.on('payment.failed', async (failResp: any) => {
        await apiFetch('/api/payments/mark-status', {
          method: 'POST',
          body: JSON.stringify({
            razorpay_order_id: orderRes.orderId,
            status: 'FAILED',
            reason: failResp?.error?.description || 'Payment failed',
          }),
        }).catch(() => null);
        setPaying(false);
        setNotice({
          type: 'err',
          text: failResp?.error?.description || 'Payment failed. Please try again.',
        });
      });

      rzp.open();
    } catch (err) {
      setPaying(false);
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Checkout could not start.' });
    }
  };

  const handleDownload = async () => {
    if (!doc) return;
    setDownloading(true);
    try {
      await downloadProtectedPdf(doc.documentType, doc.id, doc.title);
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Download failed.' });
    } finally {
      setDownloading(false);
    }
  };

  const moveSection = (index: number, delta: -1 | 1) => {
    if (!doc) return;
    const order = [...doc.styleConfig.sectionOrder];
    const target = index + delta;
    if (target < 0 || target >= order.length) return;
    const tmp = order[index];
    order[index] = order[target];
    order[target] = tmp;
    setDoc({ ...doc, styleConfig: { ...doc.styleConfig, sectionOrder: order } });
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-[1400px] px-4 sm:px-6 py-10">
        <div className="h-10 w-64 animate-pulse rounded bg-slate-200 mb-6" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 h-[500px] animate-pulse rounded-xl bg-slate-200" />
          <div className="lg:col-span-7 h-[500px] animate-pulse rounded-xl bg-slate-200" />
        </div>
      </div>
    );
  }

  if (!doc) {
    return (
      <div className="mx-auto max-w-[800px] px-4 py-16 text-center">
        <p className="text-red-600">{notice?.text || 'Document not found.'}</p>
        <Button variant="outline" className="mt-4" onClick={onBack}>
          Return to Dashboard
        </Button>
      </div>
    );
  }

  const isPaid = doc.paymentStatus === 'PAID';
  const filteredTemplates = templates.filter(
    (t) => t.supportsType === 'BOTH' || t.supportsType === doc.documentType,
  );

  return (
    <div className="mx-auto max-w-[1440px] px-4 sm:px-6 py-6">
      {/* Editor Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 mb-6 border-b border-slate-200">
        <div className="flex items-center gap-3 min-w-0">
          <Button variant="ghost" size="sm" onClick={onBack}>
            <ArrowLeft className="h-4 w-4" />
            Dashboard
          </Button>
          <div className="min-w-0">
            <h1 className="font-display text-lg font-bold text-[#172554] truncate">{doc.title}</h1>
            <p className="text-xs text-slate-500">
              {doc.documentType} · {doc.targetRole} ·{' '}
              <span className={isPaid ? 'text-[#16A34A] font-medium' : 'text-[#D97706] font-medium'}>
                {isPaid ? 'Paid & Unlocked' : 'Draft Preview (Watermarked)'}
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button variant="outline" size="sm" onClick={handleSave} disabled={saving}>
            {saving ? (
              <Loader2 className="h-3.5 w-3.5 motion-safe:animate-spin motion-reduce:animate-none" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            {saving ? 'Saving...' : 'Save Draft'}
          </Button>

          {isPaid ? (
            <Button size="sm" onClick={handleDownload} disabled={downloading}>
              {downloading ? (
                <Loader2 className="h-3.5 w-3.5 motion-safe:animate-spin motion-reduce:animate-none" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              {downloading ? 'Preparing PDF...' : 'Download PDF'}
            </Button>
          ) : (
            <Button size="sm" onClick={() => setCheckoutOpen(true)}>
              <Lock className="h-3.5 w-3.5" />
              Unlock PDF ({formatInrFromPaise(activePricePaise)})
            </Button>
          )}
        </div>
      </div>

      {notice && (
        <div
          className={`mb-5 rounded-lg border px-4 py-2.5 text-sm flex items-center gap-2 ${
            notice.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          {notice.type === 'ok' && <CheckCircle2 className="h-4 w-4 text-[#16A34A] shrink-0" />}
          <span>{notice.text}</span>
        </div>
      )}

      {/* Mobile Tab Switcher */}
      <div className="flex lg:hidden items-center gap-1 rounded-lg bg-slate-200/70 p-1 mb-5">
        <button
          type="button"
          onClick={() => setMobileTab('edit')}
          className={`flex-1 rounded-md py-2 text-sm font-medium cursor-pointer ${
            mobileTab === 'edit' ? 'bg-white text-[#172554] shadow-xs' : 'text-slate-600'
          }`}
        >
          Edit Content &amp; Style
        </button>
        <button
          type="button"
          onClick={() => setMobileTab('preview')}
          className={`flex-1 rounded-md py-2 text-sm font-medium cursor-pointer ${
            mobileTab === 'preview' ? 'bg-white text-[#172554] shadow-xs' : 'text-slate-600'
          }`}
        >
          Live Preview
        </button>
      </div>

      {/* Desktop Split Screen */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Editing Column */}
        <div className={`lg:col-span-5 space-y-5 ${mobileTab === 'preview' ? 'hidden lg:block' : ''}`}>
          {/* Appearance & Template Card */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Template &amp; Typography</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3.5">
              <div>
                <Label>Document Title</Label>
                <Input
                  value={doc.title}
                  onChange={(e) => setDoc({ ...doc, title: e.target.value })}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <Label>Template</Label>
                  <Select
                    value={doc.templateId}
                    onChange={(e) => setDoc({ ...doc, templateId: e.target.value })}
                  >
                    {filteredTemplates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <Label>Font Family</Label>
                  <Select
                    value={doc.styleConfig.fontFamily}
                    onChange={(e) =>
                      setDoc({
                        ...doc,
                        styleConfig: {
                          ...doc.styleConfig,
                          fontFamily: e.target.value as DocumentStyleConfig['fontFamily'],
                        },
                      })
                    }
                  >
                    <option value="Plus Jakarta Sans">Plus Jakarta Sans</option>
                    <option value="DM Sans">DM Sans</option>
                    <option value="Source Serif 4">Source Serif 4</option>
                    <option value="Lora">Lora</option>
                    <option value="JetBrains Mono">JetBrains Mono</option>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <Label>Font Size ({doc.styleConfig.fontSizePt}pt)</Label>
                  <Input
                    type="range"
                    min={9.5}
                    max={12}
                    step={0.5}
                    value={doc.styleConfig.fontSizePt}
                    onChange={(e) =>
                      setDoc({
                        ...doc,
                        styleConfig: { ...doc.styleConfig, fontSizePt: parseFloat(e.target.value) },
                      })
                    }
                    className="px-0"
                  />
                </div>
                <div>
                  <Label>Line Height ({doc.styleConfig.lineHeight})</Label>
                  <Input
                    type="range"
                    min={1.25}
                    max={1.65}
                    step={0.05}
                    value={doc.styleConfig.lineHeight}
                    onChange={(e) =>
                      setDoc({
                        ...doc,
                        styleConfig: { ...doc.styleConfig, lineHeight: parseFloat(e.target.value) },
                      })
                    }
                    className="px-0"
                  />
                </div>
                <div>
                  <Label>Spacing ({doc.styleConfig.sectionSpacingPx}px)</Label>
                  <Input
                    type="range"
                    min={10}
                    max={28}
                    step={2}
                    value={doc.styleConfig.sectionSpacingPx}
                    onChange={(e) =>
                      setDoc({
                        ...doc,
                        styleConfig: { ...doc.styleConfig, sectionSpacingPx: parseInt(e.target.value, 10) },
                      })
                    }
                    className="px-0"
                  />
                </div>
              </div>

              <div>
                <Label>Section Order</Label>
                <div className="space-y-1.5 max-h-44 overflow-y-auto rounded-lg border border-slate-200 p-2 bg-[#F8FAFC]">
                  {doc.styleConfig.sectionOrder.map((sec, idx) => (
                    <div
                      key={sec}
                      className="flex items-center justify-between rounded bg-white px-2.5 py-1.5 text-xs border border-slate-200"
                    >
                      <span className="font-medium text-slate-700">{SECTION_LABELS[sec] || sec}</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => moveSection(idx, -1)}
                          disabled={idx === 0}
                          className="p-1 text-slate-500 hover:text-[#172554] disabled:opacity-30 cursor-pointer"
                          aria-label="Move section up"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveSection(idx, 1)}
                          disabled={idx === doc.styleConfig.sectionOrder.length - 1}
                          className="p-1 text-slate-500 hover:text-[#172554] disabled:opacity-30 cursor-pointer"
                          aria-label="Move section down"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Personal Info & Summary */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Header &amp; Summary</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input
                  placeholder="Full Name"
                  value={doc.content.personalInfo.fullName}
                  onChange={(e) =>
                    setDoc({
                      ...doc,
                      content: {
                        ...doc.content,
                        personalInfo: { ...doc.content.personalInfo, fullName: e.target.value },
                      },
                    })
                  }
                />
                <Input
                  placeholder="Headline"
                  value={doc.content.personalInfo.headline || ''}
                  onChange={(e) =>
                    setDoc({
                      ...doc,
                      content: {
                        ...doc.content,
                        personalInfo: { ...doc.content.personalInfo, headline: e.target.value },
                      },
                    })
                  }
                />
                <Input
                  placeholder="Email"
                  value={doc.content.personalInfo.email}
                  onChange={(e) =>
                    setDoc({
                      ...doc,
                      content: {
                        ...doc.content,
                        personalInfo: { ...doc.content.personalInfo, email: e.target.value },
                      },
                    })
                  }
                />
                <Input
                  placeholder="Phone"
                  value={doc.content.personalInfo.phone}
                  onChange={(e) =>
                    setDoc({
                      ...doc,
                      content: {
                        ...doc.content,
                        personalInfo: { ...doc.content.personalInfo, phone: e.target.value },
                      },
                    })
                  }
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <Label className="mb-0">
                    {doc.documentType === 'RESUME' ? 'Professional Summary' : 'Personal & Professional Profile'}
                  </Label>
                  <button
                    type="button"
                    onClick={handlePolishSummary}
                    disabled={polishing}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#6D5AE6] hover:underline cursor-pointer disabled:opacity-50"
                  >
                    {polishing ? (
                      <Loader2 className="h-3.5 w-3.5 motion-safe:animate-spin motion-reduce:animate-none" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    {polishing ? 'Polishing...' : 'Polish with AI'}
                  </button>
                </div>
                <Textarea
                  rows={4}
                  value={
                    doc.documentType === 'RESUME'
                      ? (doc.content as ResumeContent).summary
                      : (doc.content as CVContent).profile
                  }
                  onChange={(e) => {
                    const val = e.target.value;
                    if (doc.documentType === 'RESUME') {
                      setDoc({ ...doc, content: { ...(doc.content as ResumeContent), summary: val } });
                    } else {
                      setDoc({ ...doc, content: { ...(doc.content as CVContent), profile: val } });
                    }
                  }}
                />
              </div>
            </CardContent>
          </Card>

          {/* Resume-Specific Section Editors */}
          {doc.documentType === 'RESUME' && (
            <>
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">Skills</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div>
                    <Label>Technical Skills (comma-separated)</Label>
                    <Input
                      value={(doc.content as ResumeContent).skills.technical.join(', ')}
                      onChange={(e) => {
                        const res = doc.content as ResumeContent;
                        setDoc({
                          ...doc,
                          content: {
                            ...res,
                            skills: {
                              ...res.skills,
                              technical: e.target.value.split(',').map((s) => s.trim()).filter(Boolean),
                            },
                          },
                        });
                      }}
                    />
                  </div>
                  <div>
                    <Label>Soft Skills (comma-separated)</Label>
                    <Input
                      value={(doc.content as ResumeContent).skills.soft.join(', ')}
                      onChange={(e) => {
                        const res = doc.content as ResumeContent;
                        setDoc({
                          ...doc,
                          content: {
                            ...res,
                            skills: {
                              ...res.skills,
                              soft: e.target.value.split(',').map((s) => s.trim()).filter(Boolean),
                            },
                          },
                        });
                      }}
                    />
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex-row items-center justify-between pb-3">
                  <CardTitle className="text-base">Experience Entries</CardTitle>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const res = doc.content as ResumeContent;
                      setDoc({
                        ...doc,
                        content: {
                          ...res,
                          experience: [
                            ...res.experience,
                            {
                              id: `exp_${Date.now()}`,
                              role: 'New Role',
                              company: 'Company',
                              startDate: '2024',
                              endDate: 'Present',
                              bullets: ['Key accomplishment'],
                            },
                          ],
                        },
                      });
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" /> Add
                  </Button>
                </CardHeader>
                <CardContent className="space-y-4">
                  {(doc.content as ResumeContent).experience.map((exp) => (
                    <div key={exp.id} className="rounded-lg border border-slate-200 p-3 space-y-2">
                      <div className="flex justify-between items-center">
                        <span className="text-xs font-semibold text-slate-500">{exp.role || 'Role'}</span>
                        <button
                          type="button"
                          onClick={() => {
                            const res = doc.content as ResumeContent;
                            setDoc({
                              ...doc,
                              content: { ...res, experience: res.experience.filter((x) => x.id !== exp.id) },
                            });
                          }}
                          className="text-xs text-red-600 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <Input
                          value={exp.role}
                          placeholder="Role"
                          onChange={(e) => {
                            const res = doc.content as ResumeContent;
                            setDoc({
                              ...doc,
                              content: {
                                ...res,
                                experience: res.experience.map((x) =>
                                  x.id === exp.id ? { ...x, role: e.target.value } : x,
                                ),
                              },
                            });
                          }}
                        />
                        <Input
                          value={exp.company}
                          placeholder="Company"
                          onChange={(e) => {
                            const res = doc.content as ResumeContent;
                            setDoc({
                              ...doc,
                              content: {
                                ...res,
                                experience: res.experience.map((x) =>
                                  x.id === exp.id ? { ...x, company: e.target.value } : x,
                                ),
                              },
                            });
                          }}
                        />
                      </div>
                      <Textarea
                        rows={3}
                        value={exp.bullets.join('\n')}
                        onChange={(e) => {
                          const res = doc.content as ResumeContent;
                          setDoc({
                            ...doc,
                            content: {
                              ...res,
                              experience: res.experience.map((x) =>
                                x.id === exp.id ? { ...x, bullets: e.target.value.split('\n') } : x,
                              ),
                            },
                          });
                        }}
                      />
                    </div>
                  ))}
                </CardContent>
              </Card>
            </>
          )}

          {/* CV-Specific Section Editors */}
          {doc.documentType === 'CV' && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">CV Academic, Employment &amp; Skills</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <Label>Skills &amp; Methods (comma-separated)</Label>
                  <Input
                    value={(doc.content as CVContent).additional.skills.join(', ')}
                    onChange={(e) => {
                      const cv = doc.content as CVContent;
                      setDoc({
                        ...doc,
                        content: {
                          ...cv,
                          additional: {
                            ...cv.additional,
                            skills: e.target.value.split(',').map((s) => s.trim()).filter(Boolean),
                          },
                        },
                      });
                    }}
                  />
                </div>
                <div>
                  <Label>Honors &amp; Awards (one per line)</Label>
                  <Textarea
                    rows={3}
                    value={(doc.content as CVContent).awards.join('\n')}
                    onChange={(e) => {
                      const cv = doc.content as CVContent;
                      setDoc({ ...doc, content: { ...cv, awards: e.target.value.split('\n') } });
                    }}
                  />
                </div>
                <div>
                  <Label>Professional Activities (one per line)</Label>
                  <Textarea
                    rows={3}
                    value={(doc.content as CVContent).professionalActivities.join('\n')}
                    onChange={(e) => {
                      const cv = doc.content as CVContent;
                      setDoc({
                        ...doc,
                        content: { ...cv, professionalActivities: e.target.value.split('\n') },
                      });
                    }}
                  />
                </div>
              </CardContent>
            </Card>
          )}
        </div>

        {/* Right Live Document Preview */}
        <div
          className={`lg:col-span-7 rounded-xl border border-slate-200 bg-slate-100/75 p-4 sm:p-6 ${
            mobileTab === 'edit' ? 'hidden lg:block' : ''
          }`}
        >
          <DocumentPreview
            documentType={doc.documentType}
            templateId={doc.templateId}
            content={doc.content}
            styleConfig={doc.styleConfig}
            isPaid={isPaid}
            watermarkText={`PREVIEW · ${user.email} · ${doc.id.slice(-8).toUpperCase()}`}
          />
        </div>
      </div>

      {/* Order Summary & Razorpay Checkout Modal */}
      <Dialog
        open={checkoutOpen}
        onClose={() => !paying && setCheckoutOpen(false)}
        title="Order Summary"
        description="Complete checkout via Razorpay to unlock selectable-text PDF downloads."
      >
        <div className="space-y-4">
          <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-4 space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-600">Document</span>
              <span className="font-medium text-[#172554]">{doc.title}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Format</span>
              <span className="font-medium text-slate-800">{doc.documentType}</span>
            </div>
            <div className="flex justify-between pt-2 border-t border-slate-200">
              <span className="font-semibold text-[#172554]">Total Payable</span>
              <span className="font-mono text-lg font-bold text-[#172554] tabular-nums">
                {formatInrFromPaise(activePricePaise)}
              </span>
            </div>
          </div>

          <p className="text-xs text-slate-500 leading-relaxed">
            Price is calculated on the server. After payment, Razorpay signatures are verified server-side before unlocking your private PDF.
          </p>

          <div className="flex justify-end gap-2.5">
            <Button variant="outline" onClick={() => setCheckoutOpen(false)} disabled={paying}>
              Cancel
            </Button>
            <Button onClick={handleCheckout} disabled={paying}>
              {paying && <Loader2 className="h-4 w-4 motion-safe:animate-spin motion-reduce:animate-none" />}
              {paying ? 'Processing Checkout...' : `Pay ${formatInrFromPaise(activePricePaise)} via Razorpay`}
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
