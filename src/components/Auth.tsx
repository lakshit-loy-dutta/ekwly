import { useState } from 'react';
import { motion, type Variants } from 'framer-motion';
import { Capacitor } from '@capacitor/core';
import {
  ArrowRight,
  CheckCircle2,
  Loader2,
  Mail,
  QrCode,
  Receipt,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { showToast, utils } from '../lib/utils';
import { BrandWordmark } from './ui/BrandLoader';

const NATIVE_AUTH_CALLBACK = 'com.ekwly.app://auth-callback';

interface Props {
  onContinueAsGuest: () => void;
}

export default function Auth({ onContinueAsGuest }: Props) {
  const [email, setEmail] = useState('');
  const [isLoading, setIsLoading] = useState<string | null>(null);
  const [magicLinkSentTo, setMagicLinkSentTo] = useState<string | null>(null);

  const handleOAuth = async (provider: 'google') => {
    try {
      utils.haptic('light');
      setIsLoading(provider);
      const isNative = Capacitor.isNativePlatform();
      const redirectTo = isNative
        ? NATIVE_AUTH_CALLBACK
        : typeof window !== 'undefined'
          ? window.location.origin + window.location.pathname
          : undefined;
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo,
          skipBrowserRedirect: isNative,
        },
      });
      if (error) throw error;
      if (isNative && data?.url) {
        const { Browser } = await import('@capacitor/browser');
        await Browser.open({ url: data.url, presentationStyle: 'popover' });
        setIsLoading(null);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Authentication failed.';
      showToast(msg, 'error');
      setIsLoading(null);
    }
  };

  const handleEmailAuth = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      showToast('Enter a valid email address.', 'error');
      return;
    }
    try {
      utils.haptic('light');
      setIsLoading('email');
      const isNative = Capacitor.isNativePlatform();
      const emailRedirectTo = isNative
        ? NATIVE_AUTH_CALLBACK
        : typeof window !== 'undefined'
          ? window.location.origin + window.location.pathname
          : undefined;
      const { error } = await supabase.auth.signInWithOtp({
        email: cleanEmail,
        options: { emailRedirectTo },
      });
      if (error) throw error;
      setMagicLinkSentTo(cleanEmail);
      showToast('Sign-in link sent. Check your inbox.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to send sign-in link.';
      showToast(msg, 'error');
    } finally {
      setIsLoading(null);
    }
  };

  const handleAnonymous = async () => {
    try {
      utils.haptic('medium');
      setIsLoading('anon');
      const { error } = await supabase.auth.signInAnonymously();
      if (error) throw error;
      onContinueAsGuest();
    } catch {
      showToast('Could not start guest session.', 'error');
      setIsLoading(null);
    }
  };

  const container: Variants = {
    hidden: { opacity: 0 },
    show: { opacity: 1, transition: { staggerChildren: 0.06 } },
  };
  const item: Variants = {
    hidden: { opacity: 0, y: 12 },
    show: { opacity: 1, y: 0, transition: { type: 'spring', stiffness: 380, damping: 30 } },
  };

  return (
    <div className="flex flex-col flex-1 bg-page min-h-dvh pt-safe pb-safe">
      <motion.div
        variants={container}
        initial="hidden"
        animate="show"
        className="flex flex-col flex-1 px-6 justify-center items-center py-8 w-full max-w-sm mx-auto"
      >
        <motion.div
          variants={item}
          className="flex flex-col items-center justify-center mb-8 mt-auto w-full text-center"
        >
          <div className="mb-4">
            <BrandWordmark height={48} />
          </div>
          <p className="text-muted text-sm max-w-xs leading-relaxed mb-4">
            Split restaurant bills, route Food GST &amp; Liquor VAT fairly, and settle via UPI.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface border border-border text-xs font-medium text-main">
              <Sparkles size={11} className="text-primary" /> AI bill scan
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface border border-border text-xs font-medium text-main">
              <Receipt size={11} className="text-emerald-500" /> GST &amp; VAT
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface border border-border text-xs font-medium text-main">
              <QrCode size={11} className="text-amber-500" /> UPI QR
            </span>
          </div>
        </motion.div>

        <motion.div variants={item} className="flex flex-col gap-3 w-full mb-auto">
          <button
            type="button"
            onClick={() => handleOAuth('google')}
            disabled={Boolean(isLoading)}
            className="w-full h-12 bg-surface text-main border border-border hover:border-primary/45 rounded-xl flex items-center justify-center gap-3 font-semibold text-sm transition-colors disabled:opacity-50 active:scale-[0.99]"
          >
            {isLoading === 'google' ? (
              <Loader2 className="animate-spin text-primary" size={18} />
            ) : (
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.16v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.16C1.43 8.55 1 10.22 1 12s.43 3.45 1.16 4.93l3.68-2.84z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.16 7.07l3.68 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                />
              </svg>
            )}
            Continue with Google
          </button>

          <div className="flex items-center gap-3 my-1">
            <div className="flex-1 h-px bg-border" />
            <span className="text-xs font-medium text-muted">or email</span>
            <div className="flex-1 h-px bg-border" />
          </div>

          {magicLinkSentTo ? (
            <div className="surface-card border-emerald-500/35 rounded-2xl p-4 flex flex-col items-center text-center gap-2">
              <div className="w-9 h-9 rounded-full bg-emerald-500/15 text-emerald-500 flex items-center justify-center">
                <CheckCircle2 size={18} />
              </div>
              <p className="text-sm font-semibold text-main">Check your inbox</p>
              <p className="text-xs text-muted leading-relaxed">
                We sent a sign-in link to <strong className="text-main">{magicLinkSentTo}</strong>.
              </p>
              <button
                type="button"
                onClick={() => setMagicLinkSentTo(null)}
                className="mt-1 text-xs font-semibold text-primary hover:underline inline-flex items-center gap-1"
              >
                <RotateCcw size={12} /> Use a different email
              </button>
            </div>
          ) : (
            <form onSubmit={handleEmailAuth} className="flex flex-col gap-2.5">
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                required
                className="w-full h-11 bg-surface border border-border rounded-xl px-4 text-sm font-medium text-main"
              />
              <button
                type="submit"
                disabled={Boolean(isLoading)}
                className="w-full h-11 bg-primary hover:bg-primary-hover text-white rounded-xl flex items-center justify-center gap-2 font-semibold text-sm transition-colors disabled:opacity-50"
              >
                {isLoading === 'email' ? (
                  <Loader2 className="animate-spin text-white" size={16} />
                ) : (
                  <Mail size={16} />
                )}
                Send sign-in link
              </button>
            </form>
          )}

          <button
            type="button"
            onClick={handleAnonymous}
            disabled={Boolean(isLoading)}
            className="mt-2 w-full h-10 bg-surface hover:bg-subtle text-muted hover:text-main border border-border rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
          >
            {isLoading === 'anon' ? (
              <>
                <Loader2 size={14} className="animate-spin text-primary" /> Starting workspace...
              </>
            ) : (
              <>
                Split a bill now as guest <ArrowRight size={14} className="text-primary" />
              </>
            )}
          </button>
        </motion.div>

        <motion.div variants={item} className="mt-6 text-center px-4">
          <p className="text-xs text-muted leading-relaxed">
            By continuing, you agree to Ekwly&apos;s{' '}
            <a
              href={utils.resolvePath('terms')}
              onClick={(e) => {
                if (Capacitor.isNativePlatform()) {
                  e.preventDefault();
                  void utils.openLegalPage('terms');
                }
              }}
              className="text-primary hover:underline"
            >
              Terms
            </a>{' '}
            and{' '}
            <a
              href={utils.resolvePath('privacy')}
              onClick={(e) => {
                if (Capacitor.isNativePlatform()) {
                  e.preventDefault();
                  void utils.openLegalPage('privacy');
                }
              }}
              className="text-primary hover:underline"
            >
              Privacy Policy
            </a>
            .
          </p>
        </motion.div>
      </motion.div>
    </div>
  );
}
