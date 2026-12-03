import { useMemo, useRef } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { supabase } from '../supabase';
import { showToast, utils } from '../utils';
import { enqueueMutation, enqueueRpc } from './offlineQueue';
import type { BillItem, SessionLedgerRow, TaxPreset, Transaction } from '../types';
import type { DBMember, DBClaim, SessionRules } from '../useSession';

interface MutationDeps {
  sessionId: string | null;
  items: BillItem[];
  members: DBMember[];
  sessionRules: SessionRules;
  taxPresets: TaxPreset[];
  claims: DBClaim[];
  ledger: SessionLedgerRow[];
  setSessionStatus: Dispatch<SetStateAction<'draft' | 'locked' | 'archived'>>;
  setSessionRules: Dispatch<SetStateAction<SessionRules>>;
  setTaxPresets: Dispatch<SetStateAction<TaxPreset[]>>;
  setItems: Dispatch<SetStateAction<BillItem[]>>;
  setMembers: Dispatch<SetStateAction<DBMember[]>>;
  setClaims: Dispatch<SetStateAction<DBClaim[]>>;
  setLedger: Dispatch<SetStateAction<SessionLedgerRow[]>>;
}

export function useSessionMutations(deps: MutationDeps) {
  const {
    sessionId,
    setSessionStatus,
    setSessionRules,
    setTaxPresets,
    setItems,
    setMembers,
    setClaims,
    setLedger,
  } = deps;

  const latestRef = useRef({
    items: deps.items,
    members: deps.members,
    sessionRules: deps.sessionRules,
    taxPresets: deps.taxPresets,
    claims: deps.claims,
    ledger: deps.ledger,
  });
  latestRef.current = {
    items: deps.items,
    members: deps.members,
    sessionRules: deps.sessionRules,
    taxPresets: deps.taxPresets,
    claims: deps.claims,
    ledger: deps.ledger,
  };

  return useMemo(() => {
    const updateSessionRulesInDB = async (updates: Partial<SessionRules>) => {
      if (!sessionId) return;
      const prevRules = latestRef.current.sessionRules;
      setSessionRules((prev) => ({ ...prev, ...updates }));
      const payload: Record<string, unknown> = {
        venue_name: updates.venueName,
        is_sc_applicable: updates.isScApplicable,
        service_charge_rate: updates.serviceChargeRate,
        sc_tax_preset_id: updates.scTaxPresetId,
        discount_type: updates.discountType,
        discount_value:
          updates.discountValue !== undefined
            ? updates.discountValue
              ? parseFloat(updates.discountValue)
              : null
            : undefined,
        discount_mode: updates.discountMode,
        post_tax_discount_type: updates.postTaxDiscountType,
        post_tax_discount_value:
          updates.postTaxDiscountValue !== undefined
            ? updates.postTaxDiscountValue
              ? parseFloat(updates.postTaxDiscountValue)
              : 0
            : undefined,
        round_off_override:
          updates.roundOffOverride !== undefined
            ? updates.roundOffOverride === null
              ? null
              : Number(updates.roundOffOverride)
            : undefined,
      };
      Object.keys(payload).forEach((key) => payload[key] === undefined && delete payload[key]);
      if (!navigator.onLine) {
        enqueueMutation('sessions', 'UPDATE', payload, { id: sessionId });
        return;
      }
      const { error } = await supabase.from('sessions').update(payload).eq('id', sessionId);
      if (error) {
        setSessionRules(prevRules);
        showToast(error.message || 'Could not update bill rules.', 'error');
      }
    };

    const addTaxPresetToDB = async (preset: TaxPreset) => {
      if (!sessionId) return;
      setTaxPresets((prev) => [...prev, preset]);
      const payload = {
        id: preset.id,
        session_id: sessionId,
        name: preset.name,
        rate: preset.rate,
        split: preset.split,
      };
      if (!navigator.onLine) {
        enqueueMutation('tax_presets', 'UPSERT', payload);
        return;
      }
      const { error } = await supabase.from('tax_presets').insert(payload);
      if (error) {
        setTaxPresets((prev) => prev.filter((t) => t.id !== preset.id));
        showToast(error.message || 'Could not add tax bracket.', 'error');
      }
    };

    const addTaxPresetsBatchToDB = async (presets: TaxPreset[]) => {
      if (!sessionId || presets.length === 0) return;
      setTaxPresets((prev) => {
        const existingIds = new Set(prev.map((t) => t.id));
        const uniqueNew = presets.filter((p) => !existingIds.has(p.id));
        return [...prev, ...uniqueNew];
      });
      const payloads = presets.map((p) => ({
        id: p.id,
        session_id: sessionId,
        name: p.name,
        rate: p.rate,
        split: p.split,
      }));
      if (!navigator.onLine) {
        enqueueMutation('tax_presets', 'UPSERT', payloads);
        return;
      }
      const { error } = await supabase.from('tax_presets').insert(payloads);
      if (error) {
        const addedIds = new Set(presets.map((p) => p.id));
        setTaxPresets((prev) => prev.filter((t) => !addedIds.has(t.id)));
        showToast('Network error: Failed to save detected tax brackets.', 'error');
      }
    };

    const removeTaxPresetFromDB = async (id: string) => {
      if (!sessionId) return;
      const prevPresets = latestRef.current.taxPresets;
      setTaxPresets((prev) => prev.filter((t) => t.id !== id));
      if (!navigator.onLine) {
        enqueueMutation('tax_presets', 'DELETE', null, { id });
        return;
      }
      const { error } = await supabase.from('tax_presets').delete().eq('id', id);
      if (error) {
        setTaxPresets(prevPresets);
        showToast(error.message || 'Could not remove tax bracket.', 'error');
      }
    };

    const createSessionInDB = async (id: string, pin: string, name?: string | null) => {
      const { error } = await supabase.rpc('create_session_room', {
        p_id: id,
        p_pin: pin,
        p_name: name || null,
      });
      if (error) {
        console.error('create_session_room failed:', error);
        showToast('Could not initialize session room.', 'error');
      }
    };

    const addMemberToDB = async (name: string, overrideUserId?: string) => {
      if (!sessionId) return null;
      const trimmed = name.trim();
      const currentMembers = latestRef.current.members;
      if (currentMembers.some((m) => m.name.toLowerCase() === trimmed.toLowerCase())) {
        return showToast('Name must be unique.', 'error');
      }
      const newMember: DBMember = {
        id: utils.generateId(),
        session_id: sessionId,
        name: trimmed,
        user_id: overrideUserId || null,
        paid_amount: 0,
      };
      setMembers((prev) => [...prev, newMember]);
      if (!navigator.onLine) {
        enqueueMutation('members', 'UPSERT', newMember);
        return newMember;
      }
      const { error } = await supabase.from('members').insert(newMember);
      if (error) {
        setMembers((prev) => prev.filter((m) => m.id !== newMember.id));
        showToast('Network error: Failed to add member.', 'error');
      }
      return newMember;
    };

    const addMembersBatchToDB = async (
      people: { name: string; user_id?: string | null }[]
    ): Promise<number> => {
      if (!sessionId || people.length === 0) return 0;
      const currentMembers = latestRef.current.members;
      const existingNames = new Set(currentMembers.map((m) => m.name.toLowerCase()));
      const existingUserIds = new Set(
        currentMembers.map((m) => m.user_id).filter((id): id is string => Boolean(id))
      );
      const toInsert: DBMember[] = [];
      for (const person of people) {
        const trimmed = person.name.trim();
        if (!trimmed) continue;
        if (person.user_id && existingUserIds.has(person.user_id)) continue;
        if (existingNames.has(trimmed.toLowerCase())) continue;
        existingNames.add(trimmed.toLowerCase());
        if (person.user_id) existingUserIds.add(person.user_id);
        toInsert.push({
          id: utils.generateId(),
          session_id: sessionId,
          name: trimmed,
          user_id: person.user_id || null,
          paid_amount: 0,
        });
      }
      if (toInsert.length === 0) return 0;
      setMembers((prev) => [...prev, ...toInsert]);
      if (!navigator.onLine) {
        enqueueMutation('members', 'UPSERT', toInsert);
        return toInsert.length;
      }
      const { error } = await supabase.from('members').insert(toInsert);
      if (error) {
        const addedIds = new Set(toInsert.map((m) => m.id));
        setMembers((prev) => prev.filter((m) => !addedIds.has(m.id)));
        showToast('Network error: Failed to add squad members.', 'error');
        return 0;
      }
      return toInsert.length;
    };

    const removeMemberFromDB = async (memberId: string) => {
      if (!sessionId) return;
      const memberBackup = latestRef.current.members.find((m) => m.id === memberId);
      setMembers((prev) => prev.filter((m) => m.id !== memberId));
      setClaims((prev) => prev.filter((c) => c.member_id !== memberId));
      if (!navigator.onLine) {
        enqueueMutation('members', 'DELETE', null, { id: memberId });
        return;
      }
      const { error } = await supabase.from('members').delete().eq('id', memberId);
      if (error && memberBackup) {
        setMembers((prev) => [...prev, memberBackup]);
        showToast('Network error: Failed to remove member.', 'error');
      }
    };

    const claimMemberIdentity = async (memberId: string) => {
      if (!sessionId) return;
      const {
        data: { session: authSession },
      } = await supabase.auth.getSession();
      const user = authSession?.user;
      if (!user) return showToast('Sign in to claim a profile.', 'error');
      if (latestRef.current.members.some((m) => m.user_id === user.id)) {
        return showToast('You are already at this table.', 'error');
      }
      const prevMembers = latestRef.current.members;
      setMembers((prev) => prev.map((m) => (m.id === memberId ? { ...m, user_id: user.id } : m)));
      if (!navigator.onLine) {
        enqueueMutation('members', 'UPDATE', { user_id: user.id }, { id: memberId });
        showToast('Profile linked (pending sync).', 'success');
        return;
      }
      const { error } = await supabase
        .from('members')
        .update({ user_id: user.id })
        .eq('id', memberId);
      if (error) {
        setMembers(prevMembers);
        showToast(error.message || 'Could not claim member slot.', 'error');
      } else {
        showToast('Profile linked successfully!', 'success');
      }
    };

    const updateMemberPaymentInDB = async (memberId: string, amount: number) => {
      if (!sessionId) return;
      const prevMembers = latestRef.current.members;
      setMembers((prev) =>
        prev.map((m) => (m.id === memberId ? { ...m, paid_amount: amount } : m))
      );
      if (!navigator.onLine) {
        enqueueMutation('members', 'UPDATE', { paid_amount: amount }, { id: memberId });
        return;
      }
      const { error } = await supabase
        .from('members')
        .update({ paid_amount: amount })
        .eq('id', memberId);
      if (error) {
        setMembers(prevMembers);
        showToast(error.message || 'Could not save payment amount.', 'error');
      }
    };

    const batchUpdateMemberPaymentsInDB = async (
      updates: { memberId: string; amount: number }[]
    ) => {
      if (!sessionId || updates.length === 0) return;
      const prevMembers = latestRef.current.members;
      const amountMap = new Map(updates.map((u) => [u.memberId, u.amount]));
      setMembers((prev) =>
        prev.map((m) => (amountMap.has(m.id) ? { ...m, paid_amount: amountMap.get(m.id)! } : m))
      );
      const payloads = prevMembers
        .filter((m) => amountMap.has(m.id))
        .map((m) => ({
          id: m.id,
          session_id: sessionId,
          name: m.name,
          user_id: m.user_id || null,
          paid_amount: amountMap.get(m.id)!,
        }));
      if (!navigator.onLine) {
        enqueueMutation('members', 'UPSERT', payloads);
        return;
      }
      const { error } = await supabase.from('members').upsert(payloads);
      if (error) {
        setMembers(prevMembers);
        showToast('Could not save cashier payment split.', 'error');
      }
    };

    const updateClaimInDB = async (memberId: string, itemId: string, value: string) => {
      if (!sessionId) return;
      const prevClaims = latestRef.current.claims;
      const newClaim: DBClaim = {
        session_id: sessionId,
        member_id: memberId,
        item_id: itemId,
        value,
      };
      const isEmpty = !value || value.trim() === '' || value === '0';
      setClaims((prev) => {
        if (isEmpty) return prev.filter((c) => !(c.member_id === memberId && c.item_id === itemId));
        const exists = prev.some((c) => c.member_id === memberId && c.item_id === itemId);
        return exists
          ? prev.map((c) => (c.member_id === memberId && c.item_id === itemId ? newClaim : c))
          : [...prev, newClaim];
      });
      if (!navigator.onLine) {
        if (isEmpty) {
          enqueueMutation('claims', 'DELETE', null, { member_id: memberId, item_id: itemId });
        } else {
          enqueueMutation('claims', 'UPSERT', newClaim, 'item_id,member_id');
        }
        return;
      }
      if (isEmpty) {
        const { error } = await supabase
          .from('claims')
          .delete()
          .match({ member_id: memberId, item_id: itemId });
        if (error) {
          setClaims(prevClaims);
          showToast(error.message || 'Could not clear claim.', 'error');
        }
      } else {
        const { error } = await supabase
          .from('claims')
          .upsert(newClaim, { onConflict: 'item_id,member_id' });
        if (error) {
          setClaims(prevClaims);
          showToast(error.message || 'Could not save claim.', 'error');
        }
      }
    };

    /**
     * Atomic multiplayer dish-claim toggle (AUD-37).
     * Optimistically updates local UI at 120Hz, then calls row-locked Postgres `toggle_item_claim`
     * so concurrent taps from multiple phones never overwrite each other.
     * Pass memberId = null to atomically toggle "All".
     */
    const toggleItemClaimInDB = async (itemId: string, memberId: string | null) => {
      if (!sessionId) return;
      const currentMembers = latestRef.current.members;
      const targetItem = latestRef.current.items.find((i) => i.id === itemId);
      if (!targetItem || currentMembers.length === 0) return;

      const prevClaims = latestRef.current.claims;
      const currentlyClaimedIds = currentMembers
        .filter((m) => {
          const row = prevClaims.find((c) => c.item_id === itemId && c.member_id === m.id);
          return utils.parseQty(row?.value) > 0;
        })
        .map((m) => m.id);

      let nextClaimedIds: string[];
      if (memberId === null) {
        const allClaimed = currentlyClaimedIds.length === currentMembers.length;
        nextClaimedIds = allClaimed ? [] : currentMembers.map((m) => m.id);
      } else {
        nextClaimedIds = currentlyClaimedIds.includes(memberId)
          ? currentlyClaimedIds.filter((id) => id !== memberId)
          : [...currentlyClaimedIds, memberId];
      }

      const nextFrac =
        nextClaimedIds.length > 0
          ? utils.getFractionString(targetItem.qty, nextClaimedIds.length)
          : '';

      // Optimistic local state update
      setClaims((prev) => {
        const withoutItem = prev.filter((c) => c.item_id !== itemId);
        if (!nextFrac) return withoutItem;
        const nextRows: DBClaim[] = nextClaimedIds.map((mid) => ({
          session_id: sessionId,
          item_id: itemId,
          member_id: mid,
          value: nextFrac,
        }));
        return [...withoutItem, ...nextRows];
      });

      if (!navigator.onLine) {
        enqueueRpc('toggle_item_claim', {
          p_session_id: sessionId,
          p_item_id: itemId,
          p_member_id: memberId,
        });
        return;
      }

      const { data, error } = await supabase.rpc('toggle_item_claim', {
        p_session_id: sessionId,
        p_item_id: itemId,
        p_member_id: memberId,
      });

      if (error) {
        setClaims(prevClaims);
        showToast(error.message || 'Could not update item split.', 'error');
        return;
      }

      // Reconcile this item's claims with the authoritative row-locked Postgres result
      const authoritativeRows = Array.isArray(data) ? (data as DBClaim[]) : [];
      setClaims((prev) => [...prev.filter((c) => c.item_id !== itemId), ...authoritativeRows]);
    };

    const batchUpdateClaimsInDB = async (
      claimUpdates: { memberId: string; itemId: string; value: string }[]
    ) => {
      if (!sessionId || claimUpdates.length === 0) return;
      const prevClaims = latestRef.current.claims;
      const newClaims: DBClaim[] = [];
      const toDelete: { member_id: string; item_id: string }[] = [];
      claimUpdates.forEach(({ memberId, itemId, value }) => {
        const isEmpty = !value || value.trim() === '' || value === '0';
        if (isEmpty) toDelete.push({ member_id: memberId, item_id: itemId });
        else newClaims.push({ session_id: sessionId, member_id: memberId, item_id: itemId, value });
      });
      setClaims((prev) => {
        let updated = [...prev];
        toDelete.forEach((del) => {
          updated = updated.filter(
            (c) => !(c.member_id === del.member_id && c.item_id === del.item_id)
          );
        });
        newClaims.forEach((nc) => {
          const exists = updated.some(
            (c) => c.item_id === nc.item_id && c.member_id === nc.member_id
          );
          if (exists) {
            updated = updated.map((c) =>
              c.item_id === nc.item_id && c.member_id === nc.member_id ? nc : c
            );
          } else {
            updated.push(nc);
          }
        });
        return updated;
      });
      if (!navigator.onLine) {
        if (newClaims.length > 0)
          enqueueMutation('claims', 'UPSERT', newClaims, 'item_id,member_id');
        for (const del of toDelete) enqueueMutation('claims', 'DELETE', null, del);
        return;
      }
      const dbTasks: PromiseLike<{ error: { message?: string } | null }>[] = [];
      if (newClaims.length > 0) {
        dbTasks.push(
          supabase.from('claims').upsert(newClaims, { onConflict: 'item_id,member_id' })
        );
      }
      if (toDelete.length > 0) {
        const byItem = new Map<string, string[]>();
        for (const del of toDelete) {
          const list = byItem.get(del.item_id) || [];
          list.push(del.member_id);
          byItem.set(del.item_id, list);
        }
        for (const [itemId, memberIds] of byItem.entries()) {
          dbTasks.push(
            supabase
              .from('claims')
              .delete()
              .eq('session_id', sessionId)
              .eq('item_id', itemId)
              .in('member_id', memberIds)
          );
        }
      }
      const results = await Promise.all(dbTasks);
      const failed = results.find((r) => r?.error);
      if (failed?.error) {
        setClaims(prevClaims);
        showToast(failed.error.message || 'Could not update item split.', 'error');
      }
    };

    const addItemToDB = async (item: BillItem) => {
      if (!sessionId) return;
      setItems((prev) => [...prev, item]);
      const payload = {
        id: item.id,
        session_id: sessionId,
        name: item.name,
        qty: item.qty,
        price: item.unitPrice,
        apply_sc: item.applySC,
        apply_discount: item.applyDiscount !== false,
        discount_type: item.discountType || 'none',
        discount_value: item.discountValue || 0,
        tax_preset_id: item.taxPresetId || null,
      };
      if (!navigator.onLine) {
        enqueueMutation('items', 'UPSERT', payload);
        return;
      }
      const { error } = await supabase.from('items').insert(payload);
      if (error) {
        setItems((prev) => prev.filter((i) => i.id !== item.id));
        showToast('Network error: Failed to add item.', 'error');
      }
    };

    const addItemsBatchToDB = async (newItems: BillItem[]) => {
      if (!sessionId || newItems.length === 0) return;
      setItems((prev) => [...prev, ...newItems]);
      const payloads = newItems.map((item) => ({
        id: item.id,
        session_id: sessionId,
        name: item.name,
        qty: item.qty,
        price: item.unitPrice,
        apply_sc: item.applySC,
        apply_discount: item.applyDiscount !== false,
        discount_type: item.discountType || 'none',
        discount_value: item.discountValue || 0,
        tax_preset_id: item.taxPresetId || null,
      }));
      if (!navigator.onLine) {
        enqueueMutation('items', 'UPSERT', payloads);
        return;
      }
      const { error } = await supabase.from('items').insert(payloads);
      if (error) {
        const addedIds = new Set(newItems.map((i) => i.id));
        setItems((prev) => prev.filter((i) => !addedIds.has(i.id)));
        showToast('Network error: Failed to save scanned items.', 'error');
      }
    };

    const replaceTaxPresetsInDB = async (newPresets: TaxPreset[]) => {
      if (!sessionId) return;
      const prevPresets = latestRef.current.taxPresets;
      setTaxPresets(newPresets);
      if (!navigator.onLine) {
        enqueueMutation('tax_presets', 'DELETE', null, { session_id: sessionId });
        if (newPresets.length > 0) {
          enqueueMutation(
            'tax_presets',
            'UPSERT',
            newPresets.map((p) => ({
              id: p.id,
              session_id: sessionId,
              name: p.name,
              rate: p.rate,
              split: p.split,
            }))
          );
        }
        return;
      }
      const { error } = await supabase.rpc('replace_session_tax_presets', {
        p_session_id: sessionId,
        p_presets: newPresets,
      });
      if (error) {
        setTaxPresets(prevPresets);
        showToast(error.message || 'Could not update tax brackets.', 'error');
      }
    };

    const updateItemInDB = async (item: BillItem) => {
      if (!sessionId) return;
      const prevItems = latestRef.current.items;
      setItems((prev) => prev.map((i) => (i.id === item.id ? item : i)));
      const payload = {
        name: item.name,
        qty: item.qty,
        price: item.unitPrice,
        apply_sc: item.applySC,
        apply_discount: item.applyDiscount !== false,
        discount_type: item.discountType || 'none',
        discount_value: item.discountValue || 0,
        tax_preset_id: item.taxPresetId || null,
      };
      if (!navigator.onLine) {
        enqueueMutation('items', 'UPDATE', payload, { id: item.id });
        return;
      }
      const { error } = await supabase.from('items').update(payload).eq('id', item.id);
      if (error) {
        setItems(prevItems);
        showToast(error.message || 'Could not update item.', 'error');
      }
    };

    const batchUpdateItemsInDB = async (updatedItems: BillItem[]) => {
      if (!sessionId || updatedItems.length === 0) return;
      const prevItems = latestRef.current.items;
      const updateMap = new Map(updatedItems.map((i) => [i.id, i]));
      setItems((prev) => prev.map((i) => updateMap.get(i.id) || i));
      const payloads = updatedItems.map((item) => ({
        id: item.id,
        session_id: sessionId,
        name: item.name,
        qty: item.qty,
        price: item.unitPrice,
        apply_sc: item.applySC,
        apply_discount: item.applyDiscount !== false,
        discount_type: item.discountType || 'none',
        discount_value: item.discountValue || 0,
        tax_preset_id: item.taxPresetId || null,
      }));
      if (!navigator.onLine) {
        enqueueMutation('items', 'UPSERT', payloads);
        return;
      }
      const { error } = await supabase.from('items').upsert(payloads);
      if (error) {
        setItems(prevItems);
        showToast(error.message || 'Could not update items.', 'error');
      }
    };

    const removeItemFromDB = async (itemId: string) => {
      if (!sessionId) return;
      const itemBackup = latestRef.current.items.find((i) => i.id === itemId);
      setItems((prev) => prev.filter((i) => i.id !== itemId));
      setClaims((prev) => prev.filter((c) => c.item_id !== itemId));
      if (!navigator.onLine) {
        enqueueMutation('items', 'DELETE', null, { id: itemId });
        return;
      }
      const { error } = await supabase.from('items').delete().eq('id', itemId);
      if (error && itemBackup) {
        setItems((prev) => [...prev, itemBackup]);
        showToast('Network error: Failed to remove item.', 'error');
      }
    };

    const saveLedgerToDB = async (transactions: Transaction[]) => {
      if (!sessionId) return;
      const entries = transactions.map((t) => ({
        creditor_id: t.creditor_id || null,
        creditor_fallback_name: t.creditor_name,
        debtor_id: t.debtor_id || null,
        debtor_fallback_name: t.debtor_name,
        amount: t.amount,
      }));
      const { data, error } = await supabase.rpc('replace_session_ledger', {
        p_session_id: sessionId,
        p_entries: entries,
      });
      if (error) {
        console.error('Ledger save error:', error);
        showToast('Failed to save settlement ledger.', 'error');
        return;
      }
      const rows = Array.isArray(data) ? data : [];
      setLedger(
        rows.map((l: Record<string, unknown>) => {
          const creditorName = String(l.creditor_fallback_name || 'Host');
          const debtorName = String(l.debtor_fallback_name || 'Guest');
          return {
            id: String(l.id || ''),
            session_id: typeof l.session_id === 'string' ? l.session_id : sessionId,
            creditor_id: (l.creditor_id as string | null) ?? null,
            creditor_fallback_name: creditorName,
            creditor_name: creditorName,
            debtor_id: (l.debtor_id as string | null) ?? null,
            debtor_fallback_name: debtorName,
            debtor_name: debtorName,
            amount: Number(l.amount || 0),
            settled: Boolean(l.settled),
          };
        })
      );
    };

    const lockSessionInDB = async () => {
      if (!sessionId) return;
      setSessionStatus('locked');
      const { error } = await supabase
        .from('sessions')
        .update({ status: 'locked' })
        .eq('id', sessionId);
      if (error) {
        setSessionStatus('draft');
        showToast(error.message || 'Could not lock session.', 'error');
      }
    };

    const unlockSessionInDB = async () => {
      if (!sessionId) return;
      setSessionStatus('draft');
      const { error } = await supabase.rpc('unlock_session_room', { p_session_id: sessionId });
      if (error) {
        setSessionStatus('locked');
        showToast('Failed to unlock room.', 'error');
        return;
      }
      setLedger([]);
    };

    const deleteActiveSessionInDB = async () => {
      if (!sessionId) return;
      await supabase.from('sessions').delete().eq('id', sessionId);
    };

    const toggleLedgerSettledInDB = async (ledgerId: string, currentStatus: boolean) => {
      const prevLedger = latestRef.current.ledger;
      setLedger((prev) =>
        prev.map((l) => (l.id === ledgerId ? { ...l, settled: !currentStatus } : l))
      );
      if (!navigator.onLine) {
        enqueueMutation('ledger', 'UPDATE', { settled: !currentStatus }, { id: ledgerId });
        return;
      }
      const { error } = await supabase
        .from('ledger')
        .update({ settled: !currentStatus })
        .eq('id', ledgerId);
      if (error) {
        setLedger(prevLedger);
        showToast(error.message || 'Could not update payment status.', 'error');
      }
    };

    return {
      createSessionInDB,
      updateSessionRulesInDB,
      addTaxPresetToDB,
      addTaxPresetsBatchToDB,
      removeTaxPresetFromDB,
      addItemToDB,
      addItemsBatchToDB,
      replaceTaxPresetsInDB,
      updateItemInDB,
      batchUpdateItemsInDB,
      removeItemFromDB,
      addMemberToDB,
      addMembersBatchToDB,
      removeMemberFromDB,
      claimMemberIdentity,
      updateClaimInDB,
      toggleItemClaimInDB,
      batchUpdateClaimsInDB,
      updateMemberPaymentInDB,
      batchUpdateMemberPaymentsInDB,
      saveLedgerToDB,
      lockSessionInDB,
      unlockSessionInDB,
      deleteActiveSessionInDB,
      toggleLedgerSettledInDB,
    };
  }, [
    sessionId,
    setSessionStatus,
    setSessionRules,
    setTaxPresets,
    setItems,
    setMembers,
    setClaims,
    setLedger,
  ]);
}
