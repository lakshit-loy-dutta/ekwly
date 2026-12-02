import { useState, useEffect, useRef } from 'react';
import { CheckCircle2, Loader2, Plus, Store, Users, X } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useSessionContext } from '../../lib/SessionContext';
import { utils, showToast } from '../../lib/utils';
import type { DatabaseVenue, SavedSquad } from '../../lib/types';
import AnimatedNumber from '../ui/AnimatedNumber';

interface Props {
  savedSquads: SavedSquad[];
  onApplySquad: (squad: SavedSquad) => void;
  onOpenRoster: () => void;
}

export default function SessionContextBar({ savedSquads, onApplySquad, onOpenRoster }: Props) {
  const { isHost, items, members, sessionRules, currentUserId, actions, liveCalculation } =
    useSessionContext();

  const [localVenue, setLocalVenue] = useState<string>(sessionRules.venueName);
  const [venueResults, setVenueResults] = useState<DatabaseVenue[]>([]);
  const [isSearchingVenue, setIsSearchingVenue] = useState(false);
  const [showVenueDropdown, setShowVenueDropdown] = useState(false);
  const [loadedVenueBadge, setLoadedVenueBadge] = useState<string | null>(
    sessionRules.venueName || null
  );
  const isVenueEditedByUserRef = useRef<boolean>(false);

  useEffect(() => {
    setLocalVenue(sessionRules.venueName);
    if (sessionRules.venueName && !isVenueEditedByUserRef.current) {
      setLoadedVenueBadge(sessionRules.venueName);
      setShowVenueDropdown(false);
    }
  }, [sessionRules.venueName]);

  useEffect(() => {
    if (!isVenueEditedByUserRef.current) return;
    const timer = setTimeout(() => {
      if (localVenue !== sessionRules.venueName) {
        actions.updateSessionRulesInDB({ venueName: localVenue });
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [localVenue, sessionRules.venueName, actions]);

  useEffect(() => {
    if (!isVenueEditedByUserRef.current || localVenue.trim().length < 2 || !isHost) {
      setVenueResults([]);
      setShowVenueDropdown(false);
      return;
    }
    const timer = setTimeout(async () => {
      setIsSearchingVenue(true);
      const { data } = await supabase.rpc('search_venues', { search_term: localVenue.trim() });
      const results = (data || []) as DatabaseVenue[];
      if (results.length > 0) {
        if (
          loadedVenueBadge &&
          results[0].name.toLowerCase() === loadedVenueBadge.trim().toLowerCase()
        ) {
          setShowVenueDropdown(false);
        } else {
          setVenueResults(results);
          setShowVenueDropdown(true);
        }
      } else {
        setShowVenueDropdown(false);
      }
      setIsSearchingVenue(false);
    }, 280);
    return () => clearTimeout(timer);
  }, [localVenue, isHost, loadedVenueBadge]);

  const handleSelectVenue = async (venue: DatabaseVenue) => {
    utils.haptic('medium');
    isVenueEditedByUserRef.current = false;
    setLocalVenue(venue.name);
    setLoadedVenueBadge(venue.name);
    setShowVenueDropdown(false);

    const parsedScRate = utils.normalizeScRate(venue.service_charge_rate);
    actions.updateSessionRulesInDB({
      venueName: venue.name,
      isScApplicable: parsedScRate > 0,
      serviceChargeRate: parsedScRate,
    });
    if (Array.isArray(venue.tax_presets) && venue.tax_presets.length > 0) {
      const mappedPresets = venue.tax_presets.map((t) => ({
        id: utils.generateId(),
        name: t.name,
        rate: t.rate,
        split: t.split !== false,
      }));
      await actions.replaceTaxPresetsInDB(mappedPresets);
    }
    showToast(`Loaded tax rules for ${venue.name}.`, 'success');
  };

  return (
    <div className="surface-card rounded-2xl p-3.5 flex flex-col gap-3">
      {/* Compact Venue Input */}
      {isHost && (
        <div className="flex flex-col gap-2">
          <div className="relative flex items-center">
            <div className="absolute left-3.5 text-muted pointer-events-none">
              {isSearchingVenue ? (
                <Loader2 size={15} className="animate-spin text-primary" />
              ) : (
                <Store size={15} />
              )}
            </div>
            <input
              type="text"
              value={localVenue}
              onChange={(e) => {
                isVenueEditedByUserRef.current = true;
                setLocalVenue(e.target.value);
                setLoadedVenueBadge(null);
              }}
              placeholder="Restaurant or venue name (optional)"
              aria-label="Restaurant or venue name"
              className="w-full h-10 bg-page border border-border rounded-xl pl-9 pr-24 text-sm font-medium text-main"
            />
            {loadedVenueBadge && (
              <span className="absolute right-2.5 text-[0.68rem] font-semibold text-emerald-500 bg-emerald-500/12 px-2 py-0.5 rounded-full flex items-center gap-1 pointer-events-none">
                <CheckCircle2 size={11} /> Rules set
              </span>
            )}
          </div>

          {showVenueDropdown && venueResults.length > 0 && (
            <div className="bg-page border border-primary/30 rounded-xl overflow-hidden flex flex-col divide-y divide-border/70">
              <div className="px-3 py-1.5 bg-subtle/60 flex items-center justify-between">
                <span className="text-[0.7rem] font-semibold text-muted">
                  Saved community venues
                </span>
                <button
                  type="button"
                  onClick={() => {
                    isVenueEditedByUserRef.current = false;
                    setShowVenueDropdown(false);
                  }}
                  className="p-1 text-muted hover:text-main"
                  aria-label="Dismiss venue suggestions"
                >
                  <X size={13} />
                </button>
              </div>
              {venueResults.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => handleSelectVenue(v)}
                  className="flex items-center justify-between px-3 py-2.5 hover:bg-subtle/50 text-left gap-3 transition-colors"
                >
                  <div className="flex flex-col min-w-0">
                    <span className="font-semibold text-main text-xs truncate">{v.name}</span>
                    <span className="text-[0.7rem] text-muted truncate">
                      {v.tax_presets ? v.tax_presets.length : 0} tax brackets ·{' '}
                      {v.service_charge_rate > 0
                        ? `${Number((utils.normalizeScRate(v.service_charge_rate) * 100).toFixed(2))}% S.C.`
                        : 'No S.C.'}
                    </span>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-primary text-white text-xs font-semibold shrink-0">
                    Apply
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Compact People Strip */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <span className="text-xs font-semibold text-muted flex items-center gap-1.5">
            <Users size={13} className="text-primary" /> People ({members.length})
          </span>
          <button
            type="button"
            onClick={() => {
              utils.haptic('light');
              onOpenRoster();
            }}
            className="text-xs font-semibold text-primary hover:underline"
          >
            {isHost ? 'Manage & squads' : 'View table'}
          </button>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {members.map((m) => {
            const owed = liveCalculation.individualBreakdowns[m.id]?.totalOwed || 0;
            const isMe = m.user_id === currentUserId;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  utils.haptic('light');
                  onOpenRoster();
                }}
                className={`shrink-0 h-8 px-2.5 rounded-xl border text-xs flex items-center gap-1.5 transition-colors ${
                  isMe
                    ? 'bg-primary/10 border-primary/35 text-main'
                    : 'bg-page border-border text-main hover:border-primary/30'
                }`}
              >
                <span className="font-semibold truncate max-w-24">{m.name}</span>
                <span className="font-bold text-primary tabular-nums">
                  <AnimatedNumber value={owed} />
                </span>
              </button>
            );
          })}
          {isHost && (
            <button
              type="button"
              onClick={() => {
                utils.haptic('light');
                onOpenRoster();
              }}
              className="shrink-0 h-8 px-2.5 rounded-xl border border-dashed border-primary/40 text-primary text-xs font-semibold flex items-center gap-1 hover:bg-primary/5"
            >
              <Plus size={13} /> Add
            </button>
          )}
        </div>
        {isHost && items.length > 0 && members.length <= 1 && (
          <button
            type="button"
            onClick={() => {
              utils.haptic('light');
              onOpenRoster();
            }}
            className="w-full text-left px-3 py-2 rounded-xl bg-primary/10 border border-primary/25 text-xs font-medium text-primary flex items-center justify-between gap-2 hover:bg-primary/15 transition-colors"
          >
            <span>Add friends or pick a squad to start tapping dishes</span>
            <Plus size={14} className="shrink-0" />
          </button>
        )}
        {isHost && members.length <= 1 && savedSquads.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1.5 border-t border-border/60">
            <span className="text-xs text-muted shrink-0 pr-0.5">Squads:</span>
            {savedSquads.map((squad) => (
              <button
                key={squad.id}
                type="button"
                onClick={() => onApplySquad(squad)}
                className="shrink-0 px-2.5 py-1 rounded-lg bg-page hover:bg-subtle text-primary border border-border text-xs font-semibold flex items-center gap-1 active:scale-95 transition-transform"
              >
                <Users size={11} /> + {squad.name} ({squad.members.length})
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
