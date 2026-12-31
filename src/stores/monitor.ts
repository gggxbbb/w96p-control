import { verticalCompactor, type Layout, type LayoutItem } from 'react-grid-layout';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { z } from 'zod';
import { hydrationResult, rejectUnknownVersion, watchPersistence } from './persistence';
import { DASHBOARD_CARD_KEYS, DASHBOARD_CARD_LABELS, readSavedValue, type DashboardCardKey } from './settings';

export const columns = { lg: 12, md: 10, sm: 6, xs: 2 };
const tileWidth = { lg: 4, md: 5, sm: 3, xs: 1 };
type Size = keyof typeof columns;
type Layouts = Partial<Record<Size, Layout>>;
type Variants = Partial<Record<DashboardCardKey, 'gauge' | 'number'>>;
const position = z.object({
  i: z.enum(DASHBOARD_CARD_KEYS), x: z.int(), y: z.int().nonnegative(),
  w: z.int().positive(), h: z.int().positive(),
});

export function readLayouts(input: unknown): Layouts {
  const data = z.record(z.string(), z.unknown()).parse(input ?? {});
  const result: Layouts = {};
  for (const size of Object.keys(columns) as Size[]) {
    const list = data[size];
    if (!Array.isArray(list)) continue;
    const cols = columns[size];
    const items = new Map<string, LayoutItem>();
    for (const value of list) {
      const parsed = position.safeParse(value);
      if (!parsed.success) continue;
      const { i, x, y, w, h } = parsed.data;
      const width = Math.min(cols, Math.max(size === 'xs' ? 1 : 2, w));
      items.set(i, { i, x: Math.max(0, Math.min(x, cols - width)), y: Math.min(y, 1000), w: width, h: Math.max(2, Math.min(h, 100)) });
    }
    result[size] = [...items.values()];
  }
  return result;
}

const labels: Partial<Record<DashboardCardKey, string>> = {
  'pow-level': '电量', 'batt-est-pct': '电量估算', 'batt-est-rem': '剩余容量', 'pow-level-rem': '剩余容量芯片',
};

export function readVariants(input: unknown): Variants {
  const data = z.record(z.string(), z.unknown()).parse(input ?? {});
  const result: Variants = {};
  for (const key of DASHBOARD_CARD_KEYS) {
    const label = labels[key] ?? DASHBOARD_CARD_LABELS[key].replaceAll(' ', '');
    const value = data[key] ?? data['dashboard-' + label];
    if (value === 'gauge' || value === 'number') result[key] = value;
  }
  return result;
}

export function monitorLayout(size: Size, keys: DashboardCardKey[], saved: Layout = []) {
  const cols = columns[size];
  const w = tileWidth[size];
  const perRow = Math.floor(cols / w);
  const positions = new Map(saved.map(item => [item.i, item]));
  const bottom = saved.reduce((max, item) => Math.max(max, item.y + item.h), 0);
  let next = 0;
  const layout = keys.map(i => {
    const item = positions.get(i);
    const constraints = { minH: 2, minW: size === 'xs' ? 1 : 2 };
    if (item) return { ...item, ...constraints };
    const index = next++;
    return { i, w, h: 2, x: index % perRow * w, y: bottom + Math.floor(index / perRow) * 2, ...constraints };
  });
  return verticalCompactor.compact(layout, cols);
}

interface MonitorState {
  layouts: Layouts;
  variants: Variants;
  save: (size: Size, layout: Layout) => void;
  toggle: (key: DashboardCardKey) => void;
  reset: () => void;
}

export const useMonitorStore = create<MonitorState>()(persist(set => ({
  layouts: {}, variants: {},
  save: (size, layout) => set(state => {
    const ids = new Set(layout.map(item => item.i));
    const hidden = state.layouts[size]?.filter(item => !ids.has(item.i)) ?? [];
    return { layouts: { ...state.layouts, ...readLayouts({ [size]: [...layout, ...hidden] }) } };
  }),
  toggle: key => set(state => ({
    variants: { ...state.variants, [key]: state.variants[key] === 'gauge' ? 'number' : 'gauge' },
  })),
  reset: () => set({ layouts: {}, variants: {} }),
}), {
  name: 'w96p-monitor',
  migrate: rejectUnknownVersion,
  partialize: ({ layouts, variants }) => ({ layouts, variants }),
  merge: (saved, current) => {
    if (saved) {
      const data = z.object({ layouts: z.unknown(), variants: z.unknown() }).parse(saved);
      return { ...current, layouts: readLayouts(data.layouts), variants: readVariants(data.variants) };
    }
    const variants = z.object({ state: z.object({ variants: z.unknown() }) }).nullable()
      .parse(readSavedValue('metric-card-variants'));
    return {
      ...current, layouts: readLayouts(readSavedValue('w96p-layout-dashboard')),
      variants: readVariants(variants?.state.variants),
    };
  },
  onRehydrateStorage: hydrationResult<MonitorState>('监控布局'),
}));
watchPersistence('监控布局', useMonitorStore.persist);
