import { supabase } from './supabase';
import { swrCache } from './swrCache';
import { cacheKeys, invalidateCache } from './cacheKeys';
import { storage } from './storage';
import { utils } from './utils';
import type { SavedSquad, SquadMember } from './types';

interface DbSavedSquadRow {
  id: string;
  name: string;
  members: SquadMember[];
  created_at: string;
}

function mapRow(row: DbSavedSquadRow): SavedSquad {
  return {
    id: row.id,
    name: row.name,
    members: Array.isArray(row.members) ? row.members : [],
    createdAt: row.created_at,
  };
}

export async function fetchSavedSquads(
  userId?: string | null,
  isAnonymous = false
): Promise<SavedSquad[]> {
  if (!userId || isAnonymous) {
    return storage.getLocalSquads(userId);
  }

  const key = cacheKeys.squads(userId);
  const { data, error } = await supabase
    .from('saved_squads')
    .select('id, name, members, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (error) {
    return swrCache.get<SavedSquad[]>(key) || storage.getLocalSquads(userId);
  }

  let squads = ((data || []) as DbSavedSquadRow[]).map(mapRow);

  // Automatic 1-time migration of pre-Stage-7F localStorage squads into Supabase
  const localLegacy = storage.getLocalSquads(userId);
  if (localLegacy.length > 0) {
    const existingNames = new Set(squads.map((s) => s.name.trim().toLowerCase()));
    const toMigrate = localLegacy.filter(
      (s) => s.name.trim() && !existingNames.has(s.name.trim().toLowerCase())
    );
    if (toMigrate.length > 0) {
      const { data: inserted, error: migrateErr } = await supabase
        .from('saved_squads')
        .insert(
          toMigrate.map((s) => ({
            user_id: userId,
            name: s.name.trim().slice(0, 60),
            members: s.members,
          }))
        )
        .select('id, name, members, created_at');

      if (!migrateErr && inserted) {
        squads = [...(inserted as DbSavedSquadRow[]).map(mapRow), ...squads];
        storage.clearLocalSquads(userId);
      }
    } else {
      storage.clearLocalSquads(userId);
    }
  }

  swrCache.set(key, squads);
  return squads;
}

export async function createSavedSquad(params: {
  userId?: string | null;
  isAnonymous?: boolean;
  name: string;
  members: SquadMember[];
}): Promise<SavedSquad> {
  const { userId, isAnonymous = false, name, members } = params;
  const trimmedName = name.trim().slice(0, 60);

  if (!userId || isAnonymous) {
    const localSquad: SavedSquad = {
      id: utils.generateId(),
      name: trimmedName,
      members,
      createdAt: new Date().toISOString(),
    };
    const next = [localSquad, ...storage.getLocalSquads(userId)];
    storage.setLocalSquads(userId, next);
    return localSquad;
  }

  const { data, error } = await supabase
    .from('saved_squads')
    .insert({
      user_id: userId,
      name: trimmedName,
      members,
    })
    .select('id, name, members, created_at')
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Could not save squad.');
  }

  invalidateCache.squads(userId);
  return mapRow(data as DbSavedSquadRow);
}

export async function deleteSavedSquad(params: {
  userId?: string | null;
  isAnonymous?: boolean;
  squadId: string;
}): Promise<void> {
  const { userId, isAnonymous = false, squadId } = params;

  if (!userId || isAnonymous) {
    const next = storage.getLocalSquads(userId).filter((s) => s.id !== squadId);
    storage.setLocalSquads(userId, next);
    return;
  }

  const { error } = await supabase
    .from('saved_squads')
    .delete()
    .eq('id', squadId)
    .eq('user_id', userId);

  if (error) {
    throw new Error(error.message || 'Could not delete squad.');
  }

  invalidateCache.squads(userId);
}
