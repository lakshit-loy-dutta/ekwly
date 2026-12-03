import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const rpcMock = vi.fn();
const upsertMock = vi.fn();
const updateMatchMock = vi.fn();
const deleteMatchMock = vi.fn();

vi.mock('../supabase', () => ({
  supabase: {
    rpc: (...args: unknown[]) => rpcMock(...args),
    from: () => ({
      upsert: (...args: unknown[]) => upsertMock(...args),
      update: () => ({ match: (...args: unknown[]) => updateMatchMock(...args) }),
      delete: () => ({ match: (...args: unknown[]) => deleteMatchMock(...args) }),
    }),
  },
}));

vi.mock('../utils', () => {
  let seq = 0;
  return {
    showToast: vi.fn(),
    utils: {
      generateId: () => `test-id-${++seq}`,
    },
  };
});

import { enqueueMutation, enqueueRpc, processOfflineQueue } from './offlineQueue';

describe('offlineQueue', () => {
  const store = new Map<string, string>();
  const mockLocalStorage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => store.clear(),
  };

  beforeEach(() => {
    store.clear();
    rpcMock.mockReset();
    upsertMock.mockReset();
    updateMatchMock.mockReset();
    deleteMatchMock.mockReset();
    vi.stubGlobal('window', {});
    vi.stubGlobal('navigator', { onLine: true });
    vi.stubGlobal('localStorage', mockLocalStorage);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('flushes RPC room creation strictly before queued item inserts', async () => {
    const order: string[] = [];
    rpcMock.mockImplementation(async (fn: string) => {
      order.push(`rpc:${fn}`);
      return { error: null };
    });
    upsertMock.mockImplementation(async () => {
      order.push('upsert:items');
      return { error: null };
    });

    enqueueRpc('create_session_room', { p_id: 'room1', p_pin: '1234' });
    enqueueMutation('items', 'UPSERT', { id: 'i1', session_id: 'room1', name: 'Pizza' });

    await processOfflineQueue();

    expect(order).toEqual(['rpc:create_session_room', 'upsert:items']);
    expect(mockLocalStorage.getItem('ekwly_mutation_queue')).toBeNull();
  });

  it('drops permanent Postgres errors (e.g. FK 23503) immediately without infinite retries', async () => {
    upsertMock.mockResolvedValue({ error: { code: '23503', message: 'FK violation' } });

    enqueueMutation('items', 'UPSERT', { id: 'bad', session_id: 'missing' });
    await processOfflineQueue();

    expect(upsertMock).toHaveBeenCalledTimes(1);
    expect(mockLocalStorage.getItem('ekwly_mutation_queue')).toBeNull();
  });

  it('retries transient errors up to 3 attempts and preserves mid-flush additions', async () => {
    upsertMock.mockImplementationOnce(async () => {
      // Simulate a new edit queued while flush is in flight
      enqueueMutation('items', 'UPSERT', { id: 'mid-flush' });
      return { error: { code: '503', message: 'Transient outage' } };
    });

    enqueueMutation('items', 'UPSERT', { id: 'retry-me' });
    await processOfflineQueue();

    const remaining = JSON.parse(mockLocalStorage.getItem('ekwly_mutation_queue') || '[]');
    expect(remaining).toHaveLength(2);
    expect(remaining[0].payload.id).toBe('retry-me');
    expect(remaining[0].retries).toBe(1);
    expect(remaining[1].payload.id).toBe('mid-flush');
    expect(remaining[1].retries).toBe(0);
  });
});
