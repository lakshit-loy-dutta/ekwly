import { useState, useEffect } from 'react';
import { Calendar, Check, ChevronDown, ChevronUp, Compass, Loader2, Users, X } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { getGroupMeta } from '../../lib/groupMeta';
import { generatePin, generateTripId, storage } from '../../lib/storage';
import { fetchSavedSquads } from '../../lib/squads';
import { showToast, utils } from '../../lib/utils';
import type { DatabaseSession, SavedSquad, TripGroupingMode } from '../../lib/types';
import BottomSheet from '../ui/BottomSheet';

export interface LocalTripFolder {
  id: string;
  name: string;
  sessionIds: string[];
  createdAt: string;
}

interface QuickFriend {
  id: string;
  name: string;
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  userId: string | null;
  defaultMode?: TripGroupingMode;
  onTripCreated: (tripId: string, pin: string) => void;
}

export default function CreateTripSheet({
  isOpen,
  onClose,
  userId,
  defaultMode = 'continuous',
  onTripCreated,
}: Props) {
  const [name, setName] = useState('');
  const [groupingMode, setGroupingMode] = useState<TripGroupingMode>(defaultMode);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [savedSquads, setSavedSquads] = useState<SavedSquad[]>([]);
  const [friends, setFriends] = useState<QuickFriend[]>([]);
  const [selectedFriends, setSelectedFriends] = useState<QuickFriend[]>([]);
  const [customGuests, setCustomGuests] = useState<string[]>([]);
  const [guestInput, setGuestInput] = useState('');
  const [showLinkBills, setShowLinkBills] = useState(false);
  const [unlinkedSessions, setUnlinkedSessions] = useState<DatabaseSession[]>([]);
  const [selectedSessionIds, setSelectedSessionIds] = useState<string[]>([]);
  const [isCreating, setIsCreating] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setGroupingMode(defaultMode);
    setShowLinkBills(false);
  }, [isOpen, defaultMode]);

  useEffect(() => {
    if (!isOpen || !userId) return;
    let active = true;
    const loadData = async () => {
      const [graphRes, sessionsRes, squads] = await Promise.all([
        supabase.rpc('get_social_graph'),
        supabase
          .from('sessions')
          .select('id, name, venue_name, host_id, status, created_at, trip_id')
          .eq('host_id', userId)
          .is('trip_id', null)
          .order('created_at', { ascending: false })
          .limit(12),
        fetchSavedSquads(userId, false),
      ]);
      if (!active) return;
      setUnlinkedSessions((sessionsRes.data || []) as DatabaseSession[]);
      setSavedSquads(squads);
      const graph = (graphRes.data || {}) as { friends?: QuickFriend[] };
      setFriends(Array.isArray(graph.friends) ? graph.friends : []);
    };
    void loadData();
    return () => {
      active = false;
    };
  }, [isOpen, userId]);

  const applySquad = (squad: SavedSquad) => {
    utils.haptic('light');
    const nextFriends = [...selectedFriends];
    const nextGuests = [...customGuests];
    for (const m of squad.members) {
      if (m.user_id) {
        if (!nextFriends.some((f) => f.id === m.user_id)) {
          nextFriends.push({ id: m.user_id, name: m.name });
        }
      } else if (!nextGuests.some((g) => g.toLowerCase() === m.name.toLowerCase())) {
        nextGuests.push(m.name);
      }
    }
    setSelectedFriends(nextFriends);
    setCustomGuests(nextGuests);
  };

  const addGuest = () => {
    const trimmed = guestInput.trim();
    if (trimmed && !customGuests.some((g) => g.toLowerCase() === trimmed.toLowerCase())) {
      setCustomGuests((prev) => [...prev, trimmed]);
      setGuestInput('');
    }
  };

  const getBillLabel = (s: DatabaseSession) =>
    (s.venue_name || s.name || '').trim() ||
    `${new Date(s.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} bill`;

  const meta = getGroupMeta(groupingMode);
  const hangoutMeta = getGroupMeta('continuous');
  const vacationMeta = getGroupMeta('by_day');

  const handleSubmit = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      showToast(`Give this ${meta.singularLower} a name (${meta.namePlaceholder}).`, 'error');
      return;
    }
    setIsCreating(true);
    try {
      const tripId = generateTripId();
      const pin = generatePin(4);
      const membersPayload = [
        ...selectedFriends.map((f) => ({ name: f.name, user_id: f.id })),
        ...customGuests.map((g) => ({ name: g, user_id: null })),
      ];
      const { error } = await supabase.rpc('create_trip_workspace', {
        p_id: tripId,
        p_pin: pin,
        p_name: trimmed,
        p_grouping_mode: groupingMode,
        p_start_date: groupingMode === 'by_day' && startDate ? startDate : null,
        p_end_date: groupingMode === 'by_day' && endDate ? endDate : null,
        p_members: membersPayload,
      });
      if (error) throw error;
      if (selectedSessionIds.length > 0) {
        await Promise.all(
          selectedSessionIds.map((sid) =>
            supabase.rpc('link_session_to_trip', { p_session_id: sid, p_trip_id: tripId })
          )
        );
      }
      storage.setTripPin(tripId, pin);
      storage.setTripHostFlag(tripId);
      utils.haptic('medium');
      setName('');
      setStartDate('');
      setEndDate('');
      setSelectedFriends([]);
      setCustomGuests([]);
      setGuestInput('');
      setSelectedSessionIds([]);
      onClose();
      onTripCreated(tripId, pin);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not create workspace.';
      showToast(msg, 'error');
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <BottomSheet isOpen={isOpen} onClose={onClose} title={meta.createTitle}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-4 pb-4">
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => {
              utils.haptic('light');
              setGroupingMode('continuous');
            }}
            className={`p-3.5 rounded-2xl border text-left flex flex-col gap-1.5 transition-colors ${
              meta.isHangout
                ? 'bg-primary/14 border-primary/55 text-main'
                : 'bg-page/70 border-border text-muted hover:text-main'
            }`}
          >
            <span className="text-xs font-bold flex items-center gap-1.5 text-main">
              <Compass size={14} className="text-primary" /> {hangoutMeta.singular}
            </span>
            <span className="text-[0.72rem] text-muted leading-snug">
              {hangoutMeta.modeDescription}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              utils.haptic('light');
              setGroupingMode('by_day');
            }}
            className={`p-3.5 rounded-2xl border text-left flex flex-col gap-1.5 transition-colors ${
              !meta.isHangout
                ? 'bg-primary/14 border-primary/55 text-main'
                : 'bg-page/70 border-border text-muted hover:text-main'
            }`}
          >
            <span className="text-xs font-bold flex items-center gap-1.5 text-main">
              <Calendar size={14} className="text-primary" /> {vacationMeta.singular}
            </span>
            <span className="text-[0.72rem] text-muted leading-snug">
              {vacationMeta.modeDescription}
            </span>
          </button>
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-semibold text-muted">{meta.namePrompt}</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={meta.namePlaceholder}
            className="w-full h-11 bg-page border border-border rounded-xl px-3.5 text-sm font-medium"
            required
          />
        </div>

        {!meta.isHangout && (
          <div className="grid grid-cols-2 gap-2.5">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-semibold text-muted">Starts (optional)</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="h-10 bg-page border border-border rounded-xl px-3 text-xs font-semibold"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs font-semibold text-muted">Ends (optional)</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="h-10 bg-page border border-border rounded-xl px-3 text-xs font-semibold"
              />
            </div>
          </div>
        )}

        <div className="flex flex-col gap-2">
          <span className="text-xs font-semibold text-muted flex items-center gap-1.5">
            <Users size={12} className="text-primary" /> Who&apos;s coming?
          </span>
          {savedSquads.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {savedSquads.map((sq) => (
                <button
                  key={sq.id}
                  type="button"
                  onClick={() => applySquad(sq)}
                  className="shrink-0 h-8 px-2.5 rounded-lg bg-primary/12 text-primary border border-primary/30 text-xs font-semibold"
                >
                  + {sq.name} ({sq.members.length})
                </button>
              ))}
            </div>
          )}
          <div className="flex flex-wrap gap-1.5">
            <span className="h-8 px-2.5 rounded-xl text-xs font-semibold bg-emerald-500/12 text-emerald-500 border border-emerald-500/30 inline-flex items-center gap-1">
              <Check size={12} /> You
            </span>
            {friends.map((f) => {
              const isSel = selectedFriends.some((sf) => sf.id === f.id);
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    utils.haptic('light');
                    setSelectedFriends((prev) =>
                      isSel ? prev.filter((sf) => sf.id !== f.id) : [...prev, f]
                    );
                  }}
                  className={`h-8 px-2.5 rounded-xl text-xs font-semibold border flex items-center gap-1 transition-colors ${
                    isSel
                      ? 'bg-primary text-white border-primary'
                      : 'bg-page text-main border-border hover:border-primary/40'
                  }`}
                >
                  {isSel && <Check size={12} />} {f.name}
                </button>
              );
            })}
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={guestInput}
              onChange={(e) => setGuestInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addGuest();
                }
              }}
              placeholder="Add someone by name..."
              className="flex-1 h-10 bg-page border border-border rounded-xl px-3 text-xs font-medium"
            />
            <button
              type="button"
              onClick={addGuest}
              className="h-10 px-3.5 bg-page hover:bg-subtle text-primary border border-border rounded-xl text-xs font-semibold shrink-0"
            >
              Add
            </button>
          </div>
          {customGuests.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {customGuests.map((g, idx) => (
                <span
                  key={idx}
                  className="px-2.5 py-1 rounded-lg bg-page border border-border text-xs font-medium text-main inline-flex items-center gap-1.5"
                >
                  {g}
                  <button
                    type="button"
                    aria-label={`Remove ${g}`}
                    onClick={() => setCustomGuests((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-muted hover:text-danger"
                  >
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>

        {unlinkedSessions.length > 0 && (
          <div className="border-t border-border/70 pt-2">
            <button
              type="button"
              onClick={() => setShowLinkBills(!showLinkBills)}
              className="w-full flex items-center justify-between py-1.5 text-xs font-semibold text-muted hover:text-main"
            >
              <span>
                Link existing bills
                {selectedSessionIds.length > 0 ? ` (${selectedSessionIds.length} selected)` : ''}
              </span>
              {showLinkBills ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
            </button>
            {showLinkBills && (
              <div className="mt-2 bg-page border border-border rounded-2xl divide-y divide-border max-h-44 overflow-y-auto">
                {unlinkedSessions.map((s) => {
                  const isSel = selectedSessionIds.includes(s.id);
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() =>
                        setSelectedSessionIds((prev) =>
                          isSel ? prev.filter((id) => id !== s.id) : [...prev, s.id]
                        )
                      }
                      className="w-full flex items-center justify-between px-3.5 py-2.5 text-left hover:bg-subtle/50"
                    >
                      <div className="flex flex-col min-w-0 pr-2">
                        <span className="font-semibold text-xs text-main truncate">
                          {getBillLabel(s)}
                        </span>
                        <span className="text-[0.68rem] text-muted truncate">
                          {new Date(s.created_at).toLocaleDateString(undefined, {
                            month: 'short',
                            day: 'numeric',
                          })}{' '}
                          · {s.status === 'locked' ? 'Locked' : 'Draft'}
                        </span>
                      </div>
                      <div
                        className={`w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 transition-colors ${
                          isSel
                            ? 'bg-primary border-primary text-white'
                            : 'border-muted/50 bg-surface'
                        }`}
                      >
                        {isSel && <Check size={12} />}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <button
          type="submit"
          disabled={isCreating}
          className="w-full h-11 mt-1 bg-primary hover:bg-primary-hover text-white font-semibold rounded-xl text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
        >
          {isCreating && <Loader2 size={15} className="animate-spin" />}
          {meta.createButtonLabel}
        </button>
      </form>
    </BottomSheet>
  );
}
