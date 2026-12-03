import type { User } from '@supabase/supabase-js';
import { Capacitor } from '@capacitor/core';
import { Edit3, HelpCircle, LogOut, UserCheck } from 'lucide-react';
import { utils } from '../../lib/utils';
import BottomSheet from '../ui/BottomSheet';
import { BrandWordmark } from '../ui/BrandLoader';
import UserAvatar from '../ui/UserAvatar';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  user: User | null;
  onEditProfile: () => void;
  onReplayTour: () => void;
  onSignOut: () => void;
}

const LEGAL_LINKS = [
  { slug: 'privacy', label: 'Privacy Policy', danger: false },
  { slug: 'terms', label: 'Terms of Service', danger: false },
  { slug: 'refunds', label: 'Refund Policy', danger: false },
  { slug: 'delete-account', label: 'Delete Account', danger: true },
] as const;

export default function AccountSettingsSheet({
  isOpen,
  onClose,
  user,
  onEditProfile,
  onReplayTour,
  onSignOut,
}: Props) {
  return (
    <BottomSheet isOpen={isOpen} onClose={onClose} title="Account Settings">
      <div className="flex flex-col gap-6">
        <div className="flex items-center justify-between p-4 bg-page rounded-2xl border border-border">
          <div className="flex items-center gap-4 min-w-0">
            <UserAvatar
              src={user?.user_metadata?.avatar_url || user?.user_metadata?.picture}
              name={user?.user_metadata?.full_name || user?.email}
              sizeClass="w-14 h-14"
              iconSize={26}
            />
            <div className="flex flex-col min-w-0 pr-2">
              <span className="font-bold text-main text-base truncate">
                {user?.user_metadata?.full_name || 'Guest User'}
              </span>
              <span className="text-muted text-sm truncate">
                {user?.email || 'Anonymous Session'}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              onClose();
              onEditProfile();
            }}
            className="p-2.5 bg-surface text-primary border border-border rounded-xl hover:bg-subtle transition-colors shadow-2xs shrink-0"
            aria-label="Edit Profile"
          >
            <Edit3 size={18} />
          </button>
        </div>

        <div className="flex flex-col gap-2.5">
          {user?.is_anonymous && (
            <button
              type="button"
              onClick={onSignOut}
              className="w-full min-h-12 bg-primary/10 hover:bg-primary/20 text-primary border border-primary/25 rounded-xl font-bold flex items-center justify-center gap-2 transition-colors text-sm"
            >
              <UserCheck size={17} /> Link Google or Email account
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              utils.haptic('light');
              onClose();
              onReplayTour();
            }}
            className="w-full min-h-11 bg-page hover:bg-subtle text-main border border-border rounded-xl font-bold flex items-center justify-center gap-2 transition-colors text-xs"
          >
            <HelpCircle size={16} className="text-primary" /> Replay Interactive App Guide
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="w-full min-h-12 bg-danger/10 hover:bg-danger/20 text-danger rounded-xl font-bold flex items-center justify-center gap-2 transition-colors text-sm"
          >
            <LogOut size={18} />
            Sign Out
          </button>
        </div>

        <div className="pt-2 border-t border-border flex flex-col items-center gap-3">
          <BrandWordmark height={22} />
          <div className="flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs text-muted font-semibold">
            {LEGAL_LINKS.map((link) => (
              <a
                key={link.slug}
                href={utils.resolvePath(link.slug)}
                onClick={(e) => {
                  if (Capacitor.isNativePlatform()) {
                    e.preventDefault();
                    onClose();
                    void utils.openLegalPage(link.slug);
                  }
                }}
                className={
                  link.danger
                    ? 'hover:text-danger transition-colors'
                    : 'hover:text-primary transition-colors'
                }
              >
                {link.label}
              </a>
            ))}
          </div>
        </div>
      </div>
    </BottomSheet>
  );
}
