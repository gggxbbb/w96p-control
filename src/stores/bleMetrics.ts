import { create } from 'zustand';
import type { OpRecord, SchedulerSnapshot } from '@gggxbbb/w96p-ble-sdk';

interface BleMetricsState {
  ops: OpRecord[];
  latest?: SchedulerSnapshot;
  /** 累计统计 */
  total: { writes: number; reads: number; polls: number; errors: number };
  /** 各个耗时区间的操作次数 */
  latencyBuckets: number[];
  /** 调度器当前状态 */
  schedulerState: 'idle' | 'write' | 'read' | 'poll';

  recordOp: (op: OpRecord) => void;
  setSchedulerState: (s: 'idle' | 'write' | 'read' | 'poll') => void;
  recordSnapshot: (s: SchedulerSnapshot) => void;
  endSession: () => void;
  reset: () => void;
}

const MAX_OPS = 200;
/** 各个区间的上界，单位为毫秒。 */
export const BUCKETS = [10, 20, 50, 100, 200, 500, 1000, Infinity];

export const useBleMetrics = create<BleMetricsState>((set) => ({
  ops: [],
  total: { writes: 0, reads: 0, polls: 0, errors: 0 },
  latencyBuckets: new Array(BUCKETS.length).fill(0),
  schedulerState: 'idle' as const,

  recordOp: (op) => set((s) => {
    const ops = [...s.ops, op].slice(-MAX_OPS);
    const total = { ...s.total };
    total[op.type === 'write' ? 'writes' : op.type === 'read' ? 'reads' : 'polls']++;
    if (op.error) total.errors++;

    const buckets = [...s.latencyBuckets];
    for (let i = 0; i < BUCKETS.length; i++) {
      if (op.duration < BUCKETS[i]!) { buckets[i]++; break; }
    }

    return { ops, total, latencyBuckets: buckets };
  }),

  recordSnapshot: (latest) => set({ latest }),
  setSchedulerState: (state) => set({ schedulerState: state }),
  endSession: () => set({ latest: undefined, schedulerState: 'idle' }),

  /** 重置所有指标 */
  reset: () => set({
    ops: [],
    total: { writes: 0, reads: 0, polls: 0, errors: 0 },
    latencyBuckets: new Array(BUCKETS.length).fill(0),
  }),
}));
