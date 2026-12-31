import { buildCumulativeCurve } from './curve';
import { capacity, voltage, type DeviceLearnData } from './records';
import type { BleSnapshot } from '@gggxbbb/w96p-ble-sdk';

export interface Sample {
  voltageMv: number;
  currentMa: number;
  charging: boolean;
  now: number;
}

export function batterySample(snapshot: BleSnapshot) {
  const { serialNumber, battery, powerStatus, batterySampleAt } = snapshot;
  const status = powerStatus?.powSta;
  if (!serialNumber || !battery || batterySampleAt === undefined || !Number.isSafeInteger(batterySampleAt)
    || !battery.capacityMwh || !capacity.safeParse(battery.capacityMwh).success
    || !voltage.safeParse(battery.voltageMv).success || !Number.isInteger(battery.currentMa)
    || (status !== 1 && status !== 2)) return;
  return {
    serial: serialNumber,
    capacity: battery.capacityMwh,
    voltageMv: battery.voltageMv,
    currentMa: battery.currentMa,
    charging: status === 1,
    now: batterySampleAt,
  };
}

export function sampleDevice(data: DeviceLearnData, sample: Sample, continuous: boolean): DeviceLearnData {
  if (data.state === 'paused') return data;
  const { voltageMv: mv, charging, now } = sample;
  const current = Math.abs(sample.currentMa);
  const seconds = (now - data.lastTickTs) / 1000;
  if (continuous && seconds <= 0) return data;
  const next: DeviceLearnData = {
    ...data, lastTickTs: now, lastDeltaMwh: 0, pendingFromMv: 0, pendingMwh: 0,
    pendingIsCharging: charging, direction: 0, state: 'tracking',
  };
  if (!continuous || seconds > 60 || !charging) next.chargeStart = data.chargeTransitions.length;
  if (current < 10) return next;
  const full = charging && mv >= 4100 && current < 500;
  if (full) {
    if (!data.full && data.state === 'tracking' && data.pendingFromMv && data.pendingIsCharging && continuous && seconds <= 60) {
      const charged = data.chargeTransitions.slice(data.chargeStart).reduce((sum, t) => sum + t.mwh, 0);
      if (charged > 0 && data.dischargeTransitions.length) {
        const curve = buildCumulativeCurve(data.dischargeTransitions, data.configuredCapacityMwh);
        const ratio = curve.at(-1)!.remainingMwh / charged;
        if (ratio >= 0.5 && ratio <= 1) next.chargeEfficiency = data.chargeEfficiency * 0.75 + ratio * 0.25;
      }
      next.cycleCount++;
      next.chargeStart = data.chargeTransitions.length;
    }
    next.full = true;
    return next;
  }
  next.full = false;
  next.pendingFromMv = mv;
  if (!continuous || seconds > 60 || !data.pendingFromMv) return next;
  const delta = mv * current * seconds / 3_600_000;
  next.lastDeltaMwh = charging ? delta : -delta;
  const fromMv = data.pendingFromMv;
  const key = data.pendingIsCharging ? 'chargeTransitions' : 'dischargeTransitions';
  if (charging !== data.pendingIsCharging) {
    if (fromMv !== mv && data.pendingMwh > 0) {
      next[key] = [...data[key], { fromMv, toMv: mv, mwh: data.pendingMwh }];
    }
    next.pendingMwh = delta;
    return next;
  }
  if (mv === fromMv) {
    next.direction = data.direction;
    next.pendingMwh = data.pendingMwh + delta;
    return next;
  }
  next.direction = mv > fromMv ? 1 : -1;
  if (data.direction && next.direction !== data.direction) {
    next.pendingMwh = delta;
    return next;
  }
  next[key] = [...data[key], { fromMv, toMv: mv, mwh: data.pendingMwh + delta }];
  return next;
}
