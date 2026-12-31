import type { BleSnapshot } from '@gggxbbb/w96p-ble-sdk';
import { fmtTimer } from '../../lib/format';
import { fanMode, powerReadings } from '../../lib/readings';
import type { DashboardCardKey } from '../../stores/settings';

export interface Reading {
  value?: number | string;
  unit?: string;
  decimals?: number;
  range?: [number, number];
  estimate?: boolean;
}

const kilo = (value?: number) => value === undefined ? undefined : value / 1000;

export function metrics(snapshot: BleSnapshot): Record<DashboardCardKey, Reading> {
  const { battery, motor, powerStatus: port, powerConfig, timerRemainingSec } = snapshot;
  const power = powerReadings(snapshot);
  const capacity = battery?.capacityMwh;
  return {
    'fan-gear': { value: fanMode(snapshot).label },
    'fan-speed': { value: snapshot.fanSpeed, unit: '%', range: [0, 100] },
    'fan-timer': { value: timerRemainingSec === undefined ? undefined : fmtTimer(timerRemainingSec) },
    'batt-power': { value: kilo(power.batteryMw), unit: 'W', decimals: 2, range: [0, 20] },
    'batt-cur': { value: battery?.currentMa, unit: 'mA', range: [-5000, 5000] },
    'batt-volt': { value: kilo(battery?.voltageMv), unit: 'V', decimals: 2, range: [3, 4.2] },
    'batt-cap': { value: capacity, unit: 'mWh' },
    'motor-power': { value: kilo(power.motorMw), unit: 'W', decimals: 2, range: [0, 20], estimate: power.motorEstimated },
    'motor-cur': { value: motor?.currentMa, unit: 'mA', range: [0, 5000] },
    'motor-volt': { value: kilo(motor?.voltageMv), unit: 'V', decimals: 2, range: [0, 12] },
    'vbus-power': { value: kilo(power.vbusMw), unit: 'W', decimals: 2, range: [-20, 20] },
    'vbus-cur': { value: port?.vbusConnected ? port.vbusCurMa : undefined, unit: 'mA', range: [-5000, 5000] },
    'vbus-volt': { value: port?.vbusConnected ? kilo(port.vbusVmV) : undefined, unit: 'V', decimals: 2, range: [0, 12] },
    'pow-level': { value: powerConfig?.powLevel, range: [0, 255] },
    'pow-core-temp': { value: powerConfig?.powCoreTemp, unit: '℃', range: [0, 120] },
    'batt-est-pct': { value: power.pct, unit: '%', range: [0, 100] },
    'batt-est-rem': { value: power.estimated, unit: 'mWh', range: capacity ? [0, capacity] : undefined },
    'batt-est-eta': { value: power.eta(power.estimated), unit: '分钟' },
    'pow-level-rem': { value: power.reported, unit: 'mWh', range: capacity ? [0, capacity] : undefined },
    'pow-level-eta': { value: power.eta(power.reported), unit: '分钟' },
    'turbo-countdown': { value: snapshot.turboCountdownSec, unit: '秒' },
  };
}
