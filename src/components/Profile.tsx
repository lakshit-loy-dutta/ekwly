import { useState, useEffect } from 'react';
import type { User as SupabaseUser } from '@supabase/supabase-js';
import QRCode from 'react-qr-code';
import {
  AlertCircle,
  AtSign,
  CheckCircle2,
  CreditCard,
  Edit3,
  Loader2,
  Mail,
  QrCode,
  ShieldCheck,
  Smartphone,
  Trash2,
  User,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { swrCache } from '../lib/swrCache';
import { showToast, utils } from '../lib/utils';
import BottomSheet from './ui/BottomSheet';
import ConfirmSheet from './ui/ConfirmSheet';
import BrandLoader from './ui/BrandLoader';
import UserAvatar from './ui/UserAvatar';

interface CachedProfileData {
  name: string;
  username: string;
  upiId: string;
  email: string;
}

interface Props {
  user: SupabaseUser | null;
  onBack: () => void;
  isOnboarding?: boolean;
  onComplete?: () => void;
}

function suggestHandle(name: string, email: string): string {
  const source = name.trim() || email.split('@')[0] || '';
  const cleaned = source
    .toLowerCase()
    .replace(/\s+/g, '.')
    .replace(/[^a-z0-9_.]/g, '')
    .slice(0, 20);
  return cleaned.length >= 3 ? cleaned : '';
}

export default function Profile({ user, onBack, isOnboarding = false, onComplete }: Props) {
  const cacheKey = `profile_v2_${user?.id || 'guest'}`;
  const cached = swrCache.get<CachedProfileData>(cacheKey);

  const [isLoading, setIsLoading] = useState(!cached);
  const [isEditing, setIsEditing] = useState(isOnboarding);
  const [isSaving, setIsSaving] = useState(false);
  const [showUpiQrPreview, setShowUpiQrPreview] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  const [name, setName] = useState(cached?.name || '');
  const [username, setUsername] = useState(cached?.username || '');
  const [savedUsername, setSavedUsername] = useState(cached?.username || '');
  const [handleStatus, setHandleStatus] = useState<'idle' | 'checking' | 'available' | 'taken'>(
    'idle'
  );
  const [upiId, setUpiId] = useState(cached?.upiId || '');
  const [email, setEmail] = useState(cached?.email || '');

  useEffect(() => {
    const fetchProfile = async () => {
      if (!user) {
        setIsLoading(false);
        return;
      }
      const { data } = await supabase.from('profiles').select('*').eq('id', user.id).maybeSingle();
      const rawName =
        data?.name || user?.user_metadata?.full_name || user?.user_metadata?.name || '';
      const cleanName = /^Guest\s+[0-9a-f]{5}$/i.test(rawName) ? '' : rawName;
      const resolvedEmail = data?.email || user?.email || '';
      const resolvedUsername =
        data?.username || (isOnboarding ? suggestHandle(cleanName, resolvedEmail) : '');
      const resolvedUpi = data?.upi_id || '';

      setName(cleanName);
      setUsername(resolvedUsername);
      setSavedUsername(data?.username || '');
      setUpiId(resolvedUpi);
      setEmail(resolvedEmail);

      swrCache.set<CachedProfileData>(cacheKey, {
        name: cleanName,
        username: resolvedUsername,
        upiId: resolvedUpi,
        email: resolvedEmail,
      });
      setIsLoading(false);
    };
    fetchProfile();
  }, [user, cacheKey, isOnboarding]);

  // Live availability check while editing @username
  useEffect(() => {
    if (!isEditing) {
      setHandleStatus('idle');
      return;
    }
    const clean = username.trim().replace(/^@/, '').toLowerCase();
    if (!clean || clean === savedUsername || !/^[a-z0-9_.]{3,24}$/.test(clean)) {
      setHandleStatus('idle');
      return;
    }
    let active = true;
    setHandleStatus('checking');
    const timer = window.setTimeout(async () => {
      const { data } = await supabase.rpc('check_username_available', { p_username: clean });
      if (!active) return;
      setHandleStatus(data ? 'available' : 'taken');
    }, 300);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [isEditing, username, savedUsername]);

  const executeAccountDeletion = async () => {
    setIsLoading(true);
    try {
      const { error } = await supabase.rpc('delete_user_account');
      if (error) throw error;
      swrCache.clearAll();
      if (typeof window !== 'undefined') {
        Object.keys(localStorage)
          .filter((k) => k.startsWith('ekwly_'))
          .forEach((k) => localStorage.removeItem(k));
      }
      await supabase.auth.signOut();
      showToast('Your account has been permanently deleted.', 'success');
      onBack();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to delete account.';
      showToast(msg, 'error');
      setIsLoading(false);
    }
  };

  const handleSave = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!user) return;
    const trimmedName = name.trim();
    const cleanHandle = username.trim().replace(/^@/, '').toLowerCase();
    const trimmedUpi = upiId.trim().toLowerCase();

    if (!trimmedName) {
      showToast('Display name is required.', 'error');
      return;
    }
    if (!cleanHandle || !/^[a-z0-9_.]{3,24}$/.test(cleanHandle)) {
      showToast('Choose a @username (3–24 chars: letters, numbers, _ or .).', 'error');
      return;
    }
    if (handleStatus === 'taken') {
      showToast('That @username is already taken. Try another.', 'error');
      return;
    }
    if (trimmedUpi && !/^[\w.-]+@[\w.-]+$/i.test(trimmedUpi)) {
      showToast('Enter a valid UPI ID (e.g. name@okhdfcbank) or leave it blank.', 'error');
      return;
    }

    setIsSaving(true);
    const { error } = await supabase.from('profiles').upsert({
      id: user.id,
      name: trimmedName,
      username: cleanHandle,
      upi_id: trimmedUpi,
      email: user.email,
      updated_at: new Date().toISOString(),
    });
    setIsSaving(false);

    if (error) {
      if (error.code === '23505') {
        setHandleStatus('taken');
        showToast('That @username is already taken. Try another.', 'error');
      } else {
        showToast(error.message || 'Failed to save profile.', 'error');
      }
    } else {
      utils.haptic('medium');
      setName(trimmedName);
      setUsername(cleanHandle);
      setSavedUsername(cleanHandle);
      setUpiId(trimmedUpi);
      setHandleStatus('idle');
      if (typeof window !== 'undefined') {
        localStorage.setItem(`ekwly_onboarded_${user.id}`, 'true');
      }
      swrCache.invalidate('friends_');
      swrCache.set<CachedProfileData>(cacheKey, {
        name: trimmedName,
        username: cleanHandle,
        upiId: trimmedUpi,
        email,
      });
      showToast('Profile updated.', 'success');
      if (isOnboarding && onComplete) {
        onComplete();
      } else {
        setIsEditing(false);
      }
    }
  };

  if (isLoading) {
    return <BrandLoader label="Loading profile..." fullScreen />;
  }

  const personalUpiUri = upiId.trim()
    ? `upi://pay?pa=${encodeURIComponent(upiId.trim())}&pn=${encodeURIComponent(name.trim() || 'Ekwly User')}&cu=INR`
    : '';

  return (
    <div className="w-full flex flex-col flex-1 px-4 py-5 md:px-6 bg-transparent pb-28">
      <ConfirmSheet
        isOpen={showDeleteConfirm}
        onClose={() => setShowDeleteConfirm(false)}
        onConfirm={executeAccountDeletion}
        title="Delete account permanently"
        description="This permanently wipes your Ekwly profile, friend connections, and personal ledger records. This action cannot be undone."
        confirmLabel="Delete forever"
        variant="danger"
        requireMatchText="DELETE"
      />

      {/* Compact Profile Identity Header */}
      <div className="flex items-center justify-between gap-3 mb-6">
        <div className="flex items-center gap-3.5 min-w-0">
          <UserAvatar
            src={user?.user_metadata?.avatar_url || user?.user_metadata?.picture}
            name={name || user?.user_metadata?.full_name}
            sizeClass="w-14 h-14"
            roundedClass="rounded-2xl"
            iconSize={26}
          />
          <div className="flex flex-col min-w-0">
            <h1 className="text-xl font-bold text-main tracking-tight truncate">
              {name || (isOnboarding ? 'Complete your profile' : 'Guest user')}
            </h1>
            <p className="text-muted text-xs truncate mt-0.5">
              {savedUsername ? (
                <span className="font-mono text-primary font-semibold">@{savedUsername}</span>
              ) : isOnboarding ? (
                'Choose your display name, @username & optional UPI ID'
              ) : (
                'Display name, @username & UPI ID'
              )}
            </p>
          </div>
        </div>
        {!isEditing && !isOnboarding && (
          <button
            type="button"
            onClick={() => {
              utils.haptic('light');
              setIsEditing(true);
            }}
            className="h-9 px-3 glass-panel hover:border-primary/40 text-primary rounded-xl text-xs font-semibold flex items-center gap-1.5 shrink-0 transition-colors"
          >
            <Edit3 size={14} /> Edit
          </button>
        )}
      </div>

      <form onSubmit={handleSave} className="flex flex-col gap-4 w-full">
        <div
          className={`surface-card rounded-2xl p-4 flex flex-col gap-2 transition-colors ${
            isEditing ? 'border-primary/50' : ''
          }`}
        >
          <label className="text-xs font-semibold text-muted flex items-center gap-1.5">
            <User size={13} className={isEditing ? 'text-primary' : 'text-muted'} /> Display name
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={!isEditing}
            placeholder="e.g. Rahul Sharma"
            className="w-full h-11 bg-page border border-border rounded-xl px-3.5 font-medium text-main disabled:opacity-90"
            required
          />
        </div>

        {/* User-Chosen @username Handle */}
        <div
          className={`surface-card rounded-2xl p-4 flex flex-col gap-2 transition-colors ${
            isEditing ? 'border-primary/50' : ''
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-semibold text-muted flex items-center gap-1.5">
              <AtSign size={13} className={isEditing ? 'text-primary' : 'text-muted'} /> Choose your
              username
            </label>
            {isEditing && handleStatus === 'checking' && (
              <span className="inline-flex items-center gap-1 text-[0.7rem] font-semibold text-muted">
                <Loader2 size={11} className="animate-spin" /> Checking...
              </span>
            )}
            {isEditing && handleStatus === 'available' && (
              <span className="inline-flex items-center gap-1 text-[0.7rem] font-semibold text-emerald-500">
                <CheckCircle2 size={11} /> Available
              </span>
            )}
            {isEditing && handleStatus === 'taken' && (
              <span className="inline-flex items-center gap-1 text-[0.7rem] font-semibold text-danger">
                <AlertCircle size={11} /> Already taken
              </span>
            )}
          </div>
          <div className="relative">
            <div className="absolute inset-y-0 left-0 flex items-center pl-3.5 pointer-events-none text-muted font-mono font-bold text-sm">
              @
            </div>
            <input
              type="text"
              value={username}
              onChange={(e) =>
                setUsername(
                  e.target.value
                    .replace(/^@/, '')
                    .toLowerCase()
                    .replace(/[^a-z0-9_.]/g, '')
                )
              }
              disabled={!isEditing}
              maxLength={24}
              placeholder="e.g. rahul.sharma"
              className="w-full h-11 bg-page border border-border rounded-xl pl-8 pr-3.5 font-mono font-semibold text-main lowercase disabled:opacity-90"
              required
            />
          </div>
          <p className="text-xs text-muted leading-relaxed">
            Friends use this exact handle to find you privately — strangers can&apos;t browse your
            profile by name.
          </p>
        </div>

        <div
          className={`surface-card rounded-2xl p-4 flex flex-col gap-2.5 transition-colors ${
            isEditing ? 'border-primary/50' : ''
          }`}
        >
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-muted flex items-center gap-1.5">
              <CreditCard size={13} className={isEditing ? 'text-primary' : 'text-muted'} /> UPI ID
              (optional)
            </label>
            {upiId.trim().includes('@') && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-500">
                <CheckCircle2 size={12} /> Active
              </span>
            )}
          </div>
          <input
            type="text"
            value={upiId}
            onChange={(e) => setUpiId(e.target.value)}
            disabled={!isEditing}
            placeholder="e.g. rahul@okhdfcbank"
            className="w-full h-11 bg-page border border-border rounded-xl px-3.5 font-mono font-semibold text-main lowercase disabled:opacity-90"
          />
          <p className="text-xs text-muted leading-relaxed">
            Used to generate 1-tap UPI links and dynamic table QRs when friends settle with you.
          </p>
          {!isEditing && upiId.trim().includes('@') && (
            <button
              type="button"
              onClick={() => {
                utils.haptic('light');
                setShowUpiQrPreview(true);
              }}
              className="h-10 w-full bg-page hover:bg-subtle text-primary border border-border rounded-xl font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
            >
              <QrCode size={14} /> Preview my UPI QR
            </button>
          )}
        </div>

        {isEditing && (
          <div className="flex gap-3 mt-1">
            {!isOnboarding && (
              <button
                type="button"
                onClick={() => {
                  setUsername(savedUsername);
                  setHandleStatus('idle');
                  setIsEditing(false);
                }}
                className="h-11 flex-1 bg-surface text-main border border-border rounded-xl font-semibold text-sm transition-colors"
              >
                Cancel
              </button>
            )}
            <button
              type="submit"
              disabled={isSaving || handleStatus === 'taken'}
              className="h-11 flex-1 bg-primary hover:bg-primary-hover text-white rounded-xl font-semibold text-sm transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {isSaving && <Loader2 size={15} className="animate-spin" />}
              {isOnboarding ? 'Complete setup' : 'Save changes'}
            </button>
          </div>
        )}

        {!isOnboarding && (
          <div className="surface-card rounded-2xl p-4 flex flex-col gap-3 mt-1">
            <div className="flex items-center gap-2">
              <ShieldCheck size={15} className="text-primary" />
              <h2 className="font-semibold text-main text-xs">Linked credentials</h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="bg-page border border-border rounded-xl p-3 flex flex-col gap-1">
                <span className="text-xs font-medium text-muted flex items-center gap-1.5">
                  <Mail size={12} /> Email
                </span>
                <span className="text-xs font-semibold text-main truncate">
                  {email || 'Anonymous guest'}
                </span>
              </div>
              <div
                aria-disabled="true"
                className="bg-page/45 border border-border/60 rounded-xl p-3 flex flex-col gap-1 opacity-50 pointer-events-none select-none"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-muted flex items-center gap-1.5">
                    <Smartphone size={12} /> Phone
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-subtle text-[0.62rem] font-semibold text-muted">
                    Soon
                  </span>
                </div>
                <span className="text-xs font-medium text-muted truncate">
                  Verification unavailable
                </span>
              </div>
            </div>
          </div>
        )}

        {!isOnboarding && !isEditing && (
          <div className="mt-4 pt-4 border-t border-border flex justify-center">
            <button
              type="button"
              onClick={() => setShowDeleteConfirm(true)}
              className="text-xs font-semibold text-danger hover:text-danger/80 flex items-center gap-1.5 py-2 px-4 rounded-xl hover:bg-danger/10 transition-colors"
            >
              <Trash2 size={14} /> Delete account permanently
            </button>
          </div>
        )}
      </form>

      <BottomSheet
        isOpen={showUpiQrPreview}
        onClose={() => setShowUpiQrPreview(false)}
        title="My UPI receive QR"
      >
        <div className="flex flex-col items-center pb-4">
          <p className="text-xs text-muted text-center mb-5 max-w-xs leading-relaxed">
            Anyone can scan this QR with GPay, PhonePe, or Paytm to pay{' '}
            <strong className="text-main">{name || 'you'}</strong> directly.
          </p>
          {personalUpiUri && (
            <div className="bg-white p-5 rounded-3xl border border-border mb-4">
              <QRCode value={personalUpiUri} size={210} />
            </div>
          )}
          <span className="text-xs font-mono font-semibold text-primary bg-primary/10 px-3 py-1.5 rounded-lg">
            {upiId}
          </span>
        </div>
      </BottomSheet>
    </div>
  );
}
