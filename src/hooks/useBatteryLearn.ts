import { useMemo } from 'react';
import { estimateCharge } from '../battery/curve';
import { useBatteryLearnStore } from '../stores/batteryLearn';
import { useDeviceStore } from '../stores/device';

export function useBatteryLearn() {
  const serial = useDeviceStore(s => s.serialNumber);
  const voltage = useDeviceStore(s => s.battery?.voltageMv);
  const capacity = useDeviceStore(s => s.battery?.capacityMwh);
  const record = useBatteryLearnStore(s => serial ? s.devices[serial] : undefined);
  return useMemo(() => record && record.configuredCapacityMwh === capacity
    ? estimateCharge(record.dischargeTransitions, capacity, voltage)
    : undefined, [record, voltage, capacity]);
}
