import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { z } from 'zod';
import { hydrationResult, watchPersistence } from './persistence';
import { reportError } from './toast';

export const DASHBOARD_CARD_KEYS = [
  'fan-gear', 'fan-speed', 'fan-timer',
  'batt-power', 'batt-cur', 'batt-volt', 'batt-cap',
  'motor-power', 'motor-cur', 'motor-volt',
  'vbus-power', 'vbus-cur', 'vbus-volt',
  'pow-level', 'pow-core-temp',
  'batt-est-pct',
  'batt-est-rem',
  'batt-est-eta',
  'pow-level-rem',
  'pow-level-eta',
  'turbo-countdown',
] as const;

export type DashboardCardKey = typeof DASHBOARD_CARD_KEYS[number];
export const DASHBOARD_CARD_LABELS: Record<DashboardCardKey, string> = {
  'fan-gear': '档位',
  'fan-speed': '转速',
  'fan-timer': '定时',
  'batt-power': '电池功率',
  'batt-cur': '电池电流',
  'batt-volt': '电池电压',
  'batt-cap': '电池容量',
  'motor-power': '电机功率',
  'motor-cur': '电机电流',
  'motor-volt': '电机电压',
  'vbus-power': 'VBUS 功率',
  'vbus-cur': 'VBUS 电流',
  'vbus-volt': 'VBUS 电压',
  'pow-level': '设备电量原值',
  'pow-core-temp': '芯片温度',
  'batt-est-pct': '电量(电压估算)',
  'batt-est-rem': '剩余容量(估算)',
  'batt-est-eta': '预计续航(估算)',
  'pow-level-rem': '剩余容量（设备）',
  'pow-level-eta': '预计续航（设备）',
  'turbo-countdown': 'Turbo 倒计时',
};

const DASHBOARD_CARD_DEFAULTS: DashboardCardKey[] = [
  'fan-gear', 'fan-speed', 'batt-power', 'motor-power', 'vbus-power', 'batt-est-pct',
];

type DashboardCards = Record<DashboardCardKey, boolean>;

const preferences = z.object({
  theme: z.enum(['dark', 'light', 'system']),
  pollIntervalMs: z.int().min(100).max(60000),
  curveEditorMode: z.enum(['canvas', 'textarea']),
  dashboardCards: z.record(z.string(), z.unknown()),
});

export function readSettings(saved: unknown) {
  const result = preferences.partial().safeParse(saved ?? {});
  let settings: Partial<z.infer<typeof preferences>>;
  if (result.success) settings = result.data;
  else {
    const fields = z.record(z.string(), z.unknown()).parse(saved);
    const invalid = new Set(result.error.issues.map(issue => String(issue.path[0])));
    reportError('以下偏好值无效，已恢复默认值。' + [...invalid].join('、'));
    settings = preferences.partial().parse(Object.fromEntries(Object.entries(fields).filter(([key]) => !invalid.has(key))));
  }
  const dashboardCards = Object.fromEntries(DASHBOARD_CARD_KEYS.map(key => {
    const value = settings.dashboardCards?.[key];
    return [key, typeof value === 'boolean' ? value : DASHBOARD_CARD_DEFAULTS.includes(key)];
  })) as DashboardCards;
  return {
    theme: settings.theme ?? 'system',
    pollIntervalMs: settings.pollIntervalMs ?? 500,
    curveEditorMode: settings.curveEditorMode ?? 'canvas',
    dashboardCards,
  };
}

interface SettingsState extends ReturnType<typeof readSettings> {
  setTheme: (t: SettingsState['theme']) => void;
  setPollInterval: (ms: number) => void;
  setCurveMode: (m: 'canvas' | 'textarea') => void;
  setDashboardCards: (cards: DashboardCards) => void;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      ...readSettings(undefined),
      setTheme: (t) => set({ theme: t }),
      setPollInterval: (ms) => set({ pollIntervalMs: preferences.shape.pollIntervalMs.parse(ms) }),
      setCurveMode: (m) => set({ curveEditorMode: m }),
      setDashboardCards: (cards) => set({ dashboardCards: cards }),
    }),
    {
      name: 'w96p-settings',
      version: 1,
      migrate: (saved, version) => {
        if (version !== 0) throw new Error('应用设置版本无法识别');
        return readSettings(saved);
      },
      merge: (saved, current) => ({ ...current, ...readSettings(saved) }),
      partialize: state => readSettings(state),
      onRehydrateStorage: hydrationResult<SettingsState>('应用设置'),
    },
  ),
);
watchPersistence('应用设置', useSettingsStore.persist);

/** 通过 Zustand 的 JSON 存储读取需要迁移的原始键。 */
export function readSavedValue(key: string): unknown {
  const storage = useSettingsStore.persist?.getOptions().storage;
  if (!storage) throw new Error('无法访问浏览器存储，请检查网站权限');
  return storage.getItem(key);
}
