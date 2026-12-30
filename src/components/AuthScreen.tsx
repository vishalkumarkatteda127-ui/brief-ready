import { useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  CircleSlash,
  Eye,
  EyeOff,
  Loader2,
  ArrowRight,
  Info,
} from 'lucide-react';
import {
  fetchAuthConfig,
  loginWithEmail,
  registerWithEmail,
} from '../lib/api';
import type { AuthUser } from '../types/auth';

interface AuthScreenProps {
  onAuthenticated: (user: AuthUser) => void;
}

type AuthMode = 'signin' | 'signup';

const OAUTH_ERROR_MESSAGES: Record<string, { message: string; hint?: string }> = {
  google_not_configured: {
    message: 'Google Sign-In is not configured on this server yet.',
    hint: 'Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env and restart the server.',
  },
  google_redirect_invalid: {
    message: 'Google OAuth redirect URI configuration is invalid.',
    hint: 'Ensure GOOGLE_REDIRECT_URI matches your APP_URL origin and ends with /api/auth/google/callback.',
  },
  google_cancelled: {
    message: 'Google sign-in was cancelled before finishing. Please try again.',
  },
  google_state_mismatch: {
    message: 'Google sign-in session expired or could not be verified. Please try again.',
  },
  google_email_unverified: {
    message: 'Your Google account email must be verified before signing in.',
  },
  google_token_failed: {
    message: 'Could not complete sign-in with Google. Please verify your OAuth credentials and redirect URI.',
  },
  google_invalid_token: {
    message: 'Google identity verification failed. Please try again.',
  },
  google_failed: {
    message: 'Unable to sign in with Google right now. Please try again.',
  },
};

function GoogleMark() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<AuthMode>('signin');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busyProvider, setBusyProvider] = useState<'google' | 'email' | null>(null);
  const [googleEnabled, setGoogleEnabled] = useState<boolean | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [configHint, setConfigHint] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchAuthConfig()
      .then((cfg) => {
        if (active) setGoogleEnabled(Boolean(cfg.googleEnabled));
      })
      .catch(() => {
        if (active) setGoogleEnabled(false);
      });

    const params = new URLSearchParams(window.location.search);
    const authError = params.get('authError');
    if (authError) {
      const mapped = OAUTH_ERROR_MESSAGES[authError] || OAUTH_ERROR_MESSAGES.google_failed;
      setErrorMsg(mapped.message);
      setConfigHint(mapped.hint ?? null);
      params.delete('authError');
      const nextUrl =
        window.location.pathname + (params.toString() ? `?${params.toString()}` : '') + window.location.hash;
      window.history.replaceState({}, '', nextUrl);
    }

    return () => {
      active = false;
    };
  }, []);

  const handleGoogleSignIn = () => {
    setErrorMsg(null);
    setConfigHint(null);
    if (googleEnabled === false) {
      const mapped = OAUTH_ERROR_MESSAGES.google_not_configured;
      setErrorMsg(mapped.message);
      setConfigHint(mapped.hint ?? null);
      return;
    }
    setBusyProvider('google');
    window.location.href = '/api/auth/google/start';
  };

  const handleEmailSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setConfigHint(null);

    const trimmedEmail = email.trim();
    const trimmedName = displayName.trim();

    if (mode === 'signup' && trimmedName.length < 2) {
      setErrorMsg('Please enter your name (at least 2 characters).');
      return;
    }
    if (!trimmedEmail || !password) {
      setErrorMsg('Please enter both your email address and password.');
      return;
    }
    if (mode === 'signup' && password.length < 8) {
      setErrorMsg('Please choose a password with at least 8 characters.');
      return;
    }

    setBusyProvider('email');
    try {
      const user =
        mode === 'signin'
          ? await loginWithEmail({ email: trimmedEmail, password })
          : await registerWithEmail({ name: trimmedName, email: trimmedEmail, password });
      onAuthenticated(user);
    } catch (error) {
      setErrorMsg(
        error instanceof Error && error.message
          ? error.message
          : 'Unable to sign in right now. Please try again.'
      );
    } finally {
      setBusyProvider(null);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF9F5] flex flex-col">
      <header className="w-full max-w-6xl mx-auto px-6 py-6 flex items-center justify-between gap-6">
        <span className="font-display text-2xl font-semibold tracking-tight text-[#172026] whitespace-nowrap shrink-0">
          BriefReady
        </span>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-6 pb-16 pt-4 md:pt-10 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
        {/* Left editorial intro */}
        <section className="lg:col-span-7 space-y-8">
          <div className="space-y-4">
            <h1 className="font-display text-4xl sm:text-5xl font-medium leading-[1.12] tracking-tight text-[#172026] text-balance">
              Turn rough requests into clear, shared scope.
            </h1>
            <p className="text-base sm:text-lg text-[#4E5B65] leading-relaxed max-w-xl">
              Paste a client email or chat message. BriefReady separates what is explicitly
              confirmed from vague wording and missing decisions—without inventing requirements.
            </p>
          </div>

          {/* Grounded preview of the example request */}
          <div className="bg-white border border-[#E5E1D8] rounded-xl p-6 max-w-xl space-y-5">
            <div className="space-y-2">
              <p className="text-xs font-medium text-[#6C7881]">Example request</p>
              <p className="font-display text-xl text-[#172026] leading-snug">
                “Build a{' '}
                <mark className="bg-[#FDF5E6] text-[#8C520A] border-b border-[#E8CD9E] px-1 rounded-sm">
                  modern
                </mark>{' '}
                website{' '}
                <mark className="bg-[#FDF5E6] text-[#8C520A] border-b border-[#E8CD9E] px-1 rounded-sm">
                  quickly
                </mark>
                .”
              </p>
            </div>

            <div className="border-t border-[#E5E1D8] pt-4 grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 font-semibold text-[#0F6A63]">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Confirmed</span>
                </div>
                <p className="text-[#4E5B65] text-xs leading-relaxed">
                  Exact facts backed by faithful quotes.
                </p>
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 font-semibold text-[#8C520A]">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>Unclear</span>
                </div>
                <p className="text-[#4E5B65] text-xs leading-relaxed">
                  “modern” and “quickly” need concrete definitions.
                </p>
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 font-semibold text-[#8C2F39]">
                  <CircleSlash className="w-4 h-4 shrink-0" />
                  <span>Missing</span>
                </div>
                <p className="text-[#4E5B65] text-xs leading-relaxed">
                  Pages, features, content, deadline, sign-off.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Right sign-in card */}
        <section className="lg:col-span-5">
          <div className="bg-white border border-[#E5E1D8] rounded-xl p-6 sm:p-8 space-y-6">
            <div className="space-y-1">
              <h2 className="font-display text-2xl font-medium text-[#172026]">
                {mode === 'signin' ? 'Sign in to BriefReady' : 'Create your account'}
              </h2>
              <p className="text-sm text-[#4E5B65]">
                Access your private workspace to review requests and save editable briefs.
              </p>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="p-3.5 rounded-lg bg-[#FBF1F2] border border-[#E7C3C7] text-sm text-[#6E232B] space-y-1.5"
              >
                <p className="font-medium leading-snug">{errorMsg}</p>
                {configHint && (
                  <p className="text-xs text-[#8C2F39] leading-relaxed flex items-start gap-1.5">
                    <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{configHint}</span>
                  </p>
                )}
              </div>
            )}

            <div className="space-y-2">
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={busyProvider !== null}
                className="w-full flex items-center justify-center gap-2.5 px-4 py-2.5 min-h-[44px] text-sm font-medium text-[#172026] bg-white border border-[#D0CAC0] rounded-lg hover:bg-[#FAF9F5] disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
              >
                {busyProvider === 'google' ? (
                  <Loader2 className="w-4 h-4 animate-spin text-[#4E5B65]" />
                ) : (
                  <GoogleMark />
                )}
                <span>Continue with Google</span>
              </button>
              {googleEnabled === false && (
                <p className="text-[11px] text-[#6C7881] text-center leading-snug">
                  Google OAuth requires credentials in .env to enable sign-in.
                </p>
              )}
            </div>

            <div className="flex items-center gap-3 text-xs text-[#6C7881]">
              <span className="h-px flex-1 bg-[#E5E1D8]" />
              <span>or use email</span>
              <span className="h-px flex-1 bg-[#E5E1D8]" />
            </div>

            {/* Segmented Sign in / Create account control */}
            <div
              role="tablist"
              aria-label="Email authentication mode"
              className="grid grid-cols-2 gap-1 p-1 bg-[#F3F1EB] rounded-lg"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'signin'}
                onClick={() => {
                  setMode('signin');
                  setErrorMsg(null);
                  setConfigHint(null);
                }}
                className={`py-2 text-xs font-medium rounded-md transition-colors ${
                  mode === 'signin'
                    ? 'bg-white text-[#172026] shadow-xs'
                    : 'text-[#4E5B65] hover:text-[#172026]'
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'signup'}
                onClick={() => {
                  setMode('signup');
                  setErrorMsg(null);
                  setConfigHint(null);
                }}
                className={`py-2 text-xs font-medium rounded-md transition-colors ${
                  mode === 'signup'
                    ? 'bg-white text-[#172026] shadow-xs'
                    : 'text-[#4E5B65] hover:text-[#172026]'
                }`}
              >
                Create account
              </button>
            </div>

            <form onSubmit={handleEmailSubmit} className="space-y-4">
              {mode === 'signup' && (
                <div className="space-y-1.5">
                  <label htmlFor="auth-name" className="block text-xs font-medium text-[#172026]">
                    Your name
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    required
                    minLength={2}
                    maxLength={120}
                    autoComplete="name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Alex Rivera"
                    className="w-full px-3.5 py-2.5 text-sm text-[#172026] bg-white border border-[#D0CAC0] rounded-lg focus:border-[#0F6A63] placeholder:text-[#8E989F]"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <label htmlFor="auth-email" className="block text-xs font-medium text-[#172026]">
                  Email address
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full px-3.5 py-2.5 text-sm text-[#172026] bg-white border border-[#D0CAC0] rounded-lg focus:border-[#0F6A63] placeholder:text-[#8E989F]"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="auth-password" className="block text-xs font-medium text-[#172026]">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={mode === 'signup' ? 8 : 1}
                    maxLength={128}
                    autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'signin' ? 'Enter your password' : 'At least 8 characters'}
                    className="w-full px-3.5 py-2.5 pr-11 text-sm text-[#172026] bg-white border border-[#D0CAC0] rounded-lg focus:border-[#0F6A63] placeholder:text-[#8E989F]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-[#6C7881] hover:text-[#172026] rounded"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={busyProvider !== null}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-sm font-medium text-white bg-[#0F6A63] hover:bg-[#0B534E] rounded-lg disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
              >
                {busyProvider === 'email' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <>
                    <span>{mode === 'signin' ? 'Sign in with email' : 'Create account'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          </div>
        </section>
      </main>
    </div>
  );
}
