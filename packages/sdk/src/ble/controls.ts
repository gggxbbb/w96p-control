import { calibrationBytes, CURVE_LENGTH, integer, secondsBytes, speedBytes } from './capabilities.js';
import { cmd, encodeCmd } from './commands.js';
import type { Command, DeviceLink } from './link.js';
import { CHARS } from './uuids.js';

export function confirmValue(actual: unknown, expected: unknown, label: string) {
  const equal = Array.isArray(expected)
    ? Array.isArray(actual) && actual.length === expected.length && expected.every((v, i) => actual[i] === v)
    : actual === expected;
  if (!equal) throw new Error(label + '回读与设置不一致，请检查设备状态');
}

const settle = () => new Promise<void>(resolve => setTimeout(resolve, 100));
const flag = (value: boolean) => Uint8Array.of(Number(value));

async function leaveTurbo(link: DeviceLink, io: Command) {
  if (!link.capabilities.turbo) return;
  if (link.capabilities.readTurbo && !(await io.read('turboOn'))) return;
  await io.write(CHARS.TURBO_MODE, flag(false));
  await settle();
  if (link.capabilities.readTurbo) confirmValue(await io.read('turboOn'), false, 'Turbo');
}

async function leaveNature(link: DeviceLink, io: Command) {
  if (!link.canRead('natureWindOn') || !(await io.read('natureWindOn'))) return;
  await io.write(CHARS.NATURE_WIND, flag(false));
  await settle();
  confirmValue(await io.read('natureWindOn'), false, '自然风');
}

async function startIfNeeded(link: DeviceLink, io: Command) {
  if (!link.capabilities.gear || await io.read('fanSpeed') !== 0) return;
  await io.write(CHARS.POWER, Uint8Array.of(1));
  await settle();
  if (link.canRead('gear')) confirmValue(await io.read('gear'), 1, '启动档位');
}

export async function setManual(link: DeviceLink, kind: 'gear' | 'speed', target: number) {
  integer(target, 0, kind === 'gear' ? 4 : 100, kind === 'gear' ? '档位' : '风速');
  await link.command(kind, async io => {
    await leaveTurbo(link, io);
    await leaveNature(link, io);
    if (kind === 'speed' && target > 0) await startIfNeeded(link, io);
    await io.write(kind === 'gear' ? CHARS.POWER : CHARS.FAN_SPEED, Uint8Array.of(target));
    await settle();
    const speed = await io.read('fanSpeed');
    if (link.canRead('gear')) {
      const gear = await io.read('gear');
      if (kind === 'gear') confirmValue(gear, target, '档位');
    }
    if (kind === 'speed' || target === 0) confirmValue(speed, target, '风速');
  });
}

export function setMode(link: DeviceLink, mode: 'nature' | 'turbo', enabled: boolean) {
  return link.command(mode, async io => {
    if (mode === 'nature') {
      if (enabled) await leaveTurbo(link, io);
      await io.write(CHARS.NATURE_WIND, flag(enabled));
      await settle();
      confirmValue(await io.read('natureWindOn'), enabled, '自然风');
    } else {
      if (enabled) {
        await leaveNature(link, io);
        await startIfNeeded(link, io);
      }
      await io.write(CHARS.TURBO_MODE, flag(enabled));
      await settle();
      if (link.capabilities.readTurbo) confirmValue(await io.read('turboOn'), enabled, 'Turbo');
    }
    await io.read('fanSpeed');
    if (link.canRead('gear')) await io.read('gear');
  });
}

export function setTimer(link: DeviceLink, seconds: number) {
  const data = secondsBytes(seconds);
  return link.command('timer', async io => {
    const start = performance.now();
    await io.write(CHARS.TIMER, data);
    const remaining = await io.read('timerRemainingSec');
    const elapsed = Math.ceil((performance.now() - start) / 1000);
    if (remaining > seconds || remaining < seconds - elapsed) {
      throw new Error('定时回读与设置不一致');
    }
  });
}

export function setSpeeds(link: DeviceLink, key: 'natureCurve' | 'speedCalib', values: number[]) {
  const curve = key === 'natureCurve';
  const bytes = curve ? speedBytes(values, CURVE_LENGTH) : calibrationBytes(values);
  return link.command(curve ? 'writeCurve' : 'calibration', async io => {
    await io.write(curve ? CHARS.NATURE_CURVE : CHARS.SPEED_CALIB, bytes);
    await settle();
    confirmValue(await io.read(key), Array.from(bytes), curve ? '自然风曲线' : '档位校准');
  });
}

export function setPort(link: DeviceLink, key: 'powCOut' | 'powCIn', enabled: boolean) {
  return link.command('power', async io => {
    if ((await io.read('powerStatus'))[key] === undefined) throw new Error('设备未提供此端口的开关状态');
    const value = key === 'powCOut' ? cmd.setPowCOut(enabled) : cmd.setPowCIn(enabled);
    await io.write(CHARS.POWER_STATUS, encodeCmd(value));
    await settle();
    confirmValue((await io.read('powerStatus'))[key], enabled, '端口状态');
  });
}
