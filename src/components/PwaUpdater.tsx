import { useEffect, useState, useCallback } from 'react';
import { Capacitor } from '@capacitor/core';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { DownloadCloud, ExternalLink, Loader2, X } from 'lucide-react';
import { storage } from '../lib/storage';
import { showToast } from '../lib/utils';

const OTA_MANIFEST_URL = 'https://lakshit-loy-dutta.github.io/ekwly/version.json';

interface OtaManifest {
  version?: string;
  appVersion?: string;
  target?: string;
  minNativeBuild?: number;
  latestNativeBuild?: number;
  sha256?: string;
  bundleUrl?: string;
  apkUrl?: string;
}

type PendingNativeUpdate =
  | { kind: 'ota'; version: string; bundleUrl: string; sha256?: string }
  | { kind: 'binary'; appVersion: string; apkUrl: string | null };

function UpdateBanner({
  title,
  subtitle,
  actionLabel,
  isExternal = false,
  isApplying,
  onApply,
  onDismiss,
}: {
  title: string;
  subtitle: string;
  actionLabel: string;
  isExternal?: boolean;
  isApplying: boolean;
  onApply: () => void;
  onDismiss: () => void;
}) {
  return (
    <div
      style={{ top: 'calc(1rem + var(--safe-top, 0px))' }}
      className="fixed left-4 right-4 z-9999 mx-auto max-w-md bg-primary text-white p-3.5 rounded-2xl shadow-2xl flex items-center justify-between gap-3"
    >
      <div className="flex items-center gap-3 min-w-0">
        <div className="bg-white/20 p-2 rounded-full shrink-0">
          {isApplying ? (
            <Loader2 size={18} className="animate-spin" />
          ) : isExternal ? (
            <ExternalLink size={18} />
          ) : (
            <DownloadCloud size={18} />
          )}
        </div>
        <div className="flex flex-col min-w-0">
          <span className="font-bold text-sm truncate">{title}</span>
          <span className="text-xs text-white/85 truncate">{subtitle}</span>
        </div>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          disabled={isApplying}
          onClick={onApply}
          className="bg-white text-primary px-3.5 py-2 rounded-xl font-bold text-xs shadow-sm active:scale-95 transition-transform disabled:opacity-60"
        >
          {isApplying ? 'Updating...' : actionLabel}
        </button>
        {!isApplying && (
          <button
            type="button"
            onClick={onDismiss}
            className="p-1.5 text-white/75 hover:text-white transition-colors"
            aria-label="Dismiss update banner"
          >
            <X size={18} />
          </button>
        )}
      </div>
    </div>
  );
}

function WebSwUpdater() {
  const [swRegistration, setSwRegistration] = useState<ServiceWorkerRegistration | null>(null);
  const {
    needRefresh: [needSwRefresh, setNeedSwRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegistered(r: ServiceWorkerRegistration | undefined) {
      if (r) {
        r.update();
        setSwRegistration(r);
      }
    },
    onRegisterError(error: unknown) {
      console.error('SW registration error', error);
    },
  });

  useEffect(() => {
    if (!swRegistration) return;
    const intervalId = window.setInterval(() => swRegistration.update(), 60 * 60 * 1000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') swRegistration.update();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [swRegistration]);

  if (!needSwRefresh) return null;
  return (
    <UpdateBanner
      title="Web update ready"
      subtitle="Reload to load the latest Ekwly build."
      actionLabel="Reload"
      isApplying={false}
      onApply={() => updateServiceWorker(true)}
      onDismiss={() => setNeedSwRefresh(false)}
    />
  );
}

function NativeOtaUpdater() {
  const [pendingUpdate, setPendingUpdate] = useState<PendingNativeUpdate | null>(null);
  const [isApplyingOta, setIsApplyingOta] = useState(false);

  const checkNativeUpdate = useCallback(async () => {
    if (typeof window === 'undefined' || !navigator.onLine) return;
    const buildSha = typeof __APP_BUILD_SHA__ !== 'undefined' ? __APP_BUILD_SHA__ : 'dev';
    const installedNativeBuild =
      typeof __APP_NATIVE_BUILD__ === 'number' ? __APP_NATIVE_BUILD__ : 0;

    if (buildSha === 'dev') return;

    const storedNativeBuild = storage.getOtaNativeBuild();
    if (installedNativeBuild > storedNativeBuild) {
      storage.setOtaNativeBuild(installedNativeBuild);
      storage.clearOtaSha();
    }

    try {
      const res = await fetch(`${OTA_MANIFEST_URL}?t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) return;
      const manifest = (await res.json()) as OtaManifest;
      if (!manifest?.version || manifest.target !== 'capacitor') return;

      const minRequiredNative = Number(manifest.minNativeBuild || 0);
      if (minRequiredNative > 0 && installedNativeBuild < minRequiredNative) {
        setPendingUpdate({
          kind: 'binary',
          appVersion: manifest.appVersion || 'new version',
          apkUrl: manifest.apkUrl || null,
        });
        return;
      }

      if (!manifest.bundleUrl) return;
      const baselineVersion = storage.getOtaSha() || buildSha;
      if (baselineVersion !== manifest.version) {
        setPendingUpdate({
          kind: 'ota',
          version: manifest.version,
          bundleUrl: manifest.bundleUrl,
          sha256: manifest.sha256,
        });
      }
    } catch (err) {
      console.warn('OTA manifest check skipped:', err);
    }
  }, []);

  useEffect(() => {
    import('@capgo/capacitor-updater')
      .then(({ CapacitorUpdater }) => {
        CapacitorUpdater.notifyAppReady();
      })
      .catch((err) => console.warn('CapacitorUpdater notifyAppReady failed:', err));

    void checkNativeUpdate();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void checkNativeUpdate();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [checkNativeUpdate]);

  const handleApply = async () => {
    if (!pendingUpdate) return;
    if (pendingUpdate.kind === 'binary') {
      if (Capacitor.getPlatform() === 'android' && pendingUpdate.apkUrl) {
        try {
          const { Browser } = await import('@capacitor/browser');
          await Browser.open({ url: pendingUpdate.apkUrl });
        } catch {
          window.open(pendingUpdate.apkUrl, '_blank', 'noopener,noreferrer');
        }
      } else {
        showToast('Install the latest build from TestFlight or the App Store.', 'default');
      }
      return;
    }

    setIsApplyingOta(true);
    try {
      const { CapacitorUpdater } = await import('@capgo/capacitor-updater');
      const bundle = await CapacitorUpdater.download({
        url: pendingUpdate.bundleUrl,
        version: pendingUpdate.version,
        ...(pendingUpdate.sha256 ? { checksum: pendingUpdate.sha256 } : {}),
      });
      storage.setOtaSha(pendingUpdate.version);
      await CapacitorUpdater.set(bundle);
    } catch (err) {
      console.error('OTA update error:', err);
      showToast('Update verification or download failed. Please retry.', 'error');
      setIsApplyingOta(false);
    }
  };

  if (!pendingUpdate) return null;
  if (pendingUpdate.kind === 'binary') {
    const isAndroid = Capacitor.getPlatform() === 'android';
    return (
      <UpdateBanner
        title={`Ekwly v${pendingUpdate.appVersion} available`}
        subtitle={
          isAndroid
            ? 'Includes native upgrades — download latest APK.'
            : 'Update via TestFlight or App Store.'
        }
        actionLabel={isAndroid ? 'Download APK' : 'OK'}
        isExternal={isAndroid}
        isApplying={false}
        onApply={handleApply}
        onDismiss={() => setPendingUpdate(null)}
      />
    );
  }
  return (
    <UpdateBanner
      title={isApplyingOta ? 'Installing update...' : 'App update ready'}
      subtitle={
        isApplyingOta
          ? 'Verifying & applying new Ekwly bundle...'
          : 'Tap to reload with latest fixes.'
      }
      actionLabel="Update"
      isApplying={isApplyingOta}
      onApply={handleApply}
      onDismiss={() => setPendingUpdate(null)}
    />
  );
}

export default function PwaUpdater() {
  return Capacitor.isNativePlatform() ? <NativeOtaUpdater /> : <WebSwUpdater />;
}
