import { useState, useEffect, useRef, lazy, Suspense } from 'react';
import { motion, AnimatePresence, MotionConfig } from 'framer-motion';
import type { User } from '@supabase/supabase-js';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { supabase } from '../lib/supabase';
import { swrCache } from '../lib/swrCache';
import { invalidateCache } from '../lib/cacheKeys';
import { generatePin, generateRoomId, storage } from '../lib/storage';
import { parseEkwlyInviteQr } from '../lib/validators';
import { enqueueRpc } from '../lib/session/offlineQueue';
import { showToast, utils } from '../lib/utils';
import type { SavedSquad, TripGroupingMode } from '../lib/types';
import { exportTripBentoCard, exportTripToPDF } from '../lib/tripExports';
import Auth from './Auth';
import BottomDock, { type DockTab } from './ui/BottomDock';
import PwaUpdater from './PwaUpdater';
import BrandLoader from './ui/BrandLoader';
import SpotlightTour from './ui/SpotlightTour';
import ProUpgradeSheet from './ui/ProUpgradeSheet';
import SuccessPulse from './ui/SuccessPulse';
import ErrorBoundary from './ui/ErrorBoundary';
import CreateTripSheet from './home/CreateTripSheet';
import JoinRoomSheet from './home/JoinRoomSheet';
import QrScannerModal from './ui/QrScannerModal';
import AppHeader from './router/AppHeader';
import QuickCreateSheet from './router/QuickCreateSheet';
import InviteQrSheet from './router/InviteQrSheet';
import AccountSettingsSheet from './router/AccountSettingsSheet';
import type { FriendProfileItem } from './friends/CreateSquadSheet';

const Home = lazy(() => import('./Home'));
const ActiveSession = lazy(() => import('./ActiveSession'));
const Profile = lazy(() => import('./Profile'));
const Friends = lazy(() => import('./Friends'));
const Ledger = lazy(() => import('./Ledger'));
const Analytics = lazy(() => import('./Analytics'));
const TripWorkspace = lazy(() => import('./trips/TripWorkspace'));

type ViewState =
  'auth' | 'home' | 'session' | 'trip' | 'profile' | 'friends' | 'ledger' | 'analytics';

export default function AppRouter() {
  const [isAuthChecking, setIsAuthChecking] = useState(true);
  const [currentView, setCurrentView] = useState<ViewState>('auth');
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
    if (!isAuthChecking && currentView === 'home' && !storage.isTourCompleted()) {
      const timer = window.setTimeout(() => setShowTour(true), 400);
      return () => window.clearTimeout(timer);
    }
  }, [isAuthChecking, currentView]);

  // Live Realtime incoming friend-request badge on BottomDock (AUD-37)
  useEffect(() => {
    if (!user || user.is_anonymous) {
      setPendingFriendRequests(0);
      return;
    }

    const refreshPendingCount = async () => {
      const { count } = await supabase
        .from('connections')
        .select('user_id', { count: 'exact', head: true })
        .eq('friend_id', user.id)
        .eq('status', 'pending');
      if (typeof count === 'number') setPendingFriendRequests(count);
    };

    void refreshPendingCount();

    const channel = supabase
      .channel(`incoming-reqs-${user.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'connections',
          filter: `friend_id=eq.${user.id}`,
        },
        () => {
          invalidateCache.friends();
          invalidateCache.home();
          void refreshPendingCount();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user]);

  useEffect(() => {
    const checkUserOnboardingAndLinks = async (currentUser: User) => {
      const urlParams = new URLSearchParams(window.location.search);
      const friendToAdd = urlParams.get('add_friend');
      const friendToken = urlParams.get('k');
      if (friendToAdd && friendToAdd !== currentUser.id) {
        if (!friendToken) {
          showToast('Outdated friend invite link. Ask your friend for a fresh QR.', 'error');
        } else {
          const { error } = await supabase.rpc('connect_via_invite_qr', {
            p_friend_id: friendToAdd,
            p_token: friendToken,
          });
          if (!error) {
            invalidateCache.friends();
            invalidateCache.home();
            showToast('Friend connected to your circle!', 'success');
          } else {
            showToast(error.message || 'Invalid or expired friend invite link.', 'error');
          }
        }
        window.history.replaceState({}, '', window.location.pathname);
      }

      if (currentUser.is_anonymous) {
        setIsOnboarding(false);
        return false;
      }

      // Cross-device onboarding check based on @username (never forces repeat if UPI ID was skipped)
      const { data: profile } = await supabase
        .from('profiles')
        .select('username')
        .eq('id', currentUser.id)
        .maybeSingle();

      if (profile?.username || storage.isOnboarded(currentUser.id)) {
        setIsOnboarding(false);
        return false;
      }

      setIsOnboarding(true);
      return true;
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
              let resolvedTripPin = pin || storage.getTripPin(tId);
              if (!resolvedTripPin) {
                const { data: hostPin } = await supabase.rpc('get_trip_host_pin', {
                  p_trip_id: tId,
                });
                if (hostPin) resolvedTripPin = hostPin;
              }
              if (resolvedTripPin) storage.setTripPin(tId, resolvedTripPin);
              setActiveTripId(tId);
              setActiveTripPin(resolvedTripPin || null);
              setCurrentView('trip');
              window.history.replaceState({ view: 'trip' }, '', `?t=${tId}`);
              return;
            }
            showToast('Invalid Group ID or PIN.', 'error');
            window.history.replaceState({ view: 'home' }, '', window.location.pathname);
          }

          if (sId) {
            const { data: isValid } = await supabase.rpc('join_session_with_pin', {
              p_session_id: sId,
              p_pin: pin || null,
            });
            if (isValid) {
              let resolvedPin = pin || storage.getSessionPin(sId);
              if (!resolvedPin) {
                const { data: hostPin } = await supabase.rpc('get_host_session_pin', {
                  p_session_id: sId,
                });
                if (hostPin) resolvedPin = hostPin;
              }
              if (resolvedPin) storage.setSessionPin(sId, resolvedPin);
              const { data: sMeta } = await supabase
                .from('sessions')
                .select('host_id')
                .eq('id', sId)
                .maybeSingle();
              setActiveSessionId(sId);
              setActiveSessionPin(resolvedPin || null);
              setIsHost(
                sMeta?.host_id ? sMeta.host_id === sessionUser.id : storage.isSessionHostFlag(sId)
              );
              setCurrentView('session');
              window.history.replaceState({ view: 'session' }, '', `?s=${sId}`);
              return;
            }
            showToast('Invalid Room ID or PIN.', 'error');
            window.history.replaceState({ view: 'home' }, '', window.location.pathname);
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
        void routeAuthenticatedSession(session.user);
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

    const closeTopModalIfAny = (): boolean => {
      if (modalsRef.current.showJoinSheet) {
        setShowJoinSheet(false);
        return true;
      }
      if (modalsRef.current.showQuickCreate) {
        setShowQuickCreate(false);
        return true;
      }
      if (modalsRef.current.showCreateTripSheet) {
        setShowCreateTripSheet(false);
        return true;
      }
      if (modalsRef.current.isProfileOpen) {
        setIsProfileOpen(false);
        return true;
      }
      if (modalsRef.current.showInviteModal) {
        setShowInviteModal(false);
        return true;
      }
      if (modalsRef.current.showTour) {
        setShowTour(false);
        return true;
      }
      if (modalsRef.current.showProSheet) {
        setShowProSheet(false);
        return true;
      }
      return false;
    };

    const handlePopState = (e: PopStateEvent) => {
      if (closeTopModalIfAny()) return;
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
        if (closeTopModalIfAny()) return;
        if (viewRef.current !== 'home' && viewRef.current !== 'auth') {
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
    const newId = generateRoomId();
    const generatedPin = generatePin(4);
    storage.setSessionHostFlag(newId);
    storage.setSessionPin(newId, generatedPin);
    if (pendingSquadMembers && pendingSquadMembers.length > 0) {
      storage.setPendingSquad(newId, pendingSquadMembers);
    }

    const rpcPayload = {
      p_id: newId,
      p_pin: generatedPin,
      p_name: customInitialName || null,
      p_trip_id: tripId || null,
    };

    if (navigator.onLine) {
      const { error } = await supabase.rpc('create_session_room', rpcPayload);
      if (error) {
        console.error('create_session_room failed:', error);
        showToast('Could not create room. Please try again.', 'error');
        return null;
      }
    } else {
      // Queue RPC first so offline items flush strictly AFTER the room exists (AUD-38)
      enqueueRpc('create_session_room', rpcPayload);
      showToast('Offline room started — will sync when back online.', 'default');
    }

    setActiveSessionId(newId);
    setActiveSessionPin(generatedPin);
    setActiveSessionName(customInitialName || null);
    setIsHost(true);
    setReturnToTripId(tripId || null);
    navigateTo('session', `?s=${newId}`);
    return newId;
  };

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
      let resolvedPin = pin || storage.getSessionPin(id);
      if (!resolvedPin) {
        const { data: hostPin } = await supabase.rpc('get_host_session_pin', { p_session_id: id });
        if (hostPin) resolvedPin = hostPin;
      }
      if (resolvedPin) storage.setSessionPin(id, resolvedPin);
      const { data: sMeta } = await supabase
        .from('sessions')
        .select('host_id')
        .eq('id', id)
        .maybeSingle();
      setActiveSessionId(id);
      setActiveSessionPin(resolvedPin || null);
      setActiveSessionName(null);
      setIsHost(
        sMeta?.host_id && userRef.current
          ? sMeta.host_id === userRef.current.id
          : storage.isSessionHostFlag(id)
      );
      setReturnToTripId(fromTripId || null);
      navigateTo('session', `?s=${id}`);
    } else {
      showToast('Invalid Room ID or PIN (or temporarily rate-limited).', 'error');
    }
  };

  const handleOpenTrip = async (tripId: string, pin?: string | null) => {
    const { data: isValid } = await supabase.rpc('join_trip_with_pin', {
      p_trip_id: tripId,
      p_pin: pin || null,
    });
    if (isValid) {
      let resolvedPin = pin || storage.getTripPin(tripId);
      if (!resolvedPin) {
        const { data: hostPin } = await supabase.rpc('get_trip_host_pin', { p_trip_id: tripId });
        if (hostPin) resolvedPin = hostPin;
      }
      if (resolvedPin) storage.setTripPin(tripId, resolvedPin);
      setActiveTripId(tripId);
      setActiveTripPin(resolvedPin || null);
      setReturnToTripId(null);
      navigateTo('trip', `?t=${tripId}`);
    } else {
      showToast('Invalid Group ID or PIN (or temporarily rate-limited).', 'error');
    }
  };

  const handleLeaveTrip = () => {
    invalidateCache.afterFinancialChange();
    window.history.pushState({ view: 'home' }, '', window.location.pathname);
    setActiveTripId(null);
    setActiveTripPin(null);
    setReturnToTripId(null);
    setCurrentView('home');
  };

  const handleLeaveSession = () => {
    invalidateCache.afterFinancialChange();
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
    const parsed = parseEkwlyInviteQr(scannedUrl);
    if (parsed?.type === 'session' && parsed.pin) {
      await handleJoinSession(parsed.sessionId, parsed.pin);
    } else if (parsed?.type === 'trip' && parsed.pin) {
      await handleOpenTrip(parsed.tripId, parsed.pin);
    } else if (parsed?.type === 'friend') {
      if (!parsed.token) {
        showToast('Outdated friend QR. Ask your friend to show their latest QR.', 'error');
        return;
      }
      const { error } = await supabase.rpc('connect_via_invite_qr', {
        p_friend_id: parsed.friendId,
        p_token: parsed.token,
      });
      if (!error) {
        invalidateCache.friends();
        invalidateCache.home();
        showToast('Friend connected via QR!', 'success');
      } else {
        showToast(error.message || 'Invalid or expired friend QR.', 'error');
      }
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

  const handleOpenInviteQr = () => {
    if (typeof window !== 'undefined') {
      if (currentView === 'session' && activeSessionId) {
        window.dispatchEvent(
          new CustomEvent('ekwly:enable-realtime', { detail: { sessionId: activeSessionId } })
        );
      } else if (currentView === 'trip' && activeTripId) {
        window.dispatchEvent(
          new CustomEvent('ekwly:enable-trip-realtime', { detail: { tripId: activeTripId } })
        );
      }
    }
    setShowInviteModal(true);
  };

  if (isAuthChecking || (user && currentView === 'auth')) {
    return (
      <div className="w-full max-w-2xl mx-auto bg-page min-h-dvh flex items-center justify-center">
        <BrandLoader state="lockin" label="Starting Ekwly..." fullScreen />
      </div>
    );
  }

  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <PwaUpdater />
        <SuccessPulse />
        <div className="ambient-mesh" aria-hidden="true" />
        <div
          className={`w-full mx-auto bg-transparent relative z-10 md:shadow-stripe md:border-x md:border-border min-h-screen md:min-h-[calc(100vh-64px)] flex flex-col no-scrollbar transition-[max-width] duration-200 ${
            currentView === 'session' || currentView === 'trip'
              ? 'max-w-2xl lg:max-w-5xl'
              : 'max-w-2xl'
          }`}
        >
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
              invalidateCache.home();
              void handleOpenTrip(tripId, pin);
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
            onJoinTrip={(tId, pin) => void handleOpenTrip(tId, pin)}
          />

          {currentView !== 'auth' && (
            <AppHeader
              isSubView={isSubView}
              isOnboarding={isOnboarding}
              isHome={currentView === 'home'}
              showInviteQr={currentView === 'session' || currentView === 'trip'}
              isOnline={isOnline}
              isDark={isDark}
              headerTitle={getHeaderTitle()}
              user={user}
              onGoBack={
                currentView === 'session'
                  ? handleLeaveSession
                  : currentView === 'trip'
                    ? handleLeaveTrip
                    : () => navigateTo('home')
              }
              onSelectHome={() => handleSelectDockTab('home')}
              onOpenJoin={() => setShowJoinSheet(true)}
              onOpenInvite={handleOpenInviteQr}
              onToggleTheme={handleToggleTheme}
              onOpenProfile={() => setIsProfileOpen(true)}
            />
          )}

          <QuickCreateSheet
            isOpen={showQuickCreate}
            onClose={() => setShowQuickCreate(false)}
            onSplitBill={() => void handleInstantCreateSession()}
            onStartHangout={() => {
              setCreateTripDefaultMode('continuous');
              setShowCreateTripSheet(true);
            }}
            onPlanVacation={() => {
              setCreateTripDefaultMode('by_day');
              setShowCreateTripSheet(true);
            }}
          />

          <InviteQrSheet
            isOpen={showInviteModal}
            onClose={() => setShowInviteModal(false)}
            isTripInvite={isTripInvite}
            inviteId={inviteId}
            invitePin={invitePin}
            inviteUrl={inviteUrl}
          />

          <AccountSettingsSheet
            isOpen={isProfileOpen}
            onClose={() => setIsProfileOpen(false)}
            user={user}
            onEditProfile={() => navigateTo('profile')}
            onReplayTour={() => setShowTour(true)}
            onSignOut={() => void handleSignOut()}
          />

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
                      onRequireSignIn={() => void handleSignOut()}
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
                        void handleJoinSession(sid, storage.getSessionPin(sid))
                      }
                      onOpenTrip={(tid) => void handleOpenTrip(tid)}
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
                      onOpenSession={(sid) => void handleJoinSession(sid, '', activeTripId)}
                      onCreateVenueBillInTrip={(tid) =>
                        void handleInstantCreateSession(null, undefined, tid)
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
    </ErrorBoundary>
  );
}
