import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { CURVE_LENGTH } from '@gggxbbb/w96p-ble-sdk';
import { z } from 'zod';
import { hydrationResult, rejectUnknownVersion, watchPersistence } from './persistence';

const draft = z.object({ name: z.string(), text: z.string() });
const keySchema = z.string().regex(/^(offline|(?:demo|device):.+)$/);
const model = z.object({
  active: keySchema,
  activeName: z.string().optional(),
  drafts: z.record(keySchema, draft),
});
type CurveData = z.infer<typeof model>;
interface CurveState extends CurveData {
  select: (key: string, name?: string) => void;
  loadOffline: () => void;
  edit: (text: string) => void;
  discard: (key: string, submitted: CurveData['drafts'][string]) => void;
}

export function parseCurve(text: string) {
  const tokens = text.trim() ? text.trim().split(/\s+/) : [];
  if (tokens.length !== CURVE_LENGTH) return { error: '需要 128 个风速值，当前有 ' + tokens.length + ' 个' };
  const index = tokens.findIndex(token => !/^\d{1,3}$/.test(token) || Number(token) > 100);
  if (index >= 0) return { error: '第 ' + (index + 1) + ' 个风速值必须是 0 至 100 的整数' };
  return { points: tokens.map(Number) };
}

export const useCurveStore = create<CurveState>()(persist((set, get) => ({
  active: 'offline',
  drafts: {},
  select: (key, name) => {
    const active = keySchema.parse(key);
    set({ active, activeName: name ?? get().drafts[active]?.name });
  },
  loadOffline: () => {
    const { drafts, active, activeName } = get();
    if (!active.startsWith('device:') || !drafts.offline || drafts[active]) return;
    const { offline, ...others } = drafts;
    set({ drafts: { ...others, [active]: { text: offline.text, name: activeName ?? '蓝牙风扇' } } });
  },
  edit: text => {
    const { drafts, active, activeName } = get();
    const name = activeName ?? drafts[active]?.name ?? (active === 'offline' ? '离线草稿' : '上次连接的设备');
    set({ drafts: { ...drafts, [active]: { name, text } } });
  },
  discard: (key, submitted) => {
    if (get().drafts[key] !== submitted) return;
    const drafts = { ...get().drafts };
    delete drafts[key];
    set({ drafts });
  },
}), {
  name: 'w96p-curve-drafts',
  migrate: rejectUnknownVersion,
  partialize: ({ active, activeName, drafts }) => ({ active, activeName, drafts }),
  merge: (saved, current) => saved ? { ...current, ...model.parse(saved) } : current,
  onRehydrateStorage: hydrationResult<CurveState>('自然风草稿'),
}));

watchPersistence('自然风草稿', useCurveStore.persist);
