import { z } from 'zod';

export const serialKey = z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/)
  .refine(value => !(value in Object.prototype), '设备序列号无效');
export const capacity = z.int().min(1).max(3_000_000);
export const voltage = z.int().min(2000).max(5000);
export const efficiency = z.number().min(0.5).max(1);
const energy = z.number().min(0).max(3_000_000);
const transition = z.strictObject({
  fromMv: voltage,
  toMv: voltage,
  mwh: energy,
}).refine(value => value.fromMv !== value.toMv, '转移的起止电压必须不同');

export const recordSchema = z.strictObject({
  _version: z.literal(2),
  configuredCapacityMwh: capacity,
  chargeEfficiency: efficiency,
  cycleCount: z.int().nonnegative(),
  state: z.enum(['idle', 'tracking', 'paused']),
  dischargeTransitions: z.array(transition),
  chargeTransitions: z.array(transition),
  learnedCapacityMwh: energy,
  lastTickTs: z.int().nonnegative(),
  lastDeltaMwh: z.number().min(-3_000_000).max(3_000_000),
  pendingFromMv: z.union([z.literal(0), voltage]),
  pendingMwh: energy,
  direction: z.union([z.literal(-1), z.literal(0), z.literal(1)]),
  pendingIsCharging: z.boolean(),
  full: z.boolean().default(false),
  chargeStart: z.int().nonnegative().default(0),
}).refine(data => data.chargeStart <= data.chargeTransitions.length, '充电记录位置无效');

export type TransitionEntry = z.infer<typeof transition>;
export type DeviceLearnData = z.infer<typeof recordSchema>;

export function newDevice(capacityMwh: number): DeviceLearnData {
  return {
    _version: 2,
    configuredCapacityMwh: capacity.parse(capacityMwh),
    chargeEfficiency: 0.92,
    cycleCount: 0,
    state: 'idle',
    dischargeTransitions: [],
    chargeTransitions: [],
    learnedCapacityMwh: capacityMwh,
    lastTickTs: 0,
    lastDeltaMwh: 0,
    pendingFromMv: 0,
    pendingMwh: 0,
    direction: 0,
    pendingIsCharging: false,
    full: false,
    chargeStart: 0,
  };
}

export function readLegacyRecords(saved: unknown): Record<string, DeviceLearnData> {
  if (saved == null) return {};
  const { state } = z.object({
    version: z.literal(0).optional(),
    state: z.object({ devices: z.record(serialKey, z.object({
      _version: z.literal(2),
      configuredCapacityMwh: capacity,
      chargeEfficiency: efficiency,
      cycleCount: z.int().nonnegative(),
      dischargeTransitions: z.array(transition),
    }).passthrough()) }),
  }).parse(saved);
  return Object.fromEntries(Object.entries(state.devices).map(([id, data]) => [
    id, recordSchema.parse({ ...newDevice(data.configuredCapacityMwh), ...data }),
  ]));
}

export function readExport(json: string, expectedSerial?: string) {
  const entries = z.record(serialKey, z.unknown()).parse(JSON.parse(json));
  const keys = Object.keys(entries);
  if (keys.length !== 1) throw new Error('请选择仅包含一台设备的学习记录文件');
  const serial = keys[0];
  if (expectedSerial !== undefined && serial !== expectedSerial) throw new Error('文件与所选设备的序列号不同');
  const result = recordSchema.safeParse(entries[serial]);
  if (!result.success) {
    const field = result.error.issues[0].path.join('.');
    throw new Error('学习记录格式有误，请核对版本、mV 和 mWh 字段 ' + field);
  }
  return { serial, data: result.data };
}

export function exportRecord(serial: string, data: DeviceLearnData) {
  return JSON.stringify({ [serialKey.parse(serial)]: data }, null, 2);
}

// 同一文件内的相同测量值可以出现多次。合并后保留两份记录中较大的出现次数。
function union(local: TransitionEntry[], incoming: TransitionEntry[]) {
  const key = (entry: TransitionEntry) => [entry.fromMv, entry.toMv, entry.mwh].join('/');
  const counts = new Map<string, number>();
  for (const entry of local) counts.set(key(entry), (counts.get(key(entry)) ?? 0) + 1);
  const merged = [...local];
  for (const entry of incoming) {
    const k = key(entry);
    const available = counts.get(k) ?? 0;
    if (available) counts.set(k, available - 1);
    else merged.push(entry);
  }
  return merged;
}

export function mergeRecords(local: DeviceLearnData, incoming: DeviceLearnData): DeviceLearnData {
  if (local.configuredCapacityMwh !== incoming.configuredCapacityMwh) {
    throw new Error('两份学习记录的配置容量不同');
  }
  const charges = union(local.chargeTransitions, incoming.chargeTransitions);
  const added = charges.slice(local.chargeTransitions.length);
  // 导入的充电历史放在本次充电之前，保持当前已采集的区间。
  const before = local.chargeTransitions.slice(0, local.chargeStart);
  const current = local.chargeTransitions.slice(local.chargeStart);
  return {
    ...local,
    cycleCount: Math.max(local.cycleCount, incoming.cycleCount),
    dischargeTransitions: union(local.dischargeTransitions, incoming.dischargeTransitions),
    chargeTransitions: [...before, ...added, ...current],
    chargeStart: local.chargeStart + added.length,
  };
}
