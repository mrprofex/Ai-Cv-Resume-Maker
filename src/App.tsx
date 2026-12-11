import * as React from 'react';
import { AuthModal } from './components/AuthModal';
import { Button } from './components/ui/button';
import { apiFetch, setAuthToken } from './lib/api';
import { AdminPage } from './pages/AdminPage';
import { AtsCheckerPage } from './pages/AtsCheckerPage';
import { CreateWizardPage } from './pages/CreateWizardPage';
import { DashboardPage } from './pages/DashboardPage';
import { EditorPage } from './pages/EditorPage';
import { LandingPage } from './pages/LandingPage';
import type { DocumentType, PricingItem, TemplateDefinition, UserSession } from '../shared/types';

type AppView = 'landing' | 'ats' | 'create' | 'editor' | 'dashboard' | 'admin';

export default function App() {
  const [mobileNavOpen, setMobileNavOpen] = React.useState(false);
  const [view, setView] = React.useState<AppView>(() => {
    if (typeof window !== 'undefined') {
      if (window.location.pathname === '/admin' || window.location.hash === '#/admin') {
        return 'admin';
      }
      const params = new URLSearchParams(window.location.search);
      const qView = params.get('view') as AppView | null;
      if (qView && ['landing', 'ats', 'create', 'dashboard', 'admin'].includes(qView)) {
        return qView;
      }
    }
    return 'landing';
  });

  const [user, setUser] = React.useState<UserSession | null>(null);
  const [authModalOpen, setAuthModalOpen] = React.useState(false);
  const [googleEnabled, setGoogleEnabled] = React.useState(false);
  const [adminClaimRequired, setAdminClaimRequired] = React.useState(false);
  const [adminEmailHint, setAdminEmailHint] = React.useState<string | null>(null);

  const [pricing, setPricing] = React.useState<PricingItem[]>([
    { documentType: 'RESUME', pricePaise: 4900, currency: 'INR', updatedAt: '' },
    { documentType: 'CV', pricePaise: 9900, currency: 'INR', updatedAt: '' },
  ]);
  const [templates, setTemplates] = React.useState<TemplateDefinition[]>([]);

  const [wizardDocType, setWizardDocType] = React.useState<DocumentType>('RESUME');
  const [wizardRole, setWizardRole] = React.useState<string>('');
  const [editorTarget, setEditorTarget] = React.useState<{
    docType: DocumentType;
    docId: string;
  } | null>(null);

  const loadBootstrap = React.useCallback(async () => {
    try {
      const [meRes, provRes, priceRes, tplRes] = await Promise.all([
        apiFetch<{ user: UserSession | null }>('/api/auth/me'),
        apiFetch<{
          googleEnabled: boolean;
          adminClaimRequired: boolean;
          adminEmailHint: string | null;
        }>('/api/auth/providers'),
        apiFetch<{ pricing: PricingItem[] }>('/api/pricing'),
        apiFetch<{ templates: TemplateDefinition[] }>('/api/templates'),
      ]);
      setUser(meRes.user);
      setGoogleEnabled(provRes.googleEnabled);
      setAdminClaimRequired(provRes.adminClaimRequired);
      setAdminEmailHint(provRes.adminEmailHint);
      if (priceRes.pricing.length > 0) setPricing(priceRes.pricing);
      setTemplates(tplRes.templates);
    } catch (err) {
      console.error('Bootstrap error:', err);
    }
  }, []);

  React.useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap]);

  React.useEffect(() => {
    const onPopState = () => {
      if (window.location.pathname === '/admin' || window.location.hash === '#/admin') {
        setView('admin');
      } else {
        setView((prev) => (prev === 'admin' ? 'landing' : prev));
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateTo = (next: AppView, opts?: { docType?: DocumentType; role?: string; scrollAnchor?: string }) => {
    if (opts?.docType) setWizardDocType(opts.docType);
    if (opts?.role !== undefined) setWizardRole(opts.role);
    setMobileNavOpen(false);
    setView(next);
    if (typeof window !== 'undefined') {
      const targetPath = next === 'admin' ? '/admin' : '/';
      if (window.location.pathname !== targetPath) {
        window.history.pushState({}, '', targetPath);
      }
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (next === 'landing' && opts?.scrollAnchor) {
      setTimeout(() => {
        document.getElementById(opts.scrollAnchor!)?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    }
  };

  const handleLogout = async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => null);
    setAuthToken(null);
    setUser(null);
    navigateTo('landing');
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A]">
      {/* Strict 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-8 px-4 sm:px-6 py-3.5">
          {/* Zone 1: Single-element brand wordmark */}
          <button
            type="button"
            onClick={() => navigateTo('landing')}
            className="font-display text-lg font-bold tracking-tight text-[#172554] whitespace-nowrap shrink-0 cursor-pointer"
          >
            CairnCV
          </button>

          {/* Zone 2: 4–5 concise single-line text links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <button
              type="button"
              onClick={() => navigateTo('ats')}
              className={`whitespace-nowrap shrink-0 hover:text-[#172554] hover:underline underline-offset-4 cursor-pointer ${
                view === 'ats' ? 'text-[#172554] font-semibold' : ''
              }`}
            >
              ATS Checker
            </button>
            <button
              type="button"
              onClick={() => navigateTo('create', { docType: 'RESUME' })}
              className={`whitespace-nowrap shrink-0 hover:text-[#172554] hover:underline underline-offset-4 cursor-pointer ${
                view === 'create' ? 'text-[#172554] font-semibold' : ''
              }`}
            >
              Create
            </button>
            <button
              type="button"
              onClick={() => navigateTo('landing', { scrollAnchor: 'templates' })}
              className="whitespace-nowrap shrink-0 hover:text-[#172554] hover:underline underline-offset-4 cursor-pointer"
            >
              Templates
            </button>
            <button
              type="button"
              onClick={() => navigateTo('landing', { scrollAnchor: 'pricing' })}
              className="whitespace-nowrap shrink-0 hover:text-[#172554] hover:underline underline-offset-4 cursor-pointer"
            >
              Pricing
            </button>
            {user?.role === 'ADMIN' && (
              <button
                type="button"
                onClick={() => navigateTo('admin')}
                className={`whitespace-nowrap shrink-0 hover:text-[#172554] hover:underline underline-offset-4 cursor-pointer ${
                  view === 'admin' ? 'text-[#6D5AE6] font-semibold' : ''
                }`}
              >
                Admin
              </button>
            )}
          </nav>

          {/* Zone 3: 1 primary action + mobile menu toggle */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen((o) => !o)}
              className="md:hidden rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Menu
            </button>
            {user ? (
              <Button size="sm" variant="navy" onClick={() => navigateTo('dashboard')}>
                Dashboard
              </Button>
            ) : (
              <Button size="sm" onClick={() => setAuthModalOpen(true)}>
                Sign In
              </Button>
            )}
          </div>
        </div>

        {mobileNavOpen && (
          <div className="md:hidden border-t border-slate-200 bg-white px-4 py-3 flex flex-col gap-2 text-sm font-medium text-slate-700">
            <button type="button" onClick={() => navigateTo('ats')} className="py-1.5 text-left">
              ATS Checker
            </button>
            <button type="button" onClick={() => navigateTo('create', { docType: 'RESUME' })} className="py-1.5 text-left">
              Create Resume / CV
            </button>
            <button type="button" onClick={() => navigateTo('landing', { scrollAnchor: 'templates' })} className="py-1.5 text-left">
              Templates
            </button>
            <button type="button" onClick={() => navigateTo('landing', { scrollAnchor: 'pricing' })} className="py-1.5 text-left">
              Pricing
            </button>
            {user?.role === 'ADMIN' && (
              <button type="button" onClick={() => navigateTo('admin')} className="py-1.5 text-left text-[#6D5AE6]">
                Admin Dashboard
              </button>
            )}
          </div>
        )}
      </header>

      {/* Main View Switcher */}
      {view === 'landing' && (
        <LandingPage
          pricing={pricing}
          templates={templates}
          onNavigate={(target, presetDocType) => {
            if (target === 'ats') navigateTo('ats');
            else if (target === 'create') navigateTo('create', { docType: presetDocType || 'RESUME' });
            else if (target === 'dashboard') {
              if (user) navigateTo('dashboard');
              else setAuthModalOpen(true);
            }
          }}
          onAdminLogin={() => navigateTo('admin')}
        />
      )}

      {view === 'ats' && (
        <AtsCheckerPage
          onStartBuilding={(docType, targetRole) => {
            navigateTo('create', { docType, role: targetRole || '' });
          }}
        />
      )}

      {view === 'create' && (
        <CreateWizardPage
          user={user}
          initialDocType={wizardDocType}
          initialRole={wizardRole}
          onRequireAuth={() => setAuthModalOpen(true)}
          onCreated={(docType, docId) => {
            setEditorTarget({ docType, docId });
            navigateTo('editor');
          }}
        />
      )}

      {view === 'editor' && user && editorTarget && (
        <EditorPage
          user={user}
          docType={editorTarget.docType}
          docId={editorTarget.docId}
          templates={templates}
          pricing={pricing}
          onBack={() => navigateTo('dashboard')}
        />
      )}

      {view === 'dashboard' &&
        (user ? (
          <DashboardPage
            user={user}
            onUserUpdated={(next) => {
              setUser(next);
              if (!next) navigateTo('landing');
            }}
            onLogout={handleLogout}
            onOpenEditor={(docType, docId) => {
              setEditorTarget({ docType, docId });
              navigateTo('editor');
            }}
            onCreateNew={(docType) => navigateTo('create', { docType })}
          />
        ) : (
          <div className="mx-auto max-w-md px-4 py-20 text-center">
            <h1 className="font-display text-2xl font-bold text-[#172554]">Sign in to access your dashboard</h1>
            <p className="mt-2 text-sm text-slate-600">
              Manage your saved resumes, CVs, and verified PDF downloads.
            </p>
            <Button className="mt-6" onClick={() => setAuthModalOpen(true)}>
              Sign In
            </Button>
          </div>
        ))}

      {view === 'admin' && (
        <AdminPage
          user={user}
          adminClaimRequired={adminClaimRequired}
          adminEmailHint={adminEmailHint}
          pricing={pricing}
          onAdminClaimed={(u) => {
            setUser(u);
            setAdminClaimRequired(false);
          }}
          onAdminLoggedIn={(u) => {
            setUser(u);
            loadBootstrap();
          }}
          onLogout={async () => {
            await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => null);
            setAuthToken(null);
            setUser(null);
          }}
          onPricingUpdated={() => loadBootstrap()}
          onTemplatesUpdated={() => loadBootstrap()}
        />
      )}

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        googleEnabled={googleEnabled}
        onAuthenticated={(u) => {
          setUser(u);
          loadBootstrap();
        }}
      />
    </div>
  );
}
