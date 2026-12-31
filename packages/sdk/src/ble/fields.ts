import { CURVE_LENGTH, integer, speedBytes } from './capabilities.js';
import { CHARS } from './uuids.js';
import {
  parseBatteryInfo, parseBleSn, parseMotorInfo, parsePowerConfig, parsePowerStatus, parseTurboTime,
} from './parsers.js';
import type { BleSnapshot } from './types.js';

const flag = (v: DataView) => integer(v.getUint8(0), 0, 1, '开关值') as 0 | 1;
const seconds = (v: DataView) => v.getUint16(0);
const speeds = (v: DataView, count: number) => Array.from(
  speedBytes(Array.from(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)), count),
);

type FieldMap = {
  [K in keyof BleSnapshot]?: { uuid: string; decode(view: DataView): NonNullable<BleSnapshot[K]> };
};

/** 轮询、显式读取和写入回读共用字段定义。 */
export const fields = {
  fanSpeed: { uuid: CHARS.FAN_SPEED, decode: v => integer(v.getUint8(0), 0, 100, '风速') },
  gear: { uuid: CHARS.POWER, decode: v => integer(v.getUint8(0), 0, 4, '档位') as 0 | 1 | 2 | 3 | 4 },
  natureWindOn: { uuid: CHARS.NATURE_WIND, decode: v => flag(v) === 1 },
  timerRemainingSec: { uuid: CHARS.TIMER, decode: seconds },
  shutdownDelaySec: { uuid: CHARS.SHUTDOWN_DELAY, decode: seconds },
  gearDownMode: { uuid: CHARS.GEAR_DOWN_MODE, decode: flag },
  speedCalib: { uuid: CHARS.SPEED_CALIB, decode: v => speeds(v, 4) as [number, number, number, number] },
  natureCurve: { uuid: CHARS.NATURE_CURVE, decode: v => speeds(v, CURVE_LENGTH) },
  natureWindSum: { uuid: CHARS.NATURE_WIND_SUM, decode: v => v.getUint8(0) },
  natureWindTime: { uuid: CHARS.NATURE_WIND_TIME, decode: v => v.getUint32(0) },
  battery: { uuid: CHARS.BATTERY_INFO, decode: parseBatteryInfo },
  powerStatus: { uuid: CHARS.POWER_STATUS, decode: parsePowerStatus },
  powerConfig: { uuid: CHARS.POWER_CONFIG, decode: parsePowerConfig },
  motor: { uuid: CHARS.MOTOR_INFO, decode: parseMotorInfo },
  bleSnEnabled: { uuid: CHARS.BLE_NAME, decode: parseBleSn },
  turboOn: { uuid: CHARS.TURBO_MODE, decode: v => flag(v) === 1 },
  turboTimeSec: { uuid: CHARS.TURBO_TIME, decode: parseTurboTime },
  turboCountdownSec: { uuid: CHARS.TURBO_COUNTDOWN, decode: seconds },
  lightLevel: { uuid: CHARS.LIGHT_OFF, decode: v => integer(v.getUint8(0), 0, 4, '亮度') },
} satisfies FieldMap;

export type Field = keyof typeof fields;
export type Value<K extends Field> = NonNullable<BleSnapshot[K]>;
