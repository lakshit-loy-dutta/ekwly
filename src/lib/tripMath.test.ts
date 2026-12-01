import { describe, it, expect } from 'vitest';
import { computeTripAnalytics, splitAmountEqually } from './tripMath';
import type { DatabaseSession, TripMember } from './types';

describe('Trip & Outing Aggregation Engine', () => {
  const crew: TripMember[] = [
    { id: 'tm1', trip_id: 't1', name: 'Lakshit', user_id: 'u1' },
    { id: 'tm2', trip_id: 't1', name: 'Rahul', user_id: 'u2' },
    { id: 'tm3', trip_id: 't1', name: 'Priya', user_id: null },
  ];

  const sessions: DatabaseSession[] = [
    {
      id: 's1',
      name: 'Toit Brewpub',
      venue_name: 'Toit Brewpub',
      host_id: 'u1',
      pin: null,
      status: 'locked',
      created_at: '2026-11-28T17:30:00Z',
      expense_at: '2026-11-28T17:30:00Z',
      trip_id: 't1',
      session_kind: 'bill',
      expense_category: 'drinks',
    },
    {
      id: 's2',
      name: 'Uber Home',
      venue_name: 'Uber Home',
      host_id: 'u2',
      pin: null,
      status: 'locked',
      created_at: '2026-11-29T02:15:00Z',
      expense_at: '2026-11-29T02:15:00Z',
      trip_id: 't1',
      session_kind: 'quick',
      expense_category: 'cab',
    },
  ];

  const childMembers = [
    // Stop 1: Lakshit paid 3000 (1000 each)
    { id: 'm1', session_id: 's1', name: 'Lakshit', user_id: 'u1', paid_amount: 3000 },
    { id: 'm2', session_id: 's1', name: 'Rahul', user_id: 'u2', paid_amount: 0 },
    { id: 'm3', session_id: 's1', name: 'Priya', user_id: null, paid_amount: 0 },
    // Stop 2 (2:15 AM): Rahul paid 600 (200 each)
    { id: 'm4', session_id: 's2', name: 'Lakshit', user_id: 'u1', paid_amount: 0 },
    { id: 'm5', session_id: 's2', name: 'Rahul', user_id: 'u2', paid_amount: 600 },
    { id: 'm6', session_id: 's2', name: 'Priya', user_id: null, paid_amount: 0 },
  ];

  const childLedger = [
    // Stop 1 ledger: Rahul owes Lakshit 1000, Priya owes Lakshit 1000
    {
      id: 'l1',
      session_id: 's1',
      creditor_id: 'u1',
      creditor_fallback_name: 'Lakshit',
      debtor_id: 'u2',
      debtor_fallback_name: 'Rahul',
      amount: 1000,
      settled: false,
    },
    {
      id: 'l2',
      session_id: 's1',
      creditor_id: 'u1',
      creditor_fallback_name: 'Lakshit',
      debtor_id: null,
      debtor_fallback_name: 'Priya',
      amount: 1000,
      settled: false,
    },
    // Stop 2 ledger: Lakshit owes Rahul 200, Priya owes Rahul 200
    {
      id: 'l3',
      session_id: 's2',
      creditor_id: 'u2',
      creditor_fallback_name: 'Rahul',
      debtor_id: 'u1',
      debtor_fallback_name: 'Lakshit',
      amount: 200,
      settled: false,
    },
    {
      id: 'l4',
      session_id: 's2',
      creditor_id: 'u2',
      creditor_fallback_name: 'Rahul',
      debtor_id: null,
      debtor_fallback_name: 'Priya',
      amount: 200,
      settled: false,
    },
  ];

  it('consolidates multi-stop balances across users and guests into minimal transfers', () => {
    const res = computeTripAnalytics({
      groupingMode: 'continuous',
      tripMembers: crew,
      sessions,
      childMembers,
      childLedger,
    });

    expect(res.totalSpend).toBe(3600);
    expect(res.averagePerPerson).toBe(1200);
    // Continuous outing mode keeps 11 PM + 2:15 AM stops together without midnight split
    expect(res.timelineGroups).toHaveLength(1);
    expect(res.timelineGroups[0].stops).toHaveLength(2);

    // Fair shares: everyone's share is 1200; Lakshit paid 3000 (+1800), Rahul paid 600 (-600), Priya paid 0 (-1200)
    const lakshit = res.memberSummaries.find((m) => m.name === 'Lakshit')!;
    const rahul = res.memberSummaries.find((m) => m.name === 'Rahul')!;
    const priya = res.memberSummaries.find((m) => m.name === 'Priya')!;
    expect(lakshit.fairShare).toBe(1200);
    expect(rahul.fairShare).toBe(1200);
    expect(priya.fairShare).toBe(1200);

    // Consolidated transfers: Priya pays Lakshit 1200, Rahul pays Lakshit 600 (2 transfers instead of 4!)
    expect(res.consolidatedTransfers).toEqual([
      {
        id: 'name:priya__id:u1',
        fromKey: 'name:priya',
        fromName: 'Priya',
        fromUserId: null,
        toKey: 'id:u1',
        toName: 'Lakshit',
        toUserId: 'u1',
        amount: 1200,
      },
      {
        id: 'id:u2__id:u1',
        fromKey: 'id:u2',
        fromName: 'Rahul',
        fromUserId: 'u2',
        toKey: 'id:u1',
        toName: 'Lakshit',
        toUserId: 'u1',
        amount: 600,
      },
    ]);
  });

  it('groups Multi-Day Trips by calendar day when groupingMode is by_day', () => {
    const res = computeTripAnalytics({
      groupingMode: 'by_day',
      tripMembers: crew,
      sessions,
      childMembers,
      childLedger,
    });
    expect(res.timelineGroups).toHaveLength(2);
    expect(res.timelineGroups[0].label).toContain('Day 1');
    expect(res.timelineGroups[1].label).toContain('Day 2');
  });

  it('conserves exact paisa when splitting amounts equally across 3 people', () => {
    const shares = splitAmountEqually(100, 3);
    expect(shares).toEqual([33.33, 33.33, 33.34]);
    expect(shares.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 2);
  });
});
