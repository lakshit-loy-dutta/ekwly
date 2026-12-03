import type { User } from '@supabase/supabase-js';
import { ChevronLeft, Moon, QrCode, Sun, WifiOff } from 'lucide-react';
import { utils } from '../../lib/utils';
import { BrandWordmark } from '../ui/BrandLoader';
import UserAvatar from '../ui/UserAvatar';

interface Props {
  isSubView: boolean;
  isOnboarding: boolean;
  isHome: boolean;
  showInviteQr: boolean;
  isOnline: boolean;
  isDark: boolean;
  headerTitle: string;
  user: User | null;
  onGoBack: () => void;
  onSelectHome: () => void;
  onOpenJoin: () => void;
  onOpenInvite: () => void;
  onToggleTheme: () => void;
  onOpenProfile: () => void;
}

export default function AppHeader({
  isSubView,
  isOnboarding,
  isHome,
  showInviteQr,
  isOnline,
  isDark,
  headerTitle,
  user,
  onGoBack,
  onSelectHome,
  onOpenJoin,
  onOpenInvite,
  onToggleTheme,
  onOpenProfile,
}: Props) {
  return (
    <header className="w-full glass-chrome border-b border-border flex flex-col sticky top-0 z-40 pt-safe transition-colors duration-200 gpu-layer">
      <div className="w-full h-15 px-4 flex items-center justify-between">
        {isSubView ? (
          <div className="flex items-center gap-1 min-w-0">
            {!isOnboarding && (
              <button
                type="button"
                onClick={onGoBack}
                className="p-2 -ml-2 rounded-full text-primary hover:bg-subtle active:bg-border transition-colors shrink-0"
                aria-label="Go Back"
              >
                <ChevronLeft size={24} />
              </button>
            )}
            <span className="font-bold text-main text-[1.05rem] tracking-tight truncate">
              {headerTitle}
            </span>
          </div>
        ) : (
          <button
            type="button"
            onClick={onSelectHome}
            className="flex items-center py-1 active:scale-95 transition-transform"
            aria-label="Ekwly Home"
          >
            <BrandWordmark height={28} />
          </button>
        )}

        <div className="flex items-center gap-2">
          {!isOnline && (
            <span
              className="px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-500 text-xs font-semibold flex items-center gap-1"
              title="Offline Mode — All changes are safely queued on your device and will sync automatically when back online."
            >
              <WifiOff size={12} /> Offline
            </span>
          )}
          {isHome && (
            <button
              type="button"
              onClick={() => {
                utils.haptic('light');
                onOpenJoin();
              }}
              aria-label="Scan QR or join with PIN"
              title="Scan QR or enter PIN"
              className="h-9 px-2.5 rounded-full glass-pill text-primary hover:bg-primary/20 text-xs font-semibold flex items-center gap-1.5 transition-colors"
            >
              <QrCode size={15} />
              <span>Join</span>
            </button>
          )}
          {showInviteQr && (
            <button
              type="button"
              onClick={() => {
                utils.haptic('light');
                onOpenInvite();
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 glass-pill text-primary hover:bg-primary/20 rounded-full text-xs font-semibold transition-colors"
            >
              <QrCode size={15} />
              <span>Invite QR</span>
            </button>
          )}
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label="Toggle Theme"
            className="p-2 rounded-full text-muted hover:text-main hover:bg-subtle transition-colors"
          >
            {isDark ? <Sun size={20} /> : <Moon size={20} />}
          </button>
          <button
            type="button"
            onClick={() => {
              utils.haptic('light');
              onOpenProfile();
            }}
            aria-label="Account Settings"
            className="rounded-full hover:opacity-90 transition-opacity shrink-0"
          >
            <UserAvatar
              src={user?.user_metadata?.avatar_url || user?.user_metadata?.picture}
              name={user?.user_metadata?.full_name || user?.email}
              sizeClass="w-9 h-9"
              iconSize={18}
            />
          </button>
        </div>
      </div>
      {/* Seamless slot where ActiveSession and TripWorkspace portal their 2-Tab Switcher */}
      <div id="ekwly-header-subnav" className="w-full empty:hidden" />
    </header>
  );
}
