import type { PowReg } from './commands.js';
import { integer } from './capabilities.js';

export interface BatteryInfo {
  voltageMv: number;
  /** 原始有符号电流。充放电方向使用设备报告的 powSta。 */
  currentMa: number;
  capacityMwh?: number;
  chgMwh?: number;
  dchgMwh?: number;
  rcapMwh?: number;
  tempC?: number;
  chgTimeS?: number;
  dchgTimeS?: number;
}

export interface PowerStatus {
  vbusVmV: number;
  vbusCurMa: number;
  vbusConnected: boolean;
  powC: number;
  powSta: number;
  powCOut?: boolean;
  powCIn?: boolean;
  powCHi?: boolean;
}

export interface MotorInfo {
  currentMa: number;
  block?: boolean;
  voltageMv?: number;
}

export const REGISTER_OFFSETS = {
  '1A': 6, '1C': 7, '1D': 8, '1E': 9, '2A': 13, '2B': 14, '2C': 15,
} as const satisfies Record<PowReg, number>;

export interface PowerConfigRegs {
  /** 原始首字节，含义依固件而定。 */
  powLevel: number;
  powVer: number;
  powSink: number;
  powSrc: number;
  powCoreTemp: number;
  pow1A: number;
  pow1C: number;
  pow1D: number;
  pow1E: number;
  pow2A: number;
  pow2B: number;
  pow2C: number;
}

function requireBytes(view: DataView, min: number, field: string) {
  if (view.byteLength < min) throw new RangeError(field + '数据不足，需要至少 ' + min + ' 字节');
}

export function parseBatteryInfo(dv: DataView): BatteryInfo {
  requireBytes(dv, 4, '电池');
  const battery: BatteryInfo = { voltageMv: dv.getUint16(0), currentMa: dv.getInt16(2) };
  if (dv.byteLength >= 8) battery.capacityMwh = dv.getUint32(4);
  if (dv.byteLength >= 12) battery.chgMwh = dv.getUint32(8);
  if (dv.byteLength >= 16) battery.dchgMwh = dv.getUint32(12);
  if (dv.byteLength >= 20) battery.rcapMwh = dv.getUint32(16);
  if (dv.byteLength >= 22) battery.tempC = dv.getInt16(20);
  if (dv.byteLength >= 26) battery.chgTimeS = dv.getUint32(22);
  if (dv.byteLength >= 30) battery.dchgTimeS = dv.getUint32(26);
  return battery;
}

export function parsePowerStatus(dv: DataView): PowerStatus {
  requireBytes(dv, 8, '电源状态');
  const current = dv.getInt16(4);
  const enabled = (offset: number) => {
    if (dv.byteLength <= offset || dv.getUint8(offset) > 1) return undefined;
    return dv.getUint8(offset) === 0;
  };
  return {
    vbusVmV: dv.getUint32(0), vbusCurMa: current === 0x7fff ? 0 : current,
    vbusConnected: current !== 0x7fff, powC: dv.getUint8(6), powSta: dv.getUint8(7),
    powCOut: enabled(8), powCIn: enabled(9), powCHi: enabled(10),
  };
}

export function parseMotorInfo(dv: DataView, isCompat = false): MotorInfo {
  requireBytes(dv, 2, '电机');
  const currentMa = dv.getUint16(0);
  if (isCompat || dv.byteLength === 2) return { currentMa };
  requireBytes(dv, 5, '电机');
  const voltage = dv.getUint16(dv.byteLength - 2);
  return {
    currentMa, block: (dv.getUint8(2) & 0xf7) === 1,
    voltageMv: voltage > 20000 ? undefined : voltage,
  };
}

export function readRegister(dv: DataView, reg: PowReg): number {
  requireBytes(dv, 16, '电源配置');
  const offset = REGISTER_OFFSETS[reg];
  if (!Number.isInteger(offset)) throw new Error('未知电源寄存器');
  return dv.getUint8(offset);
}

export function parsePowerConfig(dv: DataView): PowerConfigRegs {
  requireBytes(dv, 16, '电源配置');
  return {
    powLevel: dv.getUint8(0), powVer: dv.getUint8(1),
    powSink: dv.getUint8(2), powSrc: dv.getUint8(3), powCoreTemp: dv.getInt16(4),
    pow1A: readRegister(dv, '1A'), pow1C: readRegister(dv, '1C'),
    pow1D: readRegister(dv, '1D'), pow1E: readRegister(dv, '1E'),
    pow2A: readRegister(dv, '2A'), pow2B: readRegister(dv, '2B'), pow2C: readRegister(dv, '2C'),
  };
}

export function parseTurboTime(view: DataView): number {
  if (view.byteLength === 1) return integer(view.getUint8(0), 0, 199, 'Turbo 时间');
  if (view.byteLength === 2) return integer(view.getUint16(0), 0, 600, 'Turbo 时间');
  throw new RangeError('Turbo 时间长度异常');
}

export function parseBleSn(view: DataView) {
  const value = new TextDecoder().decode(view).split('\0', 1)[0];
  const match = /(?:^|[,\s])BLE_SN=?([01])(?=[,\s]|$)/.exec(value);
  if (!match) throw new Error('设备未返回序列号显示设置');
  return match[1] === '1';
}
