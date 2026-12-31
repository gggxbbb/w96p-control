import { afterEach, expect, it } from 'vitest';
import { createStore } from 'zustand';
import { persist } from 'zustand/middleware';
import { parseCurve, useCurveStore } from './curve';
import { columns, monitorLayout, readLayouts, readVariants, useMonitorStore } from './monitor';
import { useSaveErrors } from './persistence';
import { DASHBOARD_CARD_KEYS, readSavedValue, readSettings, useSettingsStore } from './settings';
import { useToastStore } from './toast';
import { updateBlocker } from './update';

afterEach(() => {
  useCurveStore.persist.clearStorage();
  useMonitorStore.persist.clearStorage();
  useSettingsStore.persist.clearStorage();
  useToastStore.getState().clear();
});

it('旧偏好在浏览器中迁移一次，保留轮询间隔、主题、曲线编辑方式和指标选择', async () => {
  const saved = {
    theme: 'dark', pollIntervalMs: 1500, curveEditorMode: 'textarea',
    dashboardCards: { 'batt-cur': true, 'fan-speed': false },
  };
  const legacy = createStore(persist(() => saved, { name: 'w96p-settings', skipHydration: true }));
  legacy.setState(saved);
  await useSettingsStore.persist.rehydrate();
  expect(useSettingsStore.getState()).toMatchObject(saved);
  const persisted = await readSavedValue('w96p-settings');
  expect(persisted).toMatchObject({ version: 1, state: saved });
  await useSettingsStore.persist.rehydrate();
  expect(await readSavedValue('w96p-settings')).toEqual(persisted);
  expect(readSettings({ ...saved, pollIntervalMs: 0 })).toMatchObject({ ...saved, pollIntervalMs: 500 });
  expect(useToastStore.getState().error).toBe(true);
});

it('校验各屏宽的坐标，合并隐藏项，反复读取布局和仪表偏好保持一致', async () => {
  const first = { i: 'fan-gear', x: 2, y: 0, w: 1, h: 2 };
  const second = { ...first, i: 'fan-speed', x: 0, w: 2, h: 4 };
  const saved = readLayouts({ xs: [first, second, { ...first, i: 'status' }], lg: [second] });
  expect(saved.xs).toEqual([{ ...first, x: 1 }, second]);
  expect(readLayouts(saved)).toEqual(saved);
  for (const key of Object.keys(columns) as (keyof typeof columns)[]) {
    const layout = monitorLayout(key, [...DASHBOARD_CARD_KEYS], saved[key]);
    expect(layout).toHaveLength(DASHBOARD_CARD_KEYS.length);
    for (const item of layout) {
      expect(item.x + item.w).toBeLessThanOrEqual(columns[key]);
      expect(layout.some(other => other.i !== item.i && item.y < other.y + other.h && item.y + item.h > other.y
        && item.x < other.x + other.w && item.x + item.w > other.x)).toBe(false);
    }
  }
  const api = useMonitorStore.getState();
  api.save('xs', saved.xs!);
  api.save('xs', [{ ...second, h: 3 }]);
  await useMonitorStore.persist.rehydrate();
  expect(useMonitorStore.getState().layouts.xs).toContainEqual({ ...first, x: 1 });
  const variants = readVariants({ 'dashboard-电量估算': 'gauge', 'dashboard-VBUS功率': 'number', other: 'gauge' });
  expect(variants).toEqual({ 'batt-est-pct': 'gauge', 'vbus-power': 'number' });
  expect(readVariants(variants)).toEqual(variants);
});

it('浏览器同时恢复旧版网格和仪表偏好，后续修改只写入当前布局', async () => {
  const storage = useSettingsStore.persist.getOptions().storage!;
  // 旧网格在根对象直接保存各屏宽的坐标，仪表偏好使用 Zustand 的版本封装。
  const legacy: { setItem(key: string, value: object): unknown } = storage;
  const layouts = { xs: [{ i: 'batt-volt', x: 1, y: 4, w: 1, h: 3 }] };
  const variants = { version: 0, state: { variants: { 'dashboard-电池电压': 'gauge' } } };
  try {
    await legacy.setItem('w96p-layout-dashboard', layouts);
    await legacy.setItem('metric-card-variants', variants);
    await useMonitorStore.persist.rehydrate();
    expect(useMonitorStore.getState()).toMatchObject({ layouts, variants: { 'batt-volt': 'gauge' } });
    useMonitorStore.getState().toggle('batt-volt');
    await useMonitorStore.persist.rehydrate();
    expect(useMonitorStore.getState()).toMatchObject({ layouts, variants: { 'batt-volt': 'number' } });
    expect(await readSavedValue('w96p-layout-dashboard')).toEqual(layouts);
    expect(await readSavedValue('metric-card-variants')).toEqual(variants);
  } finally {
    await storage.removeItem('w96p-layout-dashboard');
    await storage.removeItem('metric-card-variants');
  }
});

it('离线和两台设备的草稿各自保存，延迟返回的确认只能移除已提交的内容', async () => {
  const api = useCurveStore.getState();
  api.edit('草稿一');
  api.select('device:A', '风扇 A');
  expect(useCurveStore.getState().drafts.offline.text).toBe('草稿一');
  api.loadOffline();
  const sent = useCurveStore.getState().drafts['device:A'];
  expect(sent).toEqual({ text: '草稿一', name: '风扇 A' });
  api.edit('草稿二');
  api.select('device:B', '风扇 B');
  api.edit('草稿三');
  api.discard('device:A', sent);
  await useCurveStore.persist.rehydrate();
  const { active, drafts } = useCurveStore.getState();
  expect(active).toBe('device:B');
  expect(drafts).toEqual({
    'device:A': { name: '风扇 A', text: '草稿二' },
    'device:B': { name: '风扇 B', text: '草稿三' },
  });
  api.discard(active, drafts[active]);
  expect(useCurveStore.getState().drafts).toEqual({ 'device:A': drafts['device:A'] });
});

it('曲线需要 128 个有效整数，应用更新受设备和草稿状态约束', () => {
  const points = Array.from({ length: 128 }, (_, i) => i % 101);
  expect(parseCurve(points.join('\n')).points).toEqual(points);
  expect(parseCurve(points.with(127, -1).join(' ')).error).toContain('第 128');
  expect(parseCurve(points.with(2, 3.5).join(' ')).error).toContain('第 3');
  expect(parseCurve(points.slice(1).join(' ')).error).toContain('127');
  expect(updateBlocker(true, true, false)).toContain('操作');
  expect(updateBlocker(true, false, false)).toContain('断开');
  expect(updateBlocker(false, false, true)).toContain('草稿');
  expect(updateBlocker(false, false, false)).toBeUndefined();
});

it('遇到更高版本的草稿或布局时保护原记录，重新读取有效记录后恢复保存', async () => {
  for (const [area, api, edit] of [
    ['自然风草稿', useCurveStore.persist, () => useCurveStore.getState().edit('20 40')],
    ['监控布局', useMonitorStore.persist, () => useMonitorStore.getState().toggle('fan-speed')],
  ] as const) {
    const name = api.getOptions().name!;
    const next = createStore(persist(() => ({ data: '原始记录' }), { name, version: 2, skipHydration: true }));
    next.setState({ data: '版本 2 的记录' });
    const before = await readSavedValue(name);
    await api.rehydrate();
    expect(useSaveErrors.getState()[area]).toContain('版本 2');
    edit();
    expect(await readSavedValue(name)).toEqual(before);
    api.clearStorage();
    await api.rehydrate();
    expect(useSaveErrors.getState()[area]).toBeUndefined();
    edit();
    expect(await readSavedValue(name)).toMatchObject({ version: 0 });
  }
});
