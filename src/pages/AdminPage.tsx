import * as React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Loader2, Lock, RotateCcw, ShieldAlert } from 'lucide-react';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { Skeleton, Switch } from '../components/ui/dialog';
import { Input, Label } from '../components/ui/inputs';
import { apiFetch, setAuthToken } from '../lib/api';
import { formatInrFromPaise } from '../lib/utils';
import type { PricingItem, TemplateDefinition, UserSession } from '../../shared/types';

interface AdminOverviewResponse {
  metrics: {
    totalRevenuePaise: number;
    todayRevenuePaise: number;
    monthlyRevenuePaise: number;
    successfulTransactions: number;
    resumeSalesCount: number;
    cvSalesCount: number;
    resumeRevenuePaise: number;
    cvRevenuePaise: number;
    totalUsers: number;
    totalDocuments: number;
    totalAtsChecks: number;
  };
  dailySeries: { date: string; revenueInr: number; resumeSales: number; cvSales: number }[];
  monthlySeries: { month: string; revenueInr: number; count: number }[];
}

export function AdminPage({
  user,
  adminClaimRequired,
  adminEmailHint,
  pricing,
  onAdminClaimed,
  onAdminLoggedIn,
  onLogout,
  onPricingUpdated,
  onTemplatesUpdated,
}: {
  user: UserSession | null;
  adminClaimRequired: boolean;
  adminEmailHint: string | null;
  pricing: PricingItem[];
  onAdminClaimed: (u: UserSession) => void;
  onAdminLoggedIn: (u: UserSession) => void;
  onLogout: () => void;
  onPricingUpdated: () => void;
  onTemplatesUpdated: () => void;
}) {
  const [claimName, setClaimName] = React.useState('');
  const [claimEmail, setClaimEmail] = React.useState('');
  const [claimPassword, setClaimPassword] = React.useState('');
  const [claimError, setClaimError] = React.useState<string | null>(null);
  const [claiming, setClaiming] = React.useState(false);

  const [loginEmail, setLoginEmail] = React.useState('');
  const [loginPassword, setLoginPassword] = React.useState('');
  const [loginError, setLoginError] = React.useState<string | null>(null);
  const [loggingIn, setLoggingIn] = React.useState(false);

  const [tab, setTab] = React.useState<'overview' | 'payments' | 'users' | 'documents' | 'pricing' | 'templates'>(
    'overview',
  );
  const [overview, setOverview] = React.useState<AdminOverviewResponse | null>(null);
  const [payments, setPayments] = React.useState<any[]>([]);
  const [users, setUsers] = React.useState<any[]>([]);
  const [documents, setDocuments] = React.useState<any[]>([]);
  const [templates, setTemplates] = React.useState<TemplateDefinition[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const [resumePriceInr, setResumePriceInr] = React.useState(
    String((pricing.find((p) => p.documentType === 'RESUME')?.pricePaise ?? 4900) / 100),
  );
  const [cvPriceInr, setCvPriceInr] = React.useState(
    String((pricing.find((p) => p.documentType === 'CV')?.pricePaise ?? 9900) / 100),
  );
  const [pricingMsg, setPricingMsg] = React.useState<string | null>(null);

  const loadAdminData = React.useCallback(async () => {
    if (!user || user.role !== 'ADMIN') return;
    setLoading(true);
    setError(null);
    try {
      const [ov, pay, usr, doc, tpl] = await Promise.all([
        apiFetch<AdminOverviewResponse>('/api/admin/overview'),
        apiFetch<{ payments: any[] }>('/api/admin/payments'),
        apiFetch<{ users: any[] }>('/api/admin/users'),
        apiFetch<{ documents: any[] }>('/api/admin/documents'),
        apiFetch<{ templates: TemplateDefinition[] }>('/api/admin/templates'),
      ]);
      setOverview(ov);
      setPayments(pay.payments);
      setUsers(usr.users);
      setDocuments(doc.documents);
      setTemplates(tpl.templates);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin metrics.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  React.useEffect(() => {
    loadAdminData();
  }, [loadAdminData]);

  const handleClaimAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setClaimError(null);
    setClaiming(true);
    try {
      const res = await apiFetch<{ token: string; user: UserSession }>('/api/auth/admin-claim', {
        method: 'POST',
        body: JSON.stringify({ name: claimName, email: claimEmail, password: claimPassword }),
      });
      setAuthToken(res.token);
      onAdminClaimed(res.user);
    } catch (err) {
      setClaimError(err instanceof Error ? err.message : 'Failed to claim admin access.');
    } finally {
      setClaiming(false);
    }
  };

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoggingIn(true);
    try {
      const res = await apiFetch<{ token: string; user: UserSession }>('/api/auth/admin-login', {
        method: 'POST',
        body: JSON.stringify({ email: loginEmail, password: loginPassword }),
      });
      setAuthToken(res.token);
      setLoginPassword('');
      onAdminLoggedIn(res.user);
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Administrator sign-in failed.');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleSavePricing = async (e: React.FormEvent) => {
    e.preventDefault();
    setPricingMsg(null);
    try {
      await apiFetch('/api/admin/pricing', {
        method: 'PUT',
        body: JSON.stringify({
          resumePriceInr: Number(resumePriceInr),
          cvPriceInr: Number(cvPriceInr),
        }),
      });
      setPricingMsg('Pricing updated across checkout and landing pages.');
      onPricingUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update pricing.');
    }
  };

  const handleToggleTemplate = async (tpl: TemplateDefinition) => {
    try {
      await apiFetch(`/api/admin/templates/${tpl.id}`, {
        method: 'PUT',
        body: JSON.stringify({ isActive: !tpl.isActive }),
      });
      setTemplates((prev) =>
        prev.map((t) => (t.id === tpl.id ? { ...t, isActive: !t.isActive } : t)),
      );
      onTemplatesUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update template.');
    }
  };

  // First-run secure admin bootstrap form when no admin exists yet
  if (adminClaimRequired && (!user || user.role !== 'ADMIN')) {
    return (
      <div className="mx-auto max-w-[480px] px-4 py-14">
        <Card>
          <CardHeader>
            <CardTitle>Initialize First Administrator</CardTitle>
            <CardDescription>
              No administrator account has been set up yet. Claim the first admin account now; this route locks permanently once claimed.
              {adminEmailHint ? ` Restricted to configured ADMIN_EMAIL (${adminEmailHint}).` : ''}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleClaimAdmin} className="space-y-4">
              <div>
                <Label>Admin Full Name</Label>
                <Input required value={claimName} onChange={(e) => setClaimName(e.target.value)} placeholder="Platform Owner" />
              </div>
              <div>
                <Label>Admin Email</Label>
                <Input required type="email" value={claimEmail} onChange={(e) => setClaimEmail(e.target.value)} placeholder="admin@example.com" />
              </div>
              <div>
                <Label>Admin Password (min 10 characters)</Label>
                <Input required type="password" minLength={10} value={claimPassword} onChange={(e) => setClaimPassword(e.target.value)} />
              </div>
              {claimError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                  {claimError}
                </div>
              )}
              <Button type="submit" className="w-full" disabled={claiming}>
                {claiming && <Loader2 className="h-4 w-4 motion-safe:animate-spin motion-reduce:animate-none" />}
                {claiming ? 'Initializing Admin...' : 'Claim Administrator Account'}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!user || user.role !== 'ADMIN') {
    return (
      <div className="mx-auto max-w-[460px] px-4 py-14">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2 text-[#172554]">
              <Lock className="h-5 w-5 text-[#6D5AE6]" />
              <CardTitle>Administrator Login</CardTitle>
            </div>
            <CardDescription>
              Restricted portal for authorized CairnCV administrators. Standard user accounts cannot access admin operations.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {user && user.role !== 'ADMIN' && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="h-4 w-4 text-[#D97706] shrink-0" />
                  <span>
                    Signed in as standard user ({user.email}). Sign in below with an authorized admin account.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onLogout}
                  className="font-medium underline shrink-0 cursor-pointer"
                >
                  Sign Out
                </button>
              </div>
            )}

            <form onSubmit={handleAdminLogin} className="space-y-4">
              <div>
                <Label htmlFor="admin-login-email">Administrator Email</Label>
                <Input
                  id="admin-login-email"
                  required
                  type="email"
                  autoComplete="email"
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="admin@company.com"
                  disabled={loggingIn}
                />
              </div>
              <div>
                <Label htmlFor="admin-login-password">Password</Label>
                <Input
                  id="admin-login-password"
                  required
                  type="password"
                  autoComplete="current-password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="Enter administrator password"
                  disabled={loggingIn}
                />
              </div>
              {loginError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
                  {loginError}
                </div>
              )}
              <Button type="submit" className="w-full" disabled={loggingIn}>
                {loggingIn && <Loader2 className="h-4 w-4 motion-safe:animate-spin motion-reduce:animate-none" />}
                {loggingIn ? 'Verifying Credentials...' : 'Sign In to Admin Dashboard'}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    );
  }

  const comparisonData = overview
    ? [
        {
          type: 'Resume',
          sales: overview.metrics.resumeSalesCount,
          revenueInr: overview.metrics.resumeRevenuePaise / 100,
        },
        {
          type: 'CV',
          sales: overview.metrics.cvSalesCount,
          revenueInr: overview.metrics.cvRevenuePaise / 100,
        },
      ]
    : [];

  return (
    <div className="mx-auto max-w-[1320px] px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#172554]">
            Admin Revenue &amp; Operations
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Live figures aggregated exclusively from verified database payment records.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={loadAdminData} disabled={loading}>
          {loading && <Loader2 className="h-3.5 w-3.5 motion-safe:animate-spin motion-reduce:animate-none" />}
          {loading ? 'Refreshing...' : 'Refresh Data'}
        </Button>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-200/70 p-1 w-fit">
        {(
          [
            ['overview', 'Revenue & Charts'],
            ['pricing', 'Pricing'],
            ['payments', 'Payments'],
            ['documents', 'Documents'],
            ['users', 'Users'],
            ['templates', 'Templates'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`rounded-md px-3.5 py-1.5 text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
              tab === key ? 'bg-white text-[#172554] shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 flex items-center justify-between gap-3">
          <span>{error}</span>
          <Button type="button" variant="outline" size="sm" onClick={loadAdminData} className="bg-white shrink-0">
            <RotateCcw className="h-3.5 w-3.5" />
            Retry
          </Button>
        </div>
      )}

      {loading && !overview && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <Skeleton key={n} className="h-24 w-full rounded-xl" />
            ))}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <Skeleton className="lg:col-span-8 h-72 w-full rounded-xl" />
            <Skeleton className="lg:col-span-4 h-72 w-full rounded-xl" />
          </div>
        </div>
      )}

      {/* Overview & Analytics */}
      {tab === 'overview' && overview && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4">
            {[
              { label: 'Total Revenue', value: formatInrFromPaise(overview.metrics.totalRevenuePaise) },
              { label: "Today's Revenue", value: formatInrFromPaise(overview.metrics.todayRevenuePaise) },
              { label: 'Monthly Revenue', value: formatInrFromPaise(overview.metrics.monthlyRevenuePaise) },
              { label: 'Paid Orders', value: String(overview.metrics.successfulTransactions) },
              { label: 'Resume Sales', value: String(overview.metrics.resumeSalesCount) },
              { label: 'CV Sales', value: String(overview.metrics.cvSalesCount) },
            ].map((kpi) => (
              <Card key={kpi.label}>
                <CardContent className="p-4">
                  <p className="text-xs text-slate-500">{kpi.label}</p>
                  <p className="mt-1.5 font-mono text-2xl font-bold text-[#172554] tabular-nums">
                    {kpi.value}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <Card className="lg:col-span-8">
              <CardHeader>
                <CardTitle>Daily Verified Revenue (INR)</CardTitle>
              </CardHeader>
              <CardContent className="h-72">
                {overview.dailySeries.length === 0 ? (
                  <div className="flex h-full items-center justify-center text-sm text-slate-500">
                    No verified paid transactions recorded yet. Real charts populate automatically upon checkout.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={overview.dailySeries}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Bar dataKey="revenueInr" name="Revenue (INR)" fill="#6D5AE6" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>

            <Card className="lg:col-span-4">
              <CardHeader>
                <CardTitle>Resume vs CV Sales</CardTitle>
              </CardHeader>
              <CardContent className="h-72">
                {overview.metrics.successfulTransactions === 0 ? (
                  <div className="flex h-full items-center justify-center text-sm text-slate-500 text-center">
                    Resume vs CV breakdown will appear once verified purchases occur.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={comparisonData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="type" tick={{ fontSize: 12 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Bar dataKey="revenueInr" name="Revenue (INR)" fill="#172554" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Card>
              <CardContent className="p-4">
                <p className="text-xs text-slate-500">Registered Users</p>
                <p className="mt-1 font-mono text-xl font-semibold text-[#172554] tabular-nums">
                  {overview.metrics.totalUsers}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs text-slate-500">Saved Resumes &amp; CVs</p>
                <p className="mt-1 font-mono text-xl font-semibold text-[#172554] tabular-nums">
                  {overview.metrics.totalDocuments}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs text-slate-500">Saved ATS Checks</p>
                <p className="mt-1 font-mono text-xl font-semibold text-[#172554] tabular-nums">
                  {overview.metrics.totalAtsChecks}
                </p>
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* Pricing Management */}
      {tab === 'pricing' && (
        <Card className="max-w-lg">
          <CardHeader>
            <CardTitle>Dynamic Pricing Management</CardTitle>
            <CardDescription>
              Configure Resume and CV checkout prices in INR. All orders calculate prices on the server.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSavePricing} className="space-y-4">
              <div>
                <Label htmlFor="adm-res-price">Resume Price (INR)</Label>
                <Input
                  id="adm-res-price"
                  type="number"
                  min={1}
                  step="1"
                  required
                  value={resumePriceInr}
                  onChange={(e) => setResumePriceInr(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="adm-cv-price">CV Price (INR)</Label>
                <Input
                  id="adm-cv-price"
                  type="number"
                  min={1}
                  step="1"
                  required
                  value={cvPriceInr}
                  onChange={(e) => setCvPriceInr(e.target.value)}
                />
              </div>
              {pricingMsg && <p className="text-sm text-[#16A34A]">{pricingMsg}</p>}
              <Button type="submit">Update Live Prices</Button>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Payments & Failed Transactions */}
      {tab === 'payments' && (
        <Card>
          <CardHeader>
            <CardTitle>Payment History &amp; Failed Transactions</CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            {payments.length === 0 ? (
              <p className="text-sm text-slate-500 py-6">No payment attempts recorded yet.</p>
            ) : (
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs text-slate-500">
                  <tr>
                    <th className="py-2.5 pr-4">User</th>
                    <th className="py-2.5 pr-4">Type</th>
                    <th className="py-2.5 pr-4">Order ID</th>
                    <th className="py-2.5 pr-4">Amount</th>
                    <th className="py-2.5 pr-4">Status</th>
                    <th className="py-2.5">Details / Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {payments.map((p) => (
                    <tr key={p.id}>
                      <td className="py-2.5 pr-4 text-slate-800">{p.user_email}</td>
                      <td className="py-2.5 pr-4 font-mono text-xs">{p.document_type}</td>
                      <td className="py-2.5 pr-4 font-mono text-xs text-slate-600">{p.razorpay_order_id}</td>
                      <td className="py-2.5 pr-4 font-mono tabular-nums">{formatInrFromPaise(p.amount_paise)}</td>
                      <td
                        className={`py-2.5 pr-4 font-medium text-xs ${
                          p.status === 'PAID'
                            ? 'text-[#16A34A]'
                            : p.status === 'FAILED'
                              ? 'text-red-600'
                              : 'text-[#D97706]'
                        }`}
                      >
                        {p.status}
                      </td>
                      <td className="py-2.5 text-xs text-slate-500">
                        {p.failure_reason || new Date(p.created_at).toLocaleString('en-IN')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>
      )}

      {/* Users List */}
      {tab === 'users' && (
        <Card>
          <CardHeader>
            <CardTitle>Registered Users</CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="py-2.5 pr-4">Name</th>
                  <th className="py-2.5 pr-4">Email</th>
                  <th className="py-2.5 pr-4">Role</th>
                  <th className="py-2.5 pr-4 text-right">Docs</th>
                  <th className="py-2.5 pr-4 text-right">Paid</th>
                  <th className="py-2.5">Joined</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="py-2.5 pr-4 font-medium text-[#172554]">{u.name}</td>
                    <td className="py-2.5 pr-4 text-slate-600">{u.email}</td>
                    <td className="py-2.5 pr-4 font-mono text-xs">{u.role}</td>
                    <td className="py-2.5 pr-4 text-right font-mono tabular-nums">{u.document_count}</td>
                    <td className="py-2.5 pr-4 text-right font-mono tabular-nums">{u.paid_count}</td>
                    <td className="py-2.5 text-xs text-slate-500">
                      {new Date(u.created_at).toLocaleDateString('en-IN')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      {/* Documents List */}
      {tab === 'documents' && (
        <Card>
          <CardHeader>
            <CardTitle>All Created Documents</CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            {documents.length === 0 ? (
              <p className="text-sm text-slate-500 py-6">No resumes or CVs created yet.</p>
            ) : (
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs text-slate-500">
                  <tr>
                    <th className="py-2.5 pr-4">Title</th>
                    <th className="py-2.5 pr-4">Owner</th>
                    <th className="py-2.5 pr-4">Type</th>
                    <th className="py-2.5 pr-4">Role</th>
                    <th className="py-2.5 pr-4">Status</th>
                    <th className="py-2.5">Created</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {documents.map((d) => (
                    <tr key={d.id}>
                      <td className="py-2.5 pr-4 font-medium text-[#172554]">{d.title}</td>
                      <td className="py-2.5 pr-4 text-slate-600">{d.user_email}</td>
                      <td className="py-2.5 pr-4 font-mono text-xs">{d.document_type}</td>
                      <td className="py-2.5 pr-4 text-slate-600">{d.target_role}</td>
                      <td
                        className={`py-2.5 pr-4 text-xs font-medium ${
                          d.payment_status === 'PAID' ? 'text-[#16A34A]' : 'text-[#D97706]'
                        }`}
                      >
                        {d.payment_status}
                      </td>
                      <td className="py-2.5 text-xs text-slate-500">
                        {new Date(d.created_at).toLocaleDateString('en-IN')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>
      )}

      {/* Template Management */}
      {tab === 'templates' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {templates.map((tpl) => (
            <Card key={tpl.id}>
              <CardContent className="p-5 flex items-center justify-between gap-4">
                <div>
                  <h3 className="font-display text-base font-semibold text-[#172554]">{tpl.name}</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {tpl.category} · Supports: {tpl.supportsType}
                  </p>
                  <p className="text-xs text-slate-600 mt-1.5">{tpl.description}</p>
                </div>
                <div className="flex flex-col items-end gap-1.5 shrink-0">
                  <Switch
                    checked={tpl.isActive}
                    onCheckedChange={() => handleToggleTemplate(tpl)}
                    label={`Toggle ${tpl.name}`}
                  />
                  <span className="text-xs text-slate-500">{tpl.isActive ? 'Active' : 'Hidden'}</span>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
