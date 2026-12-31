import { create } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';
import type { BleSnapshot } from '@gggxbbb/w96p-ble-sdk';
import { capacity } from '../battery/records';
import { batterySample } from '../battery/sampling';
import { pauseLearning, useBatteryLearnStore } from './batteryLearn';

export const useDeviceStore = create<BleSnapshot>()(subscribeWithSelector(() => ({})));

let previous: ReturnType<typeof batterySample>;

export function endSampleInterval() {
  previous = undefined;
}

// 设备空闲时也可能修改容量。只对已知序列号和有效容量进行归档。
useDeviceStore.subscribe((state, last) => {
  const value = state.battery?.capacityMwh;
  if (value === last.battery?.capacityMwh && state.serialNumber === last.serialNumber) return;
  endSampleInterval();
  if (!state.serialNumber || !value || !capacity.safeParse(value).success) return;
  const store = useBatteryLearnStore.getState();
  if (!store.error) void store.observeCapacity(state.serialNumber, value).catch(pauseLearning);
});

useDeviceStore.subscribe(state => state.batterySampleAt, () => {
  const sample = batterySample(useDeviceStore.getState());
  const last = previous;
  previous = sample;
  if (!sample || useBatteryLearnStore.getState().error) return;
  const previousAt = last?.serial === sample.serial ? last.now : undefined;
  void useBatteryLearnStore.getState().tick(sample, previousAt).catch(pauseLearning);
});
