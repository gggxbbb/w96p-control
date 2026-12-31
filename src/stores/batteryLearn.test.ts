import { deleteDB } from 'idb';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { createStore } from 'zustand';
import { persist } from 'zustand/middleware';
import { exportRecord, newDevice } from '../battery/records';
import { createBatteryStore } from './batteryLearn';

const legacy = createStore(persist(() => ({ devices: {} }), { name: 'w96p-battery-learn-v2', skipHydration: true }));
const serial = '123456';
const db = 'w96p-battery-check';
const original = {
  ...newDevice(21500), cycleCount: 12, chargeEfficiency: 0.87,
  chargeTransitions: [{ fromMv: 3650, toMv: 3651, mwh: 18 }],
  dischargeTransitions: [{ fromMv: 3990, toMv: 3989, mwh: 12 }],
};
let store: ReturnType<typeof createBatteryStore>;

beforeEach(() => {
  legacy.setState({ devices: { [serial]: original, '112233': { ...newDevice(22200), chargeEfficiency: 0.72 } } });
  store = createBatteryStore(db);
});

afterEach(async () => {
  store.getState().close();
  await deleteDB(db);
  legacy.persist.clearStorage();
});

it('多设备迁移回读成功，重新打开后只使用已迁移的记录', async () => {
  await store.getState().load();
  expect(store.getState().devices).toEqual(legacy.getState().devices);
  expect(store.getState().archives).toHaveLength(2);
  await store.getState().setChargeEfficiency(serial, 0.78);
  store.getState().close();
  store = createBatteryStore(db);
  await store.getState().load();
  expect(store.getState().devices[serial].chargeEfficiency).toBe(0.78);
  expect(store.getState().archives).toHaveLength(2);
  await legacy.persist.rehydrate();
  expect(legacy.getState().devices).toMatchObject({ [serial]: original });
});

it('空数据库可按导出文件恢复记录，添加同一设备不会覆盖现有记录', async () => {
  legacy.persist.clearStorage();
  const api = store.getState();
  const json = exportRecord(serial, original);
  await expect(api.addFromFile('{}')).rejects.toThrow('一台设备');
  await expect(api.addFromFile(JSON.stringify({ [serial]: original, '112233': original }))).rejects.toThrow('一台设备');
  await expect(api.addFromFile(json)).resolves.toBe(serial);
  await api.setChargeEfficiency(serial, 0.78);
  await expect(api.addFromFile(json)).rejects.toThrow('已有设备');
  api.close();
  store = createBatteryStore(db);
  await store.getState().load();
  expect(store.getState().devices).toEqual({ [serial]: { ...original, chargeEfficiency: 0.78 } });
  expect(store.getState().archives).toHaveLength(0);
});

it('容量变更和重置保存副本，允许按设备和容量恢复', async () => {
  const api = store.getState();
  await api.tick({ serial, capacity: 24000, voltageMv: 3750, charging: false, currentMa: 120, now: 1000 });
  const copy = store.getState().archives[0];
  expect(copy).toMatchObject({ data: original, reason: '容量变化' });
  await expect(api.restore('112233', copy.id)).rejects.toThrow('备份');
  await expect(api.restore(serial, copy.id, 24000)).rejects.toThrow('容量');
  await api.resetDevice(serial);
  expect(store.getState().devices[serial]).toBeUndefined();
  await api.restore(serial, copy.id, 21500);
  expect(store.getState().devices[serial]).toEqual(original);
});

it('空对象、错序列号、版本、单位或字段损坏时保持原记录', async () => {
  const api = store.getState();
  await api.load();
  for (const json of [
    '{}', 'null', '[]', '{', exportRecord('112233', original), JSON.stringify(original),
    JSON.stringify({ [serial]: { ...original, _version: 1 } }),
    JSON.stringify({ [serial]: { ...original, chargeEfficiency: 92 } }),
    JSON.stringify({ [serial]: { ...original, chargeTransitions: [{ fromMv: 3.2, toMv: 3.3, mwh: 5 }] } }),
    JSON.stringify({ [serial]: { ...original, dischargeTransitions: [{ fromMv: 3980, toMv: 3979, mwh: -1 }] } }),
  ]) {
    await expect(api.importData(serial, json, 'replace')).rejects.toThrow();
    await expect(api.importData(serial, json, 'merge')).rejects.toThrow();
  }
  expect(store.getState().devices).toEqual(legacy.getState().devices);
  expect(store.getState().archives).toHaveLength(2);
});

it('同时合并两种记录，重复导入保持结果一致，覆盖导入保留副本', async () => {
  const incoming = {
    ...original, chargeEfficiency: 0.8, cycleCount: 15,
    chargeTransitions: [...original.chargeTransitions, ...original.chargeTransitions],
    dischargeTransitions: [{ fromMv: 4050, toMv: 4049, mwh: 7 }],
  };
  const json = exportRecord(serial, incoming);
  const api = store.getState();
  await api.importData(serial, json, 'merge');
  const merged = store.getState().devices[serial];
  expect(merged).toMatchObject({ cycleCount: 15, chargeEfficiency: 0.87 });
  expect(merged.chargeTransitions).toHaveLength(2);
  expect(merged.chargeTransitions.slice(merged.chargeStart)).toEqual(original.chargeTransitions);
  expect(merged.dischargeTransitions).toHaveLength(2);
  await api.importData(serial, json, 'merge');
  expect(store.getState().devices[serial]).toEqual(merged);
  await api.importData(serial, json, 'replace');
  expect(store.getState().devices[serial]).toEqual(incoming);
  expect(store.getState().archives[0].data).toEqual(merged);
});

it('空闲时只在容量实际变化时归档，重复读取可安全恢复', async () => {
  const api = store.getState();
  await api.observeCapacity(serial, 21500);
  await expect(api.observeCapacity(serial, 0)).rejects.toThrow();
  expect(store.getState().archives).toHaveLength(2);
  await api.observeCapacity(serial, 22000);
  await api.observeCapacity(serial, 22000);
  expect(store.getState().archives).toHaveLength(3);
  expect(store.getState().devices[serial]).toEqual(newDevice(22000));
  api.close();
  store = createBatteryStore(db);
  await store.getState().load();
  const copy = store.getState().archives[0];
  expect(copy).toMatchObject({ serial, data: original, reason: '容量变化' });
  await store.getState().restore(serial, copy.id);
  expect(store.getState().devices[serial]).toEqual(original);
});

it('迁移遇到不完整的旧记录会停止，原记录可读取，修复后可重新迁移', async () => {
  const damaged = { [serial]: original, '112233': { _version: 2 } };
  legacy.setState({ devices: damaged });
  await expect(store.getState().load()).rejects.toThrow();
  expect(store.getState().ready).toBe(false);
  await legacy.persist.rehydrate();
  expect(legacy.getState().devices).toEqual(damaged);
  legacy.setState({ devices: { [serial]: original } });
  store = createBatteryStore(db);
  await store.getState().load();
  expect(store.getState().devices).toEqual({ [serial]: original });
  expect(store.getState().archives).toHaveLength(1);
});
