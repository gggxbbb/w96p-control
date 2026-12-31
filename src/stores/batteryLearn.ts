import { create } from 'zustand';
import { changeDevice, openBatteryDatabase, type Archive } from '../battery/database';
import { efficiency, mergeRecords, newDevice, readExport, type DeviceLearnData } from '../battery/records';
import { sampleDevice, type Sample } from '../battery/sampling';

type DeviceSample = Sample & { serial: string; capacity: number };
interface BatteryLearnState {
  devices: Record<string, DeviceLearnData>;
  archives: Archive[];
  ready: boolean;
  error?: string;
  load: () => Promise<void>;
  observeCapacity: (serial: string, capacityMwh: number) => Promise<void>;
  tick: (sample: DeviceSample, previousAt?: number) => Promise<void>;
  resetDevice: (serial: string) => Promise<void>;
  setChargeEfficiency: (serial: string, value: number) => Promise<void>;
  addFromFile: (json: string) => Promise<string>;
  importData: (serial: string, json: string, mode: 'merge' | 'replace', deviceCapacity?: number) => Promise<void>;
  restore: (serial: string, id: number, deviceCapacity?: number) => Promise<void>;
  close: () => void;
}

function checkCapacity(data: DeviceLearnData, deviceCapacity?: number) {
  if (deviceCapacity !== undefined && deviceCapacity !== data.configuredCapacityMwh) {
    throw new Error('记录与设备当前配置容量不同，请选择容量一致的记录');
  }
}

export function createBatteryStore(name: string) {
  return create<BatteryLearnState>((set, get) => {
    let loading: Promise<void> | undefined;
    let database: Awaited<ReturnType<typeof openBatteryDatabase>>['db'] | undefined;
    const load = () => loading ??= openBatteryDatabase(name).then(({ db, devices, archives }) => {
      database = db;
      set({ devices, archives, ready: true });
    });
    const write = async (serial: string, change: Parameters<typeof changeDevice>[2]) => {
      await load();
      const { data, copy } = await changeDevice(database!, serial, change);
      set(state => {
        const devices = { ...state.devices };
        if (data) devices[serial] = data;
        else delete devices[serial];
        return { devices, archives: copy ? [copy, ...state.archives] : state.archives };
      });
    };
    return {
      devices: {}, archives: [], ready: false, load,
      close: () => database?.close(),
      observeCapacity: (serial, value) => write(serial, current => {
        if (!current || current.configuredCapacityMwh === value) return { data: current };
        return { data: newDevice(value), archive: '容量变化' };
      }),
      tick: (sample, previousAt) => write(sample.serial, current => {
        const same = current?.configuredCapacityMwh === sample.capacity;
        const data = same ? current : newDevice(sample.capacity);
        return {
          data: sampleDevice(data, sample, same && previousAt === data.lastTickTs),
          archive: current && !same ? '容量变化' : undefined,
        };
      }),
      resetDevice: serial => write(serial, () => ({ archive: '重置' })),
      setChargeEfficiency: (serial, value) => write(serial, current => {
        if (!current) throw new Error('尚无学习记录');
        return { data: { ...current, chargeEfficiency: efficiency.parse(value) } };
      }),
      addFromFile: async json => {
        const { serial, data } = readExport(json);
        await write(serial, current => {
          if (current) throw new Error('已有设备 ' + serial + ' 的学习记录，请在记录管理中选择合并或覆盖');
          return { data };
        });
        return serial;
      },
      importData: async (serial, json, mode, deviceCapacity) => {
        const { data: incoming } = readExport(json, serial);
        checkCapacity(incoming, deviceCapacity);
        await write(serial, current => mode === 'merge' && current
          ? { data: mergeRecords(current, incoming) }
          : { data: incoming, archive: '覆盖导入' });
      },
      restore: async (serial, id, deviceCapacity) => {
        await load();
        const copy = get().archives.find(item => item.serial === serial && item.id === id);
        if (!copy) throw new Error('找不到此设备的备份');
        checkCapacity(copy.data, deviceCapacity);
        await write(serial, () => ({ data: copy.data, archive: '恢复' }));
      },
    };
  });
}

export const useBatteryLearnStore = createBatteryStore('w96p-battery');

export function pauseLearning(error: unknown) {
  useBatteryLearnStore.setState({ error: error instanceof Error ? error.message : String(error) });
}
