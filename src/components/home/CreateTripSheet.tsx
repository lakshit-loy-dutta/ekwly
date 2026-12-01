import { useState, useEffect } from 'react';
import { Calendar, Check, Clock, Loader2, Users, X } from 'lucide-react';
import { supabase } from '../../lib/supabase';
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
  savedSquads: SavedSquad[];
  recentSessions: DatabaseSession[];
  getSessionTitle: (session: DatabaseSession) => string;
  onTripCreated: (tripId: string, pin: string) => void;
}

export default function CreateTripSheet({
  isOpen,
  onClose,
  userId,
  savedSquads,
  recentSessions,
  getSessionTitle,
  onTripCreated,
}: Props) {
  const [name, setName] = useState('');
  const [groupingMode, setGroupingMode] = useState<TripGroupingMode>('by_day');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [friends, setFriends] = useState<QuickFriend[]>([]);
  const [selectedFriends, setSelectedFriends] = useState<QuickFriend[]>([]);
  const [customGuests, setCustomGuests] = useState<string[]>([]);
  const [guestInput, setGuestInput] = useState('');
  const [selectedSessionIds, setSelectedSessionIds] = useState<string[]>([]);
  const [isCreating, setIsCreating] = useState(false);

  useEffect(() => {
    if (!isOpen || !userId) return;
    let active = true;
    const loadFriends = async () => {
      const { data: conns } = await supabase
        .from('connections')
        .select('user_id, friend_id')
        .or(`user_id.eq.${userId},friend_id.eq.${userId}`);
      if (!active || !conns || conns.length === 0) return;
      const ids = conns.map((c) => (c.user_id === userId ? c.friend_id : c.user_id));
      const { data: profiles } = await supabase.rpc('get_related_profiles', { p_user_ids: ids });
      if (active && profiles) {
        setFriends(profiles as QuickFriend[]);
      }
    };
    loadFriends();
    return () => {
      active = false;
    };
  }, [isOpen, userId]);

  const unlinkedSessions = recentSessions.filter((s) => !s.trip_id && s.host_id === userId);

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

  const handleSubmit = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      showToast('Enter a name (e.g. Goa Oct 26 or Indiranagar crawl).', 'error');
      return;
    }

    setIsCreating(true);
    try {
      const tripId = 'tr-' + Date.now().toString(36) + Math.random().toString(36).substring(2, 6);
      const pin = Math.floor(1000 + Math.random() * 9000).toString();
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

      if (typeof window !== 'undefined') {
        localStorage.setItem(`ekwly_trip_pin_${tripId}`, pin);
        localStorage.setItem(`ekwly_trip_host_${tripId}`, 'true');
      }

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
      const msg = err instanceof Error ? err.message : 'Could not create trip.';
      showToast(msg, 'error');
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <BottomSheet isOpen={isOpen} onClose={onClose} title="New shared trip or outing">
      <form onSubmit={handleSubmit} className="flex flex-col gap-4 pb-4">
        {/* Grouping Mode Selector */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              utils.haptic('light');
              setGroupingMode('by_day');
            }}
            className={`p-3 rounded-2xl border text-left flex flex-col gap-1 transition-colors ${
              groupingMode === 'by_day'
                ? 'bg-primary/10 border-primary/45 text-main'
                : 'bg-page border-border text-muted hover:text-main'
            }`}
          >
            <span className="text-xs font-bold flex items-center gap-1.5 text-main">
              <Calendar size={14} className="text-primary" /> Multi-day trip
            </span>
            <span className="text-[0.7rem] text-muted leading-snug">
              Grouped by day (Day 1, Day 2…). Great for vacations &amp; offsites.
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              utils.haptic('light');
              setGroupingMode('continuous');
            }}
            className={`p-3 rounded-2xl border text-left flex flex-col gap-1 transition-colors ${
              groupingMode === 'continuous'
                ? 'bg-primary/10 border-primary/45 text-main'
                : 'bg-page border-border text-muted hover:text-main'
            }`}
          >
            <span className="text-xs font-bold flex items-center gap-1.5 text-main">
              <Clock size={14} className="text-primary" /> Outing / crawl
            </span>
            <span className="text-[0.7rem] text-muted leading-snug">
              Continuous Stop 1..N feed with no midnight split. Ideal for bar hops.
            </span>
          </button>
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-semibold text-muted">
            {groupingMode === 'continuous' ? 'Outing name' : 'Trip name'}
          </label>
          <input
            type="text"
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={
              groupingMode === 'continuous'
                ? 'e.g. Indiranagar bar hop, Friday crawl'
                : 'e.g. Goa Oct 26, Coorg weekend'
            }
            className="w-full h-11 bg-page border border-border rounded-xl px-3.5 text-sm font-medium"
            required
          />
        </div>

        {groupingMode === 'by_day' && (
          <div className="grid grid-cols-2 gap-2.5">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-semibold text-muted">Start date (optional)</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="h-10 bg-page border border-border rounded-xl px-3 text-xs font-semibold"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs font-semibold text-muted">End date (optional)</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="h-10 bg-page border border-border rounded-xl px-3 text-xs font-semibold"
              />
            </div>
          </div>
        )}

        {/* Crew Pre-Population */}
        <div className="flex flex-col gap-2">
          <span className="text-xs font-semibold text-muted flex items-center gap-1.5">
            <Users size={12} className="text-primary" /> Crew (you&apos;re added automatically)
          </span>

          {savedSquads.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {savedSquads.map((sq) => (
                <button
                  key={sq.id}
                  type="button"
                  onClick={() => applySquad(sq)}
                  className="shrink-0 h-8 px-2.5 rounded-lg bg-primary/10 text-primary border border-primary/25 text-xs font-semibold"
                >
                  + {sq.name} ({sq.members.length})
                </button>
              ))}
            </div>
          )}

          {friends.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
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
          )}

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
              placeholder="Add non-app guest name..."
              className="flex-1 h-10 bg-page border border-border rounded-xl px-3 text-xs font-medium"
            />
            <button
              type="button"
              onClick={addGuest}
              className="h-10 px-3 bg-page hover:bg-subtle text-primary border border-border rounded-xl text-xs font-semibold shrink-0"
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

        {/* Optional: Link Existing Standalone Bills */}
        {unlinkedSessions.length > 0 && (
          <div className="flex flex-col gap-2">
            <label className="text-xs font-semibold text-muted">
              Include existing bills (optional · {selectedSessionIds.length})
            </label>
            <div className="bg-page border border-border rounded-2xl divide-y divide-border max-h-40 overflow-y-auto">
              {unlinkedSessions.slice(0, 10).map((s) => {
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
                        {getSessionTitle(s)}
                      </span>
                      <span className="text-[0.68rem] text-muted truncate">
                        {new Date(s.created_at).toLocaleDateString()} · {s.status}
                      </span>
                    </div>
                    <div
                      className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                        isSel ? 'bg-primary border-primary text-white' : 'border-border'
                      }`}
                    >
                      {isSel && <Check size={12} />}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={isCreating}
          className="w-full h-11 mt-1 bg-primary hover:bg-primary-hover text-white font-semibold rounded-xl text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
        >
          {isCreating && <Loader2 size={15} className="animate-spin" />}
          Create {groupingMode === 'continuous' ? 'outing' : 'trip'}
        </button>
      </form>
    </BottomSheet>
  );
}
