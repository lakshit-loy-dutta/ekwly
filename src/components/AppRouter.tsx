import { useState, useEffect, useRef, lazy, Suspense } from 'react';
import { motion, AnimatePresence, MotionConfig } from 'framer-motion';
import type { User } from '@supabase/supabase-js';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import QRCode from 'react-qr-code';
import { supabase } from '../lib/supabase';
import { swrCache } from '../lib/swrCache';
import { showToast, utils } from '../lib/utils';
import type { SavedSquad, TripGroupingMode } from '../lib/types';
import { exportTripBentoCard, exportTripToPDF } from '../lib/tripExports';
import Auth from './Auth';
import BottomSheet from './ui/BottomSheet';
import BottomDock, { type DockTab } from './ui/BottomDock';
import PwaUpdater from './PwaUpdater';
import BrandLoader, { BrandWordmark } from './ui/BrandLoader';
import SpotlightTour from './ui/SpotlightTour';
import ProUpgradeSheet from './ui/ProUpgradeSheet';
import UserAvatar from './ui/UserAvatar';
import SuccessPulse from './ui/SuccessPulse';
import CreateTripSheet from './home/CreateTripSheet';
import JoinRoomSheet from './home/JoinRoomSheet';
import QrScannerModal from './ui/QrScannerModal';
import type { FriendProfileItem } from './friends/CreateSquadSheet';
import {
  ChevronLeft,
  Sun,
  Moon,
  LogOut,
  QrCode,
  Edit3,
  Share,
  Copy,
  UserCheck,
  WifiOff,
  HelpCircle,
  Receipt,
  Compass,
  Calendar,
} from 'lucide-react';

const Home = lazy(() => import('./Home'));
const Lobby = lazy(() => import('./Lobby'));
const ActiveSession = lazy(() => import('./ActiveSession'));
const Profile = lazy(() => import('./Profile'));
const Friends = lazy(() => import('./Friends'));
const Ledger = lazy(() => import('./Ledger'));
const Analytics = lazy(() => import('./Analytics'));
const TripWorkspace = lazy(() => import('./trips/TripWorkspace'));

type ViewState =
  'auth' | 'home' | 'lobby' | 'session' | 'trip' | 'profile' | 'friends' | 'ledger' | 'analytics';

export default function AppRouter() {
  const [isAuthChecking, setIsAuthChecking] = useState(true);
  const [currentView, setCurrentView] = useState<ViewState>('auth');
  const [lobbyMode, setLobbyMode] = useState<'create' | 'join'>('create');
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [activeSessionPin, setActiveSessionPin] = useState<string | null>(null);
  const [activeSessionName, setActiveSessionName] = useState<string | null>(null);
  const [activeTripId, setActiveTripId] = useState<string | null>(null);
  const [activeTripPin, setActiveTripPin] = useState<string | null>(null);
  const [returnToTripId, setReturnToTripId] = useState<string | null>(null);
  const [isHost, setIsHost] = useState<boolean>(false);
  const [isOnboarding, setIsOnboarding] = useState<boolean>(false);

  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [showTour, setShowTour] = useState(false);
  const [showProSheet, setShowProSheet] = useState(false);
  const [showQuickCreate, setShowQuickCreate] = useState(false);
  const [showCreateTripSheet, setShowCreateTripSheet] = useState(false);
  const [createTripDefaultMode, setCreateTripDefaultMode] =
    useState<TripGroupingMode>('continuous');
  const [showJoinSheet, setShowJoinSheet] = useState(false);
  const [isScanningRoom, setIsScanningRoom] = useState(false);
  const [pendingFriendRequests, setPendingFriendRequests] = useState(0);
  const [friendsInitialTab, setFriendsInitialTab] = useState<'friends' | 'requests' | 'squads'>(
    'friends'
  );
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [user, setUser] = useState<User | null>(null);
  const [isDark, setIsDark] = useState<boolean>(false);

  const viewRef = useRef(currentView);
  viewRef.current = currentView;
  const userRef = useRef<User | null>(user);
  userRef.current = user;
  const modalsRef = useRef({
    isProfileOpen,
    showInviteModal,
    showTour,
    showProSheet,
    showQuickCreate,
    showCreateTripSheet,
    showJoinSheet,
  });
  modalsRef.current = {
    isProfileOpen,
    showInviteModal,
    showTour,
    showProSheet,
    showQuickCreate,
    showCreateTripSheet,
    showJoinSheet,
  };

  // Synchronizes concurrent getSession() and onAuthStateChange() calls so isAuthChecking
  // never flips to false before the initial routing promise resolves.
  const routingPromiseRef = useRef<Promise<void> | null>(null);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (!isAuthChecking && currentView === 'home' && typeof window !== 'undefined') {
      const completed = localStorage.getItem('ekwly_tour_completed_v1');
      if (!completed) {
        const timer = setTimeout(() => setShowTour(true), 400);
        return () => clearTimeout(timer);
      }
    }
  }, [isAuthChecking, currentView]);

  useEffect(() => {
    const checkUserOnboardingAndLinks = async (currentUser: User) => {
      const urlParams = new URLSearchParams(window.location.search);
      const friendToAdd = urlParams.get('add_friend');

      if (friendToAdd && friendToAdd !== currentUser.id) {
        const { error } = await supabase.rpc('connect_via_invite_qr', {
          p_friend_id: friendToAdd,
        });
        if (!error) showToast('Friend connected to your circle!', 'success');
        window.history.replaceState({}, '', window.location.pathname);
      }

      if (currentUser.is_anonymous) {
        setIsOnboarding(false);
        return false;
      }

      // Seed unread incoming friend request badge for BottomDock
      supabase
        .from('connections')
        .select('user_id', { count: 'exact', head: true })
        .eq('friend_id', currentUser.id)
        .eq('status', 'pending')
        .then(({ count }) => {
          if (typeof count === 'number') setPendingFriendRequests(count);
        });

      const { data: profile } = await supabase
        .from('profiles')
        .select('upi_id')
        .eq('id', currentUser.id)
        .maybeSingle();

      if (!profile || !profile.upi_id) {
        const alreadyOnboarded =
          localStorage.getItem(`ekwly_onboarded_${currentUser.id}`) === 'true';
        if (alreadyOnboarded) {
          setIsOnboarding(false);
          return false;
        }
        setIsOnboarding(true);
        return true;
      }
      setIsOnboarding(false);
      return false;
    };

    const routeAuthenticatedSession = async (sessionUser: User) => {
      setUser(sessionUser);

      if (routingPromiseRef.current) {
        await routingPromiseRef.current;
        setIsAuthChecking(false);
        return;
      }

      routingPromiseRef.current = (async () => {
        try {
          const needsOnboarding = await checkUserOnboardingAndLinks(sessionUser);
          const urlParams = new URLSearchParams(window.location.search);
          const tId = urlParams.get('t');
          const sId = urlParams.get('s');
          const pin = urlParams.get('p');

          if (tId) {
            const { data: isTripValid } = await supabase.rpc('join_trip_with_pin', {
              p_trip_id: tId,
              p_pin: pin || null,
            });
            if (isTripValid) {
              let resolvedTripPin = pin || localStorage.getItem('ekwly_trip_pin_' + tId) || '';
              if (!resolvedTripPin) {
                const { data: hostPin } = await supabase.rpc('get_trip_host_pin', {
                  p_trip_id: tId,
                });
                if (hostPin) resolvedTripPin = hostPin;
              }
              if (resolvedTripPin) localStorage.setItem('ekwly_trip_pin_' + tId, resolvedTripPin);
              setActiveTripId(tId);
              setActiveTripPin(resolvedTripPin || null);
              setCurrentView('trip');
              window.history.replaceState({ view: 'trip' }, '', `?t=${tId}`);
              return;
            } else {
              showToast('Invalid Trip ID or PIN.', 'error');
              window.history.replaceState({ view: 'home' }, '', window.location.pathname);
            }
          }

          if (sId) {
            const { data: isValid } = await supabase.rpc('join_session_with_pin', {
              p_session_id: sId,
              p_pin: pin || null,
            });
            if (isValid) {
              let resolvedPin = pin || localStorage.getItem('ekwly_pin_' + sId) || '';
              if (!resolvedPin) {
                const { data: hostPin } = await supabase.rpc('get_host_session_pin', {
                  p_session_id: sId,
                });
                if (hostPin) resolvedPin = hostPin;
              }
              if (resolvedPin) localStorage.setItem('ekwly_pin_' + sId, resolvedPin);
              setActiveSessionId(sId);
              setActiveSessionPin(resolvedPin || null);
              setIsHost(localStorage.getItem('ekwly_host_' + sId) === 'true');
              setCurrentView('session');
              window.history.replaceState({ view: 'session' }, '', `?s=${sId}`);
              return;
            } else {
              showToast('Invalid Room ID or PIN.', 'error');
              window.history.replaceState({ view: 'home' }, '', window.location.pathname);
            }
          }

          if (needsOnboarding) {
            setCurrentView('profile');
            window.history.replaceState({ view: 'profile' }, '', window.location.pathname);
          } else {
            setCurrentView('home');
            window.history.replaceState({ view: 'home' }, '', window.location.pathname);
          }
        } finally {
          setIsAuthChecking(false);
        }
      })();

      await routingPromiseRef.current;
    };

    setIsDark(document.documentElement.getAttribute('data-theme') === 'dark');

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user) {
        routeAuthenticatedSession(session.user);
      } else {
        setIsAuthChecking(false);
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (_event, session) => {
      if (session?.user) {
        await routeAuthenticatedSession(session.user);
      } else {
        routingPromiseRef.current = null;
        setUser(null);
        setCurrentView('auth');
        setIsAuthChecking(false);
        window.history.replaceState({ view: 'auth' }, '', window.location.pathname);
      }
    });

    const handlePopState = (e: PopStateEvent) => {
      if (modalsRef.current.showJoinSheet) {
        setShowJoinSheet(false);
        return;
      }
      if (modalsRef.current.showQuickCreate) {
        setShowQuickCreate(false);
        return;
      }
      if (modalsRef.current.showCreateTripSheet) {
        setShowCreateTripSheet(false);
        return;
      }
      if (modalsRef.current.isProfileOpen) {
        setIsProfileOpen(false);
        return;
      }
      if (modalsRef.current.showInviteModal) {
        setShowInviteModal(false);
        return;
      }
      if (modalsRef.current.showTour) {
        setShowTour(false);
        return;
      }
      if (modalsRef.current.showProSheet) {
        setShowProSheet(false);
        return;
      }
      if (e.state && e.state.view) {
        setCurrentView(e.state.view);
      } else if (userRef.current) {
        setCurrentView('home');
      } else {
        setCurrentView('auth');
      }
    };
    window.addEventListener('popstate', handlePopState);

    let isDisposed = false;
    let backListenerHandle: { remove: () => Promise<void> } | null = null;
    let urlOpenHandle: { remove: () => Promise<void> } | null = null;
    if (Capacitor.isNativePlatform()) {
      CapApp.addListener('backButton', () => {
        if (modalsRef.current.showJoinSheet) {
          setShowJoinSheet(false);
        } else if (modalsRef.current.showQuickCreate) {
          setShowQuickCreate(false);
        } else if (modalsRef.current.showCreateTripSheet) {
          setShowCreateTripSheet(false);
        } else if (modalsRef.current.isProfileOpen) {
          setIsProfileOpen(false);
        } else if (modalsRef.current.showInviteModal) {
          setShowInviteModal(false);
        } else if (modalsRef.current.showTour) {
          setShowTour(false);
        } else if (modalsRef.current.showProSheet) {
          setShowProSheet(false);
        } else if (viewRef.current !== 'home' && viewRef.current !== 'auth') {
          window.history.back();
        } else {
          CapApp.exitApp();
        }
      }).then((handle) => {
        if (isDisposed) handle.remove();
        else backListenerHandle = handle;
      });
      CapApp.addListener('appUrlOpen', async ({ url }) => {
        if (!url) return;
        try {
          if (url.startsWith('com.ekwly.app://auth-callback')) {
            const parsed = new URL(url);
            const code = parsed.searchParams.get('code');
            if (code) {
              const { error } = await supabase.auth.exchangeCodeForSession(code);
              if (error) showToast(error.message || 'Sign-in failed.', 'error');
            } else if (parsed.hash) {
              const hashParams = new URLSearchParams(parsed.hash.replace(/^#/, ''));
              const accessToken = hashParams.get('access_token');
              const refreshToken = hashParams.get('refresh_token');
              if (accessToken && refreshToken) {
                const { error } = await supabase.auth.setSession({
                  access_token: accessToken,
                  refresh_token: refreshToken,
                });
                if (error) showToast(error.message || 'Sign-in failed.', 'error');
              }
            }
            const { Browser } = await import('@capacitor/browser');
            await Browser.close().catch(() => {});
          }
        } catch (err) {
          console.error('Native auth callback error:', err);
        }
      }).then((handle) => {
        if (isDisposed) handle.remove();
        else urlOpenHandle = handle;
      });
    }

    return () => {
      isDisposed = true;
      subscription.unsubscribe();
      window.removeEventListener('popstate', handlePopState);
      if (backListenerHandle) backListenerHandle.remove();
      if (urlOpenHandle) urlOpenHandle.remove();
    };
  }, []);

  const navigateTo = (view: ViewState, urlSearch = '') => {
    const targetPath = urlSearch ? urlSearch : window.location.pathname;
    window.history.pushState({ view }, '', targetPath);
    setCurrentView(view);
  };

  const handleToggleTheme = () => {
    utils.haptic('light');
    if (typeof window !== 'undefined' && window.toggleTheme) {
      window.toggleTheme();
      setIsDark(document.documentElement.getAttribute('data-theme') === 'dark');
    }
  };

  const handleInstantCreateSession = async (
    customInitialName?: string | null,
    pendingSquadMembers?: SavedSquad['members'],
    tripId?: string | null
  ) => {
    const newId = Date.now().toString(36) + Math.random().toString(36).substring(2, 6);
    const generatedPin = Math.floor(1000 + Math.random() * 9000).toString();
    localStorage.setItem('ekwly_host_' + newId, 'true');
    localStorage.setItem('ekwly_pin_' + newId, generatedPin);
    if (pendingSquadMembers && pendingSquadMembers.length > 0) {
      localStorage.setItem(`ekwly_pending_squad_${newId}`, JSON.stringify(pendingSquadMembers));
    }
    if (navigator.onLine) {
      const { error } = await supabase.rpc('create_session_room', {
        p_id: newId,
        p_pin: generatedPin,
        p_name: customInitialName || null,
        p_trip_id: tripId || null,
      });
      if (error) {
        console.error('create_session_room failed:', error);
        showToast('Could not create room. Please try again.', 'error');
        return null;
      }
    }
    setActiveSessionId(newId);
    setActiveSessionPin(generatedPin);
    setActiveSessionName(customInitialName || null);
    setIsHost(true);
    setReturnToTripId(tripId || null);
    navigateTo('session', `?s=${newId}`);
    return newId;
  };

  // 1-Tap Launch with a Saved Squad directly from the Home Dashboard
  const handleLaunchSquadSession = async (squad: SavedSquad) => {
    await handleInstantCreateSession(`${squad.name} Split`, squad.members);
  };

  const handleQuickSplitWithFriend = async (friend: FriendProfileItem) => {
    await handleInstantCreateSession(null, [{ name: friend.name, user_id: friend.id }]);
  };

  const handleJoinSession = async (id: string, pin: string, fromTripId?: string | null) => {
    const { data: isValid } = await supabase.rpc('join_session_with_pin', {
      p_session_id: id,
      p_pin: pin || null,
    });
    if (isValid) {
      let resolvedPin = pin;
      if (!resolvedPin) {
        const { data: hostPin } = await supabase.rpc('get_host_session_pin', { p_session_id: id });
        if (hostPin) resolvedPin = hostPin;
      }
      if (resolvedPin) localStorage.setItem('ekwly_pin_' + id, resolvedPin);
      setActiveSessionId(id);
      setActiveSessionPin(resolvedPin || null);
      setActiveSessionName(null);
      setIsHost(localStorage.getItem('ekwly_host_' + id) === 'true');
      setReturnToTripId(fromTripId || null);
      navigateTo('session', `?s=${id}`);
    } else {
      showToast('Invalid Room ID or PIN!', 'error');
    }
  };

  const handleOpenTrip = async (tripId: string, pin?: string | null) => {
    const { data: isValid } = await supabase.rpc('join_trip_with_pin', {
      p_trip_id: tripId,
      p_pin: pin || null,
    });
    if (isValid) {
      let resolvedPin = pin || localStorage.getItem('ekwly_trip_pin_' + tripId) || '';
      if (!resolvedPin) {
        const { data: hostPin } = await supabase.rpc('get_trip_host_pin', { p_trip_id: tripId });
        if (hostPin) resolvedPin = hostPin;
      }
      if (resolvedPin) localStorage.setItem('ekwly_trip_pin_' + tripId, resolvedPin);
      setActiveTripId(tripId);
      setActiveTripPin(resolvedPin || null);
      setReturnToTripId(null);
      navigateTo('trip', `?t=${tripId}`);
    } else {
      showToast('Invalid Trip ID or PIN!', 'error');
    }
  };
  const handleLeaveTrip = () => {
    swrCache.invalidate('home_');
    swrCache.invalidate('ledger_');
    swrCache.invalidate('analytics_');
    window.history.pushState({ view: 'home' }, '', window.location.pathname);
    setActiveTripId(null);
    setActiveTripPin(null);
    setReturnToTripId(null);
    setCurrentView('home');
  };

  const handleLeaveSession = () => {
    swrCache.invalidate('home_');
    swrCache.invalidate('ledger_');
    swrCache.invalidate('analytics_');
    const parentTrip = returnToTripId;
    setActiveSessionId(null);
    setActiveSessionPin(null);
    setActiveSessionName(null);
    setIsHost(false);
    setReturnToTripId(null);
    if (parentTrip) {
      setActiveTripId(parentTrip);
      window.history.pushState({ view: 'trip' }, '', `?t=${parentTrip}`);
      setCurrentView('trip');
    } else {
      window.history.pushState({ view: 'home' }, '', window.location.pathname);
      setCurrentView('home');
    }
  };

  const handleSignOut = async () => {
    swrCache.clearAll();
    routingPromiseRef.current = null;
    await supabase.auth.signOut();
    setIsProfileOpen(false);
    setCurrentView('auth');
    window.history.replaceState({}, '', window.location.pathname);
  };

  const handleSelectDockTab = (tab: DockTab) => {
    if (tab !== currentView) {
      if (tab === 'friends') setFriendsInitialTab('friends');
      navigateTo(tab);
    }
  };
  const handleScannedRoomOrFriendQr = async (scannedUrl: string) => {
    const parsed = utils.parseEkwlyQr(scannedUrl);
    if (parsed?.type === 'session' && parsed.pin) {
      await handleJoinSession(parsed.sessionId, parsed.pin);
    } else if (parsed?.type === 'trip' && parsed.pin) {
      await handleOpenTrip(parsed.tripId, parsed.pin);
    } else if (parsed?.type === 'friend') {
      const { error } = await supabase.rpc('connect_via_invite_qr', {
        p_friend_id: parsed.friendId,
      });
      if (!error) showToast('Friend connected via QR!', 'success');
    } else {
      showToast('Invalid Ekwly QR code.', 'error');
    }
  };
  const isSubView =
    currentView === 'session' ||
    currentView === 'trip' ||
    currentView === 'profile' ||
    currentView === 'friends' ||
    currentView === 'ledger' ||
    currentView === 'analytics';

  const showBottomDock =
    !isAuthChecking &&
    !isOnboarding &&
    (currentView === 'home' ||
      currentView === 'ledger' ||
      currentView === 'friends' ||
      currentView === 'analytics' ||
      currentView === 'profile');

  const getHeaderTitle = () => {
    if (currentView === 'profile') return isOnboarding ? 'Complete Setup' : 'Your Profile';
    if (currentView === 'friends') return 'Friends & Circle';
    if (currentView === 'ledger') return 'Global Ledger';
    if (currentView === 'analytics') return 'Personal Insights';
    if (currentView === 'trip') return 'Group Workspace';
    return 'Split Workbench';
  };
  const isTripInvite = currentView === 'trip';
  const inviteId = isTripInvite ? activeTripId : activeSessionId;
  const invitePin = isTripInvite ? activeTripPin : activeSessionPin;
  const inviteUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}?${isTripInvite ? 't' : 's'}=${inviteId}&p=${invitePin}`
      : '';

  const handleShareInvite = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: isTripInvite ? 'Join my Ekwly Group!' : 'Join my Ekwly Split!',
          text: isTripInvite
            ? `Tap to join our shared hangout/vacation on Ekwly (PIN: ${invitePin}):`
            : `Tap to join my live bill split on Ekwly (PIN: ${invitePin}):`,
          url: inviteUrl,
        });
      } catch (err) {
        console.error('Error sharing:', err);
      }
    } else {
      navigator.clipboard.writeText(inviteUrl);
      showToast('Invite link copied to clipboard!', 'success');
    }
  };

  // Strict Boot Guard: Never allow <Auth /> to flash if auth is checking OR if a user object is present
  if (isAuthChecking || (user && currentView === 'auth')) {
    return (
      <div className="w-full max-w-2xl mx-auto bg-page min-h-dvh flex items-center justify-center">
        <BrandLoader state="lockin" label="Starting Ekwly..." fullScreen />
      </div>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <PwaUpdater />
      <SuccessPulse />
      <div className="ambient-mesh" aria-hidden="true" />
      <div className="w-full max-w-2xl mx-auto bg-transparent relative z-10 md:shadow-stripe md:border-x md:border-border min-h-screen md:min-h-[calc(100vh-64px)] flex flex-col no-scrollbar">
        <SpotlightTour
          isOpen={showTour}
          onClose={() => setShowTour(false)}
          onOpenProPlans={() => setShowProSheet(true)}
        />

        <ProUpgradeSheet
          isOpen={showProSheet}
          onClose={() => setShowProSheet(false)}
          userId={user?.id}
          userEmail={user?.email}
          userName={user?.user_metadata?.full_name}
        />
        <CreateTripSheet
          isOpen={showCreateTripSheet}
          onClose={() => setShowCreateTripSheet(false)}
          userId={user?.id || null}
          defaultMode={createTripDefaultMode}
          onTripCreated={(tripId, pin) => {
            swrCache.invalidate('home_');
            handleOpenTrip(tripId, pin);
          }}
        />
        <QrScannerModal
          isOpen={isScanningRoom}
          title="Scan Ekwly QR"
          onClose={() => setIsScanningRoom(false)}
          onScanSuccess={(text) => void handleScannedRoomOrFriendQr(text)}
        />
        <JoinRoomSheet
          isOpen={showJoinSheet}
          onClose={() => setShowJoinSheet(false)}
          onScanQr={() => setIsScanningRoom(true)}
          onJoinSession={handleJoinSession}
          onJoinTrip={(tId, pin) => handleOpenTrip(tId, pin)}
        />

        {/* UNIFIED STICKY GLASSMORPHIC HEADER (With Top Safe-Area Boundary & Seamless Session Subnav Slot) */}
        {currentView !== 'auth' && currentView !== 'lobby' && (
          <header className="w-full glass-chrome border-b border-border flex flex-col sticky top-0 z-40 pt-safe transition-colors duration-200 gpu-layer">
            <div className="w-full h-15 px-4 flex items-center justify-between">
              {isSubView ? (
                <div className="flex items-center gap-1 min-w-0">
                  {!isOnboarding && (
                    <button
                      type="button"
                      onClick={
                        currentView === 'session'
                          ? handleLeaveSession
                          : currentView === 'trip'
                            ? handleLeaveTrip
                            : () => navigateTo('home')
                      }
                      className="p-2 -ml-2 rounded-full text-primary hover:bg-subtle active:bg-border transition-colors shrink-0"
                      aria-label="Go Back"
                    >
                      <ChevronLeft size={24} />
                    </button>
                  )}
                  <span className="font-bold text-main text-[1.05rem] tracking-tight truncate">
                    {getHeaderTitle()}
                  </span>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => handleSelectDockTab('home')}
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

                {currentView === 'home' && (
                  <button
                    type="button"
                    onClick={() => {
                      utils.haptic('light');
                      setShowJoinSheet(true);
                    }}
                    aria-label="Scan QR or join with PIN"
                    title="Scan QR or enter PIN"
                    className="h-9 px-2.5 rounded-full glass-pill text-primary hover:bg-primary/20 text-xs font-semibold flex items-center gap-1.5 transition-colors"
                  >
                    <QrCode size={15} />
                    <span>Join</span>
                  </button>
                )}

                {(currentView === 'session' || currentView === 'trip') && (
                  <button
                    type="button"
                    onClick={() => {
                      utils.haptic('light');
                      if (typeof window !== 'undefined') {
                        if (currentView === 'session' && activeSessionId) {
                          window.dispatchEvent(
                            new CustomEvent('ekwly:enable-realtime', {
                              detail: { sessionId: activeSessionId },
                            })
                          );
                        } else if (currentView === 'trip' && activeTripId) {
                          window.dispatchEvent(
                            new CustomEvent('ekwly:enable-trip-realtime', {
                              detail: { tripId: activeTripId },
                            })
                          );
                        }
                      }
                      setShowInviteModal(true);
                    }}
                    className="flex items-center gap-1.5 px-3 py-1.5 glass-pill text-primary hover:bg-primary/20 rounded-full text-xs font-semibold transition-colors"
                  >
                    <QrCode size={15} />
                    <span>Invite QR</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleToggleTheme}
                  aria-label="Toggle Theme"
                  className="p-2 rounded-full text-muted hover:text-main hover:bg-subtle transition-colors"
                >
                  {isDark ? <Sun size={20} /> : <Moon size={20} />}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    utils.haptic('light');
                    setIsProfileOpen(true);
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

            {/* Seamless slot where ActiveSession portals the 2-Tab Switcher */}
            <div id="ekwly-header-subnav" className="w-full empty:hidden" />
          </header>
        )}

        {/* UNIFIED 3-WAY QUICK CREATE SHEET (+ Dock Button) */}
        <BottomSheet
          isOpen={showQuickCreate}
          onClose={() => setShowQuickCreate(false)}
          title="Start something new"
        >
          <div className="flex flex-col gap-2.5 pb-2">
            <button
              type="button"
              onClick={() => {
                utils.haptic('medium');
                setShowQuickCreate(false);
                void handleInstantCreateSession();
              }}
              className="w-full p-4 rounded-2xl bg-page/80 hover:bg-subtle border border-border hover:border-primary/45 text-left flex items-center gap-3.5 transition-colors active:scale-[0.98]"
            >
              <div className="w-11 h-11 rounded-xl bg-primary/14 text-primary flex items-center justify-center shrink-0">
                <Receipt size={20} />
              </div>
              <div className="flex flex-col min-w-0">
                <span className="font-semibold text-sm text-main">Split a bill</span>
                <span className="text-xs text-muted">
                  Scan a paper bill or add items for one table
                </span>
              </div>
            </button>
            <button
              type="button"
              onClick={() => {
                utils.haptic('medium');
                setShowQuickCreate(false);
                setCreateTripDefaultMode('continuous');
                setShowCreateTripSheet(true);
              }}
              className="w-full p-4 rounded-2xl bg-page/80 hover:bg-subtle border border-border hover:border-primary/45 text-left flex items-center gap-3.5 transition-colors active:scale-[0.98]"
            >
              <div className="w-11 h-11 rounded-xl bg-primary/14 text-primary flex items-center justify-center shrink-0">
                <Compass size={20} />
              </div>
              <div className="flex flex-col min-w-0">
                <span className="font-semibold text-sm text-main">Start a hangout</span>
                <span className="text-xs text-muted">
                  One running tab across stops — cafe hops, day plans, or late nights
                </span>
              </div>
            </button>
            <button
              type="button"
              onClick={() => {
                utils.haptic('medium');
                setShowQuickCreate(false);
                setCreateTripDefaultMode('by_day');
                setShowCreateTripSheet(true);
              }}
              className="w-full p-4 rounded-2xl bg-page/80 hover:bg-subtle border border-border hover:border-primary/45 text-left flex items-center gap-3.5 transition-colors active:scale-[0.98]"
            >
              <div className="w-11 h-11 rounded-xl bg-primary/14 text-primary flex items-center justify-center shrink-0">
                <Calendar size={20} />
              </div>
              <div className="flex flex-col min-w-0">
                <span className="font-semibold text-sm text-main">Plan a vacation</span>
                <span className="text-xs text-muted">
                  Organized day by day for multi-day getaways &amp; holidays
                </span>
              </div>
            </button>
          </div>
        </BottomSheet>

        {/* INVITE QR SHEET */}
        <BottomSheet
          isOpen={showInviteModal}
          onClose={() => setShowInviteModal(false)}
          title={isTripInvite ? 'Invite to Group' : 'Invite to Table'}
        >
          <div className="flex flex-col items-center">
            <p className="text-sm text-muted text-center mb-6">
              {isTripInvite
                ? 'Have friends scan this QR code to join this hangout or vacation, log expenses, and view the shared ledger.'
                : 'Have your friends scan this QR code to join the live session, or share the direct link below.'}
            </p>

            <div className="bg-white p-6 rounded-3xl shadow-sm border border-border mb-6">
              <QRCode value={inviteUrl} size={200} />
            </div>

            <button
              type="button"
              onClick={handleShareInvite}
              className="w-full min-h-12 mb-6 bg-primary/10 active:bg-primary/20 text-primary border border-primary/20 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition-colors shadow-2xs"
            >
              {typeof navigator !== 'undefined' && typeof navigator.share === 'function' ? (
                <Share size={18} />
              ) : (
                <Copy size={18} />
              )}
              {isTripInvite ? 'Share Group Link' : 'Share Room Link'}
            </button>

            <div className="flex gap-4 w-full">
              <div className="flex-1 bg-subtle border border-border rounded-xl p-3 text-center">
                <p className="text-xs font-semibold text-muted mb-1">
                  {isTripInvite ? 'Group ID' : 'Room ID'}
                </p>
                <p className="text-base font-mono font-bold text-main truncate">{inviteId}</p>
              </div>
              <div className="flex-1 bg-subtle border border-border rounded-xl p-3 text-center">
                <p className="text-xs font-semibold text-muted mb-1">
                  {isTripInvite ? 'Group PIN' : 'Room PIN'}
                </p>
                <p className="text-base font-mono font-bold text-primary tracking-widest tabular-nums">
                  {invitePin}
                </p>
              </div>
            </div>
          </div>
        </BottomSheet>

        {/* ACCOUNT SETTINGS SHEET */}
        <BottomSheet
          isOpen={isProfileOpen}
          onClose={() => setIsProfileOpen(false)}
          title="Account Settings"
        >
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
                  setIsProfileOpen(false);
                  navigateTo('profile');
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
                  onClick={handleSignOut}
                  className="w-full min-h-12 bg-primary/10 hover:bg-primary/20 text-primary border border-primary/25 rounded-xl font-bold flex items-center justify-center gap-2 transition-colors text-sm"
                >
                  <UserCheck size={17} /> Link Google or Email account
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  utils.haptic('light');
                  setIsProfileOpen(false);
                  setShowTour(true);
                }}
                className="w-full min-h-11 bg-page hover:bg-subtle text-main border border-border rounded-xl font-bold flex items-center justify-center gap-2 transition-colors text-xs"
              >
                <HelpCircle size={16} className="text-primary" /> Replay Interactive App Guide
              </button>

              <button
                type="button"
                onClick={handleSignOut}
                className="w-full min-h-12 bg-danger/10 hover:bg-danger/20 text-danger rounded-xl font-bold flex items-center justify-center gap-2 transition-colors text-sm"
              >
                <LogOut size={18} />
                Sign Out
              </button>
            </div>

            <div className="pt-2 border-t border-border flex flex-col items-center gap-3">
              <BrandWordmark height={22} />
              <div className="flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs text-muted font-semibold">
                {(
                  [
                    { slug: 'privacy', label: 'Privacy Policy', danger: false },
                    { slug: 'terms', label: 'Terms of Service', danger: false },
                    { slug: 'refunds', label: 'Refund Policy', danger: false },
                    { slug: 'delete-account', label: 'Delete Account', danger: true },
                  ] as const
                ).map((link) => (
                  <a
                    key={link.slug}
                    href={utils.resolvePath(link.slug)}
                    onClick={(e) => {
                      if (Capacitor.isNativePlatform()) {
                        e.preventDefault();
                        setIsProfileOpen(false);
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

        {/* DYNAMIC VIEW BODY */}
        <main className="flex-1 flex flex-col relative w-full">
          <Suspense fallback={<BrandLoader fullScreen label="Loading Workspace..." />}>
            <AnimatePresence mode="wait" initial={false}>
              {currentView === 'auth' && (
                <motion.div
                  key="auth"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.16 }}
                  className="flex-1 flex flex-col"
                >
                  <Auth onContinueAsGuest={() => navigateTo('home')} />
                </motion.div>
              )}

              {currentView === 'home' && (
                <motion.div
                  key="home"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.15 }}
                  className="flex-1 flex flex-col"
                >
                  <Home
                    onJoinSession={handleJoinSession}
                    onOpenTrip={handleOpenTrip}
                    onOpenCreateTrip={(mode = 'continuous') => {
                      setCreateTripDefaultMode(mode);
                      setShowCreateTripSheet(true);
                    }}
                    onLaunchSquadSession={handleLaunchSquadSession}
                    onViewLedger={() => navigateTo('ledger')}
                    onOpenFriends={(tab = 'friends') => {
                      setFriendsInitialTab(tab);
                      navigateTo('friends');
                    }}
                    onPendingCountChange={setPendingFriendRequests}
                    onOpenProPlans={() => setShowProSheet(true)}
                    onRequireSignIn={handleSignOut}
                    user={user}
                  />
                </motion.div>
              )}

              {currentView === 'profile' && (
                <motion.div
                  key="profile"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.15 }}
                  className="flex-1 flex flex-col"
                >
                  <Profile
                    user={user}
                    onBack={() => navigateTo('home')}
                    isOnboarding={isOnboarding}
                    onComplete={() => {
                      setIsOnboarding(false);
                      navigateTo('home');
                    }}
                  />
                </motion.div>
              )}

              {currentView === 'friends' && (
                <motion.div
                  key="friends"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.15 }}
                  className="flex-1 flex flex-col"
                >
                  <Friends
                    user={user}
                    onBack={() => navigateTo('home')}
                    initialTab={friendsInitialTab}
                    onQuickSplitWithFriend={handleQuickSplitWithFriend}
                    onOpenSession={(sid) =>
                      handleJoinSession(sid, localStorage.getItem('ekwly_pin_' + sid) || '')
                    }
                    onOpenTrip={(tid) => handleOpenTrip(tid)}
                    onPendingCountChange={setPendingFriendRequests}
                  />
                </motion.div>
              )}

              {currentView === 'ledger' && (
                <motion.div
                  key="ledger"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.15 }}
                  className="flex-1 flex flex-col"
                >
                  <Ledger user={user} onBack={() => navigateTo('home')} />
                </motion.div>
              )}

              {currentView === 'analytics' && (
                <motion.div
                  key="analytics"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.15 }}
                  className="flex-1 flex flex-col"
                >
                  <Analytics user={user} onBack={() => navigateTo('home')} />
                </motion.div>
              )}

              {currentView === 'lobby' && (
                <motion.div
                  key="lobby"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 12 }}
                  transition={{ duration: 0.16 }}
                  className="flex-1 flex flex-col"
                >
                  <Lobby
                    initialMode={lobbyMode}
                    onClose={() => navigateTo('home')}
                    onJoin={handleJoinSession}
                    onJoinTrip={(tId, pin) => handleOpenTrip(tId, pin)}
                  />
                </motion.div>
              )}

              {currentView === 'trip' && activeTripId && (
                <motion.div
                  key="trip"
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -16 }}
                  transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                  className="flex-1 flex flex-col"
                >
                  <TripWorkspace
                    tripId={activeTripId}
                    onExit={handleLeaveTrip}
                    onOpenSession={(sid) => handleJoinSession(sid, '', activeTripId)}
                    onCreateVenueBillInTrip={(tid) =>
                      handleInstantCreateSession(null, undefined, tid)
                    }
                    onExportTripBento={(trip, analytics, upiMap, qrRefs) =>
                      exportTripBentoCard({ trip, analytics, upiMap, qrRefs, mode: 'share' })
                    }
                    onExportTripPdf={(mode, trip, analytics, upiMap, qrRefs) =>
                      exportTripToPDF({ trip, analytics, upiMap, qrRefs, mode })
                    }
                  />
                </motion.div>
              )}

              {currentView === 'session' && (
                <motion.div
                  key="session"
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -16 }}
                  transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                  className="flex-1 flex flex-col"
                >
                  <ActiveSession
                    sessionId={activeSessionId}
                    pin={activeSessionPin}
                    initialName={activeSessionName}
                    isHost={isHost}
                    onExit={handleLeaveSession}
                  />
                </motion.div>
              )}
            </AnimatePresence>
          </Suspense>
        </main>

        {showBottomDock && (
          <BottomDock
            activeTab={currentView as DockTab}
            onSelectTab={handleSelectDockTab}
            onNewSession={() => setShowQuickCreate(true)}
            pendingFriendRequests={pendingFriendRequests}
          />
        )}
      </div>
    </MotionConfig>
  );
}
