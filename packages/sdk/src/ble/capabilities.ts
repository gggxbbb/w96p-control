import { getFeatures } from './features.js';
import type { GattCharacteristic } from './transport.js';
import { CHARS } from './uuids.js';

type CharacteristicMap = ReadonlyMap<string, GattCharacteristic>;

/** 由实际特征属性和固件版本共同决定。所有界面共用该清单。 */
export function capabilitiesFor(chars: CharacteristicMap, version?: string, turboBytes?: number) {
  const read = (uuid: string) => !!chars.get(uuid)?.properties.read;
  const write = (uuid: string) => {
    const p = chars.get(uuid)?.properties;
    return !!(p?.write || p?.writeWithoutResponse);
  };
  const both = (uuid: string) => read(uuid) && write(uuid);
  const features = getFeatures(version ?? null);
  const turboTime = both(CHARS.TURBO_TIME) && features.has('turboTime');
  const width = features.has('turbo2Byte') ? 2 : 1;
  return {
    gear: write(CHARS.POWER),
    speed: both(CHARS.FAN_SPEED),
    timer: both(CHARS.TIMER),
    nature: both(CHARS.NATURE_WIND),
    shutdown: both(CHARS.SHUTDOWN_DELAY),
    gearDown: both(CHARS.GEAR_DOWN_MODE),
    calibration: both(CHARS.SPEED_CALIB),
    readCurve: read(CHARS.NATURE_CURVE),
    writeCurve: both(CHARS.NATURE_CURVE),
    saveCurve: both(CHARS.NATURE_CURVE) && write(CHARS.NATURE_WIND_CTRL),
    turbo: features.has('turbo') && write(CHARS.TURBO_MODE),
    readTurbo: features.has('turboReadable') && read(CHARS.TURBO_MODE),
    turboTimeMax: turboTime && width === turboBytes ? (width === 2 ? 600 : 199) : 0,
    light: features.has('lightOff') && write(CHARS.LIGHT_OFF),
    bleName: features.has('bleName') && write(CHARS.BLE_NAME),
    bleSn: features.has('bleSn') && both(CHARS.BLE_NAME),
    battery: both(CHARS.BATTERY_INFO),
    power: both(CHARS.POWER_STATUS),
    registers: read(CHARS.POWER_CONFIG),
  };
}

export type DeviceCapabilities = ReturnType<typeof capabilitiesFor>;

export const MAX_TIMER_SECONDS = 65535;
export const CURVE_LENGTH = 128;
export const REGISTER_LOCK = '当前固件的电源寄存器写入格式尚未确认，仅支持读取';

export function integer(value: number, min: number, max: number, label: string): number {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new RangeError(label + '必须是 ' + min + ' 至 ' + max + ' 的整数');
  }
  return value;
}

export function speedBytes(values: readonly number[], count: number) {
  if (values.length !== count) throw new RangeError('风速数据必须包含 ' + count + ' 个值');
  return Uint8Array.from(values, value => integer(value, 0, 100, '风速'));
}

export function calibrationBytes(values: readonly number[]) {
  const bytes = speedBytes(values, 4);
  if (bytes.some((value, i) => i > 0 && value < bytes[i - 1])) {
    throw new RangeError('各档风速必须按从低到高排列');
  }
  return bytes;
}

export function capacityMwh(mah: number, voltage: number) {
  integer(mah, 1, 100000, '标称容量');
  if (!Number.isFinite(voltage) || voltage <= 0 || voltage > 30) throw new RangeError('标称电压超出范围');
  return integer(Math.round(mah * voltage), 1, 3_000_000, '标称能量');
}

export function secondsBytes(seconds: number, max = MAX_TIMER_SECONDS): Uint8Array {
  integer(seconds, 0, max, '秒数');
  return max <= 255 ? Uint8Array.of(seconds) : Uint8Array.of(seconds >>> 8, seconds & 255);
}

/** 蓝牙休眠允许 0 表示永不休眠，非零延时最少 10 秒。 */
export function sleepDelay(seconds: number) {
  integer(seconds, 0, MAX_TIMER_SECONDS, '蓝牙休眠时间');
  return seconds === 0 ? 0 : Math.max(10, seconds);
}
