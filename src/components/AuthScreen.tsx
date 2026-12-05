import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, Lock, Mail, Moon, Sun, User } from 'lucide-react';
import { apiRequest, ApiError, setSessionToken } from '../services/api.ts';
import { connectGoogleWorkspace } from '../services/googleAuth.ts';
import type { SystemHealth, UserProfile } from '../types/assistant.ts';
import { GoogleSignInButton } from './GoogleSignInButton.tsx';
import { PWAInstallButton } from './PWAControls.tsx';

interface AuthScreenProps {
  health: SystemHealth | null;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onAuthenticated: (user: UserProfile, googleEmail?: string | null) => void;
  onRetryHealth: () => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  health,
  theme,
  onToggleTheme,
  onAuthenticated,
  onRetryHealth,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dbConnected = health?.database.connected ?? true;
  const dbPending = health ? !health.database.configured : false;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const endpoint = mode === 'register' ? '/api/auth/register' : '/api/auth/login';
      const body =
        mode === 'register'
          ? { name: name.trim(), email: email.trim(), password }
          : { email: email.trim(), password };

      const data = await apiRequest<{ token: string; user: UserProfile }>(endpoint, {
        method: 'POST',
        body,
      });

      setSessionToken(data.token);
      onAuthenticated(data.user);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Unable to complete sign-in. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setGoogleLoading(true);
    try {
      const googleAuth = await connectGoogleWorkspace();
      const data = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/google', {
        method: 'POST',
        body: { googleAccessToken: googleAuth.accessToken },
      });
      setSessionToken(data.token);
      onAuthenticated(data.user, googleAuth.email);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Google sign-in was cancelled or could not be completed.'
      );
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#f8fafc] dark:bg-[#090d16] text-slate-900 dark:text-slate-100">
      <header className="flex items-center justify-between gap-8 px-6 py-4 border-b border-slate-200 dark:border-slate-800/80">
        <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
          <img
            src="/icon.svg"
            alt="JARVIS mark"
            className="h-7 w-7 rounded-md"
          />
          <span className="text-base font-semibold tracking-tight">JARVIS</span>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <PWAInstallButton compact />
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label="Toggle color theme"
            className="rounded-lg border border-slate-200 dark:border-slate-800 p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80 transition-colors"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </header>

      <main className="flex-1 grid lg:grid-cols-12 max-w-6xl w-full mx-auto px-6 py-10 lg:py-16 gap-12 items-center">
        <section className="lg:col-span-6 space-y-6">
          <p className="text-xs font-medium text-sky-600 dark:text-sky-400">
            Personal AI Command Workspace
          </p>
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-semibold tracking-tight text-slate-900 dark:text-slate-50 leading-[1.12]">
            Your private assistant for voice, research, memory, and daily execution.
          </h1>
          <p className="text-base text-slate-600 dark:text-slate-400 leading-relaxed max-w-xl">
            Ask complex questions in English or Hindi, run multi-step productivity tools, search your uploaded documents, and coordinate Google Calendar, Gmail, and Drive with explicit approval before every sensitive action.
          </p>

          <div className="grid sm:grid-cols-2 gap-x-8 gap-y-4 pt-4 border-t border-slate-200 dark:border-slate-800/80 text-sm">
            <div>
              <h2 className="font-semibold text-slate-900 dark:text-slate-100">
                Verified Task Execution
              </h2>
              <p className="mt-1 text-slate-600 dark:text-slate-400">
                Real reminders, study tasks, web search, calculations, and Workspace actions with confirmation prompts.
              </p>
            </div>
            <div>
              <h2 className="font-semibold text-slate-900 dark:text-slate-100">
                Persistent Personal Memory
              </h2>
              <p className="mt-1 text-slate-600 dark:text-slate-400">
                User-isolated conversations, preferences, and PDF/DOCX/TXT intelligence saved securely to your account.
              </p>
            </div>
          </div>
        </section>

        <section className="lg:col-span-6 w-full max-w-md lg:ml-auto">
          {!dbConnected && (
            <div className="mb-5 rounded-xl border border-amber-500/35 bg-amber-50 dark:bg-amber-950/30 p-4 text-sm">
              <div className="flex items-start gap-3">
                <AlertCircle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-1.5">
                  <p className="font-semibold text-amber-900 dark:text-amber-200">
                    {dbPending
                      ? 'MongoDB Atlas configuration pending'
                      : 'Unable to reach MongoDB Atlas'}
                  </p>
                  <p className="text-xs leading-relaxed text-amber-800 dark:text-amber-300/90">
                    {dbPending
                      ? 'Add MONGODB_URI in Settings > Secrets to connect your MongoDB Atlas cluster and enable account sign-in, persistent chat history, tasks, and memories.'
                      : health?.database.error ||
                        'Check your MONGODB_URI secret and ensure your MongoDB Atlas network access list allows connections.'}
                  </p>
                  <button
                    type="button"
                    onClick={onRetryHealth}
                    className="mt-1 text-xs font-medium text-amber-900 dark:text-amber-200 underline underline-offset-2 hover:opacity-80"
                  >
                    Re-check connection
                  </button>
                </div>
              </div>
            </div>
          )}

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101726] p-7">
            <div className="flex items-center justify-between gap-4 mb-6">
              <div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                  {mode === 'login' ? 'Sign in to JARVIS' : 'Create your account'}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {mode === 'login'
                    ? 'Access your conversations, tasks, and memories.'
                    : 'Set up your isolated personal assistant workspace.'}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900/80 mb-6">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className={`py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  mode === 'login'
                    ? 'bg-white dark:bg-[#1a2438] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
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
                className={`py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  mode === 'register'
                    ? 'bg-white dark:bg-[#1a2438] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Create Account
              </button>
            </div>

            {error && (
              <div
                role="alert"
                className="mb-4 flex items-start gap-2.5 rounded-lg border border-red-500/30 bg-red-50 dark:bg-red-950/30 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300"
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'register' && (
                <div>
                  <label
                    htmlFor="auth-name"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Full name
                  </label>
                  <div className="relative">
                    <User className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="auth-name"
                      type="text"
                      required
                      minLength={2}
                      maxLength={100}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Alex Mercer"
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/60 pl-9 pr-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none"
                    />
                  </div>
                </div>
              )}

              <div>
                <label
                  htmlFor="auth-email"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Email address
                </label>
                <div className="relative">
                  <Mail className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="auth-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/60 pl-9 pr-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="auth-password"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Password
                </label>
                <div className="relative">
                  <Lock className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="auth-password"
                    type="password"
                    required
                    minLength={mode === 'register' ? 8 : 1}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'register' ? 'Minimum 8 characters' : 'Enter your password'}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/60 pl-9 pr-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting || !dbConnected}
                className="w-full rounded-lg bg-sky-600 hover:bg-sky-500 text-white py-2.5 px-4 text-sm font-medium transition-colors disabled:opacity-50"
              >
                {submitting
                  ? mode === 'register'
                    ? 'Creating account...'
                    : 'Signing in...'
                  : mode === 'register'
                  ? 'Create Account'
                  : 'Sign In'}
              </button>
            </form>

            <div className="relative my-5">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-slate-200 dark:border-slate-800" />
              </div>
              <div className="relative flex justify-center text-xs">
                <span className="bg-white dark:bg-[#101726] px-2.5 text-slate-400">
                  or continue with Google Workspace
                </span>
              </div>
            </div>

            <GoogleSignInButton
              label="Sign in with Google"
              loading={googleLoading}
              disabled={!dbConnected}
              onClick={() => {
                void handleGoogleSignIn();
              }}
              fullWidth
            />

            {health && dbConnected && (
              <div className="mt-5 pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                  Storage ready
                </span>
                <span>
                  {health.assistant.configured ? 'Assistant active' : 'Assistant pending setup'}
                </span>
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
};
