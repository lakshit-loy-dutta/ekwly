import { useState } from 'react';
import { ArrowUpRight, ChevronRight, Loader2, Plus } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { getGroupMeta } from '../../lib/groupMeta';
import { generatePin, generateTripId, storage } from '../../lib/storage';
import { showToast, utils } from '../../lib/utils';
import type { DatabaseTrip, TripGroupingMode } from '../../lib/types';
import type { LocalTripFolder } from './CreateTripSheet';

interface Props {
  mode: TripGroupingMode;
  trips: DatabaseTrip[];
  legacyFolders: LocalTripFolder[];
  currentUserId: string | null;
  onOpenTrip: (tripId: string) => void;
  onOpenCreateTrip: (mode: TripGroupingMode) => void;
  onLegacyMigrated: (legacyId: string, newTripId: string) => void;
}

export default function TripsSection({
  mode,
  trips,
  legacyFolders,
  currentUserId,
  onOpenTrip,
  onOpenCreateTrip,
  onLegacyMigrated,
}: Props) {
  const [migratingId, setMigratingId] = useState<string | null>(null);
  const meta = getGroupMeta(mode);
  const ModeIcon = meta.icon;

  const handleUpgradeLegacyFolder = async (folder: LocalTripFolder) => {
    setMigratingId(folder.id);
    try {
      const tripId = generateTripId();
      const pin = generatePin(4);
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
      storage.setTripPin(tripId, pin);
      storage.setTripHostFlag(tripId);
      utils.haptic('medium');
      showToast(`Upgraded "${folder.name}" to a shared vacation.`, 'success');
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
      {!meta.isHangout && legacyFolders.length > 0 && (
        <div className="surface-card border-primary/35 rounded-2xl p-3.5 flex flex-col gap-2.5">
          <div className="flex flex-col gap-0.5">
            <span className="text-xs font-semibold text-primary">
              Upgrade local folders to Shared Vacations
            </span>
            <span className="text-xs text-muted">
              Sync across devices, log quick cab/stay expenses, and share live invite QRs.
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
                  onClick={() => void handleUpgradeLegacyFolder(folder)}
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
        <div className="surface-card border-dashed rounded-2xl p-6 text-center flex flex-col items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-page border border-border text-primary flex items-center justify-center">
            <ModeIcon size={20} />
          </div>
          <div className="flex flex-col gap-1 max-w-xs">
            <h4 className="font-semibold text-main text-sm">{meta.emptyTitle}</h4>
            <p className="text-xs text-muted leading-relaxed">{meta.emptyDescription}</p>
          </div>
          <button
            type="button"
            onClick={() => onOpenCreateTrip(mode)}
            className="h-10 px-4 bg-primary hover:bg-primary-hover text-white rounded-xl font-semibold text-xs flex items-center gap-1.5 transition-colors"
          >
            <Plus size={14} /> {meta.createTitle}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {trips.map((trip) => {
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
                    <ModeIcon size={18} />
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
                      {trip.start_date
                        ? new Date(trip.start_date).toLocaleDateString(undefined, {
                            month: 'short',
                            day: 'numeric',
                          })
                        : new Date(trip.created_at).toLocaleDateString(undefined, {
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
