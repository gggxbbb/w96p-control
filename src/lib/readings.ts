import type { BleSnapshot } from '@gggxbbb/w96p-ble-sdk';
import { voltageToSoc } from '../battery/reference';

export function fanMode({ turboOn, natureWindOn, fanSpeed, gear, speedCalib }: BleSnapshot) {
  if (turboOn) return { label: 'Turbo', running: true };
  if (natureWindOn) return { label: '自然风', running: true };
  if (fanSpeed === undefined) return { label: '等待读数', running: undefined };
  if (fanSpeed === 0) return { label: '已关机', running: false, level: 0 };
  if (gear) return { label: gear + ' 档', level: gear, running: true };
  const index = speedCalib?.indexOf(fanSpeed);
  if (gear === undefined && index !== undefined && index >= 0 && speedCalib?.lastIndexOf(fanSpeed) === index) {
    return { label: '约 ' + (index + 1) + ' 档', level: index + 1, running: true };
  }
  return { label: '无级调速', running: true };
}

export function powerReadings({ battery, powerStatus, motor }: BleSnapshot) {
  const voltage = battery?.voltageMv;
  const capacity = battery?.capacityMwh;
  const pct = voltage && voltage >= 2000 && voltage <= 5000 ? voltageToSoc(voltage) : undefined;
  const batteryMw = battery ? Math.abs(battery.currentMa) * battery.voltageMv / 1000 : undefined;
  const motorVoltage = motor?.voltageMv ?? voltage;
  const reported = capacity && battery?.rcapMwh !== undefined && battery.rcapMwh <= capacity ? battery.rcapMwh : undefined;
  const estimated = pct !== undefined && capacity ? capacity * pct / 100 : undefined;
  return {
    batteryMw, pct, estimated, reported,
    reportedPct: capacity && reported !== undefined ? Math.round(100 * reported / capacity) : undefined,
    motorEstimated: motor?.voltageMv === undefined,
    motorMw: motor && motorVoltage !== undefined ? motor.currentMa * motorVoltage / 1000 : undefined,
    vbusMw: powerStatus?.vbusConnected ? powerStatus.vbusVmV * powerStatus.vbusCurMa / 1000 : undefined,
    eta: (mwh?: number) => {
      if (powerStatus?.powSta !== 2 || !batteryMw || !battery || Math.abs(battery.currentMa) < 10 ||
        pct === undefined || !capacity || mwh === undefined || mwh < 0) return;
      return Math.round(mwh / batteryMw * 60);
    },
  };
}

export function duration(minutes?: number) {
  if (minutes === undefined) return '—';
  if (minutes < 60) return minutes + ' 分钟';
  return Math.floor(minutes / 60) + ' 小时 ' + minutes % 60 + ' 分';
}
