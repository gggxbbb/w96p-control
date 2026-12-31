import { openDB, type DBSchema } from 'idb';
import { readLegacyRecords, recordSchema, serialKey, type DeviceLearnData } from './records';
import { readSavedValue } from '../stores/settings';

type Reason = '迁移' | '容量变化' | '覆盖导入' | '重置' | '恢复';
interface Copy {
  serial: string;
  savedAt: number;
  reason: Reason;
  data: DeviceLearnData;
}

export type Archive = Copy & { id: number };
interface BatteryDB extends DBSchema {
  records: { key: string; value: DeviceLearnData };
  copies: { key: number; value: Copy };
  meta: { key: string; value: boolean };
}

export async function openBatteryDatabase(name: string) {
  const db = await openDB<BatteryDB>(name, 1, {
    upgrade(database) {
      database.createObjectStore('records');
      database.createObjectStore('copies', { autoIncrement: true });
      database.createObjectStore('meta');
    },
  });
  try {
    if (!(await db.get('meta', 'ready'))) {
      const legacy = readLegacyRecords(await readSavedValue('w96p-battery-learn-v2'));
      const tx = db.transaction(['records', 'meta', 'copies'], 'readwrite');
      const meta = tx.objectStore('meta');
      const records = tx.objectStore('records');
      const migrate = async () => {
        if (await meta.get('ready')) return;
        for (const [serial, data] of Object.entries(legacy)) {
          const copies = tx.objectStore('copies');
          const id = await copies.add({ serial, data, reason: '迁移', savedAt: Date.now() });
          await records.add(data, serial);
          const [record, copy] = await Promise.all([records.get(serial), copies.get(id)]);
          const expected = JSON.stringify(data);
          if (copy?.serial !== serial || JSON.stringify(copy.data) !== expected || JSON.stringify(record) !== expected) {
            tx.abort();
            throw new Error('学习记录回读核验失败 ' + serial);
          }
        }
        await meta.add(true, 'ready');
      };
      await Promise.all([migrate(), tx.done]);
    }
    const tx = db.transaction(['records', 'copies']);
    const records = tx.objectStore('records');
    const copies = tx.objectStore('copies');
    const [keys, values, ids, history] = await Promise.all([
      records.getAllKeys(), records.getAll(), copies.getAllKeys(), copies.getAll(), tx.done,
    ]);
    const devices = Object.fromEntries(keys.map((key, i) => [serialKey.parse(key), recordSchema.parse(values[i])]));
    const archives: Archive[] = history.map((copy, i) => ({
      ...copy, id: ids[i], serial: serialKey.parse(copy.serial), data: recordSchema.parse(copy.data),
    })).reverse();
    return { db, devices, archives };
  } catch (error) {
    db.close();
    throw error;
  }
}

type Change = { data?: DeviceLearnData; archive?: Reason };

export async function changeDevice(
  db: Awaited<ReturnType<typeof openBatteryDatabase>>['db'],
  serial: string,
  change: (current?: DeviceLearnData) => Change,
) {
  serialKey.parse(serial);
  const tx = db.transaction(['records', 'copies'], 'readwrite');
  const records = tx.objectStore('records');
  const apply = async () => {
    const current = await records.get(serial);
    const { data, archive } = change(current);
    let copy: Archive | undefined;
    if (archive && current) {
      const entry = { serial, data: current, reason: archive, savedAt: Date.now() };
      copy = { ...entry, id: await tx.objectStore('copies').add(entry) };
    }
    if (data !== current) {
      if (data) await records.put(data, serial);
      else await records.delete(serial);
    }
    return { data, copy };
  };
  const [result] = await Promise.all([apply(), tx.done]);
  return result;
}
