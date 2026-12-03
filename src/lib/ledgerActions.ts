import { supabase } from './supabase';
import { escapeIlikePattern } from './validators';
import { invalidateCache } from './cacheKeys';

export async function settleBilateralLedger(params: {
  currentUserId: string;
  counterpartyId: string | null;
  counterpartyName: string;
}): Promise<void> {
  const { currentUserId, counterpartyId, counterpartyName } = params;
  const safeGuestName = escapeIlikePattern(counterpartyName.trim());

  let qCreditor = supabase
    .from('ledger')
    .update({ settled: true })
    .eq('settled', false)
    .eq('creditor_id', currentUserId);

  if (counterpartyId) {
    qCreditor = qCreditor.eq('debtor_id', counterpartyId);
  } else {
    qCreditor = qCreditor.is('debtor_id', null).ilike('debtor_fallback_name', safeGuestName);
  }

  let qDebtor = supabase
    .from('ledger')
    .update({ settled: true })
    .eq('settled', false)
    .eq('debtor_id', currentUserId);

  if (counterpartyId) {
    qDebtor = qDebtor.eq('creditor_id', counterpartyId);
  } else {
    qDebtor = qDebtor.is('creditor_id', null).ilike('creditor_fallback_name', safeGuestName);
  }

  const [resA, resB] = await Promise.all([qCreditor, qDebtor]);
  if (resA.error) throw resA.error;
  if (resB.error) throw resB.error;

  invalidateCache.afterFinancialChange();
}
