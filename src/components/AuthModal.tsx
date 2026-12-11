import * as React from 'react';
import { Loader2 } from 'lucide-react';
import { Dialog } from './ui/dialog';
import { Button } from './ui/button';
import { Input, Label } from './ui/inputs';
import { apiFetch, setAuthToken } from '../lib/api';
import type { UserSession } from '../../shared/types';

export function AuthModal({
  open,
  onClose,
  onAuthenticated,
  googleEnabled,
}: {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (user: UserSession) => void;
  googleEnabled: boolean;
}) {
  const [mode, setMode] = React.useState<'login' | 'register'>('login');
  const [name, setName] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const payload = mode === 'login' ? { email, password } : { name, email, password };
      const res = await apiFetch<{ token: string; user: UserSession }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={mode === 'login' ? 'Sign in to CairnCV' : 'Create your CairnCV account'}
      description="Save drafts, customize templates, and download verified PDFs."
    >
      <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 mb-5">
        <button
          type="button"
          onClick={() => {
            setMode('login');
            setError(null);
          }}
          className={`flex-1 rounded-md py-1.5 text-sm font-medium transition-colors cursor-pointer ${
            mode === 'login' ? 'bg-white text-[#172554] shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Sign In
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('register');
            setError(null);
          }}
          className={`flex-1 rounded-md py-1.5 text-sm font-medium transition-colors cursor-pointer ${
            mode === 'register' ? 'bg-white text-[#172554] shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Create Account
        </button>
      </div>

      {googleEnabled && (
        <div className="mb-5">
          <Button
            variant="outline"
            className="w-full"
            onClick={() => {
              window.location.href = '/api/auth/google';
            }}
          >
            Continue with Google
          </Button>
          <div className="relative my-4 flex items-center">
            <div className="flex-grow border-t border-slate-200" />
            <span className="mx-3 text-xs text-slate-400">or continue with email</span>
            <div className="flex-grow border-t border-slate-200" />
          </div>
        </div>
      )}

      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        {mode === 'register' && (
          <div>
            <Label htmlFor="auth-name">Full Name</Label>
            <Input
              id="auth-name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Aarav Mehta"
            />
          </div>
        )}
        <div>
          <Label htmlFor="auth-email">Email Address</Label>
          <Input
            id="auth-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
          />
        </div>
        <div>
          <Label htmlFor="auth-password">Password</Label>
          <Input
            id="auth-password"
            type="password"
            required
            minLength={mode === 'register' ? 8 : 1}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={mode === 'register' ? 'Minimum 8 characters' : 'Enter your password'}
          />
        </div>
        <Button type="submit" className="w-full" disabled={loading}>
          {loading && <Loader2 className="h-4 w-4 motion-safe:animate-spin motion-reduce:animate-none" />}
          {loading
            ? mode === 'login'
              ? 'Signing In...'
              : 'Creating Account...'
            : mode === 'login'
              ? 'Sign In'
              : 'Create Account'}
        </Button>
      </form>
    </Dialog>
  );
}
