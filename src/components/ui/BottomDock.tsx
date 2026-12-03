import { motion } from 'framer-motion';
import { Home, Wallet, Plus, Users, BarChart3 } from 'lucide-react';
import { utils } from '../../lib/utils';

export type DockTab = 'home' | 'ledger' | 'friends' | 'analytics' | 'profile';

interface Props {
  activeTab: DockTab;
  onSelectTab: (tab: DockTab) => void;
  onNewSession: () => void;
  pendingFriendRequests?: number;
}

const LEFT_TABS: { id: DockTab; label: string; icon: typeof Home }[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'ledger', label: 'Ledger', icon: Wallet },
];

const RIGHT_TABS: { id: DockTab; label: string; icon: typeof Home }[] = [
  { id: 'friends', label: 'Friends', icon: Users },
  { id: 'analytics', label: 'Insights', icon: BarChart3 },
];

export default function BottomDock({
  activeTab,
  onSelectTab,
  onNewSession,
  pendingFriendRequests = 0,
}: Props) {
  const renderTab = (tab: { id: DockTab; label: string; icon: typeof Home }) => {
    const Icon = tab.icon;
    const isActive = activeTab === tab.id;
    const showBadge = tab.id === 'friends' && pendingFriendRequests > 0;

    return (
      <button
        key={tab.id}
        type="button"
        onClick={() => {
          if (!isActive) {
            utils.haptic('light');
            onSelectTab(tab.id);
          }
        }}
        className={`relative flex-1 flex flex-col items-center justify-center py-2 rounded-2xl transition-colors ${
          isActive ? 'text-primary' : 'text-muted hover:text-main'
        }`}
      >
        {isActive && (
          <motion.div
            layoutId="ekwly-dock-pill"
            transition={{ type: 'spring', stiffness: 500, damping: 34, mass: 0.8 }}
            className="absolute inset-x-1.5 inset-y-1 glass-pill rounded-xl z-0"
          />
        )}
        <span className="relative z-10 inline-flex">
          <Icon size={20} strokeWidth={isActive ? 2.5 : 2} />
          {showBadge && (
            <span
              aria-label={`${pendingFriendRequests} pending friend requests`}
              className="absolute -top-1.5 -right-2 min-w-4 h-4 px-1 rounded-full bg-danger text-white text-[0.6rem] font-extrabold leading-none flex items-center justify-center tabular-nums shadow-sm"
            >
              {pendingFriendRequests > 9 ? '9+' : pendingFriendRequests}
            </span>
          )}
        </span>
        <span className="relative z-10 text-[0.65rem] font-bold tracking-tight mt-0.5">
          {tab.label}
        </span>
      </button>
    );
  };

  return (
    <div className="fixed bottom-0 left-0 right-0 z-40 pointer-events-none flex justify-center px-4 pb-4 pb-safe">
      <nav
        aria-label="Primary Navigation"
        className="pointer-events-auto w-full max-w-md glass-dock rounded-3xl px-2.5 py-2 flex items-center justify-between gap-1 overflow-visible gpu-layer"
      >
        {LEFT_TABS.map(renderTab)}

        {/* Elevated Center Hero Create Button (+ Bill / Hangout / Vacation) */}
        <div className="px-2 -mt-6 flex items-center justify-center">
          <motion.button
            type="button"
            whileTap={{ scale: 0.91 }}
            onClick={() => {
              utils.haptic('medium');
              onNewSession();
            }}
            aria-label="Create Bill, Hangout, or Vacation"
            className="w-14 h-14 rounded-[20px] premium-gradient-card text-white flex items-center justify-center ring-4 ring-page/85 shadow-[0_12px_28px_-6px_rgba(0,128,255,0.6)]"
          >
            <Plus size={27} strokeWidth={2.8} />
          </motion.button>
        </div>

        {RIGHT_TABS.map(renderTab)}
      </nav>
    </div>
  );
}
