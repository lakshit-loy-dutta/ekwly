import { useState } from 'react';
import {
  ArrowUpRight,
  Calendar,
  ChevronRight,
  Clock,
  FolderKanban,
  Loader2,
  Plus,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { showToast, utils } from '../../lib/utils';
import type { DatabaseTrip } from '../../lib/types';
import type { LocalTripFolder } from './CreateTripSheet';

interface Props {
  trips: DatabaseTrip[];
  legacyFolders: LocalTripFolder[];
  currentUserId: string | null;
  onOpenTrip: (tripId: string) => void;
  onOpenCreateTrip: () => void;
  onLegacyMigrated: (legacyId: string, newTripId: string) => void;
}

export default function TripsSection({
  trips,
  legacyFolders,
  currentUserId,
  onOpenTrip,
  onOpenCreateTrip,
  onLegacyMigrated,
}: Props) {
  const [migratingId, setMigratingId] = useState<string | null>(null);

  const handleUpgradeLegacyFolder = async (folder: LocalTripFolder) => {
    setMigratingId(folder.id);
    try {
      const tripId = 'tr-' + Date.now().toString(36) + Math.random().toString(36).substring(2, 6);
      const pin = Math.floor(1000 + Math.random() * 9000).toString();
      const { error } = await supabase.rpc('create_trip_workspace', {
        p_id: tripId,
        p_pin: pin,
        p_name: folder.name,
        p_grouping_mode: 'by_day',
        p_members: [],
      });
      if (error) throw error;

      if (folder.sessionIds.length > 0) {
        await Promise.allSettled(
          folder.sessionIds.map((sid) =>
            supabase.rpc('link_session_to_trip', { p_session_id: sid, p_trip_id: tripId })
          )
        );
      }
      if (typeof window !== 'undefined') {
        localStorage.setItem(`ekwly_trip_pin_${tripId}`, pin);
        localStorage.setItem(`ekwly_trip_host_${tripId}`, 'true');
      }
      utils.haptic('medium');
      showToast(`Upgraded "${folder.name}" to a shared trip.`, 'success');
      onLegacyMigrated(folder.id, tripId);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not upgrade legacy folder.';
      showToast(msg, 'error');
    } finally {
      setMigratingId(null);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {/* One-time migration banner for legacy localStorage folders */}
      {legacyFolders.length > 0 && (
        <div className="surface-card border-primary/35 rounded-2xl p-3.5 flex flex-col gap-2.5">
          <div className="flex flex-col gap-0.5">
            <span className="text-xs font-semibold text-primary">
              Upgrade local trip folders to Shared Trips
            </span>
            <span className="text-xs text-muted">
              Sync them across devices, add quick cab/stay expenses, and share live invite QRs.
            </span>
          </div>
          <div className="flex flex-col gap-1.5">
            {legacyFolders.map((folder) => (
              <div
                key={folder.id}
                className="flex items-center justify-between gap-2 bg-page border border-border rounded-xl px-3 py-2"
              >
                <div className="flex flex-col min-w-0">
                  <span className="text-xs font-semibold text-main truncate">{folder.name}</span>
                  <span className="text-[0.68rem] text-muted tabular-nums">
                    {folder.sessionIds.length} {folder.sessionIds.length === 1 ? 'bill' : 'bills'}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={migratingId === folder.id}
                  onClick={() => handleUpgradeLegacyFolder(folder)}
                  className="h-8 px-3 bg-primary hover:bg-primary-hover text-white rounded-lg text-xs font-semibold flex items-center gap-1 shrink-0 disabled:opacity-60"
                >
                  {migratingId === folder.id ? (
                    <Loader2 size={12} className="animate-spin" />
                  ) : (
                    <ArrowUpRight size={13} />
                  )}
                  Upgrade
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {trips.length === 0 ? (
        <div className="surface-card rounded-2xl p-6 text-center flex flex-col items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-page border border-border text-primary flex items-center justify-center">
            <FolderKanban size={20} />
          </div>
          <div className="flex flex-col gap-1 max-w-xs">
            <h4 className="font-semibold text-main text-sm">Shared trips &amp; outings</h4>
            <p className="text-xs text-muted leading-relaxed">
              Combine itemized restaurant bills and quick cab/stay expenses into one dedicated trip
              ledger with consolidated UPI settlements.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenCreateTrip}
            className="h-10 px-4 bg-primary hover:bg-primary-hover text-white rounded-xl font-semibold text-xs flex items-center gap-1.5 transition-colors"
          >
            <Plus size={14} /> New trip or outing
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {trips.map((trip) => {
            const isContinuous = trip.grouping_mode === 'continuous';
            const isHost = currentUserId && trip.host_id === currentUserId;
            return (
              <button
                key={trip.id}
                type="button"
                onClick={() => {
                  utils.haptic('light');
                  onOpenTrip(trip.id);
                }}
                className="surface-card hover:border-primary/40 rounded-2xl p-4 text-left flex items-center justify-between gap-3 transition-colors active:scale-[0.99]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-primary/12 text-primary flex items-center justify-center shrink-0">
                    {isContinuous ? <Clock size={18} /> : <Calendar size={18} />}
                  </div>
                  <div className="flex flex-col min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-semibold text-main text-sm truncate">{trip.name}</span>
                      {!isHost && (
                        <span className="px-1.5 py-0.5 rounded-md bg-primary/12 text-primary text-[0.62rem] font-semibold shrink-0">
                          Joined
                        </span>
                      )}
                    </div>
                    <span className="text-xs text-muted truncate mt-0.5">
                      {isContinuous ? 'Outing / crawl' : 'Multi-day trip'} ·{' '}
                      {new Date(trip.created_at).toLocaleDateString(undefined, {
                        month: 'short',
                        day: 'numeric',
                      })}
                    </span>
                  </div>
                </div>
                <ChevronRight size={17} className="text-muted shrink-0" />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
