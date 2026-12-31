import { expect, it } from 'vitest';
import {
  BlePackageProtocol, describePowerRegisters, getFeatures, parseBatteryInfo, parseMotorInfo,
  parsePowerConfig, parsePowerStatus, parseSnLittleEndian, parseVersion,
} from '../src/index.js';
import { parseBleSn, parseTurboTime, readRegister, REGISTER_OFFSETS } from '../src/ble/parsers.js';
import { registerValue } from '../src/ble/writer.js';
import { calibrationBytes, capacityMwh, secondsBytes, speedBytes, sleepDelay } from '../src/ble/capabilities.js';
import { confirmValue } from '../src/ble/controls.js';
import { fields } from '../src/ble/fields.js';
import type { PowReg } from '../src/ble/commands.js';

it('七处寄存器都从视图内的正确位置读取，单比特和多选字段保留其他位', () => {
  const bytes = Uint8Array.of(0xff, 75, 1, 2, 3, 0, 42, 0x1c, 0x20, 0x08, 0x02, 0, 0, 0, 0x40, 0x10, 0x04, 0xfe);
  const view = new DataView(bytes.buffer, 1, 16);
  const config = parsePowerConfig(view);
  const registers = describePowerRegisters(config);
  expect(registers.map(r => r.byte)).toEqual([28, 32, 8, 2, 64, 16, 4]);
  const labels = Object.fromEntries(registers.flatMap(r => r.fields.map(f => [f.key, f.value])));
  expect(Object.keys(labels)).toHaveLength(23);
  expect(labels).toMatchObject({
    pd_sink: '开启', pd_src: '关闭', pd_rebroadcast: '开启', '2a_bit6': 'PD2.0',
    '2c_5v': '3.0A', '2c_9v': '2.2A', '2c_12v': '1.5A',
  });
  expect(config).toMatchObject({ powLevel: 75, pow1A: 28, pow1C: 32, pow1D: 8, pow1E: 2, pow2A: 64, pow2B: 16, pow2C: 4 });
  for (const key of Object.keys(REGISTER_OFFSETS) as PowReg[]) {
    expect(readRegister(view, key)).toBe(config[`pow${key}`]);
  }
  expect(registerValue(view, '1C', 4, 1, 1)).toBe(0x30);
  expect(registerValue(view, '2C', 4, 2, 3)).toBe(0x34);
  expect(registerValue(view, '2C', 2, 2, 0)).toBe(0);
  expect(() => registerValue(view, '2C', 7, 2, 1)).toThrow();
  expect(() => registerValue(view, '2C', 2, 2, 4)).toThrow();
  expect(() => parsePowerConfig(new DataView(bytes.buffer, 1, 15))).toThrow();
});

it('设备信息分包跨通知传输，按响应类型区分版本和无符号序列号', () => {
  const protocol = new BlePackageProtocol();
  const version = protocol.pack(Uint8Array.of(4, 18));
  const serial = protocol.pack(Uint8Array.of(10, 0x78, 0x56, 0x34, 0xf2));
  expect(protocol.onReceive(version.subarray(0, 3))).toEqual([]);
  const replies = protocol.onReceive(Uint8Array.of(...version.subarray(3), ...serial));
  expect(replies).toHaveLength(2);
  expect(parseVersion(replies[0])).toBe('1.8');
  expect(parseSnLittleEndian(replies[1])).toBe(0xf2345678);
  expect(parseVersion(replies[1])).toBe('unknown');
  expect(parseSnLittleEndian(replies[0])).toBe(-1);
});

it('短读数保留可用字段，区分缺失、零值和未接入', () => {
  const data = Uint8Array.of(0x0e, 0x74, 0xff, 0x9c, 0x7f, 0xff, 0, 2);
  expect(parseBatteryInfo(new DataView(data.buffer, 0, 4))).toEqual({ voltageMv: 3700, currentMa: -100 });
  expect(parsePowerStatus(new DataView(data.buffer))).toMatchObject({ vbusConnected: false, powSta: 2, powCOut: undefined });
  expect(parseMotorInfo(new DataView(data.buffer, 0, 2))).toEqual({ currentMa: 3700 });
  expect(() => parsePowerStatus(new DataView(data.buffer, 0, 7))).toThrow();
  expect(() => parseBatteryInfo(new DataView(data.buffer, 0, 3))).toThrow();
  expect(parseSnLittleEndian(Uint8Array.of(10, 0, 0, 0, 0x80))).toBe(2147483648);
});

it('未知固件和兼容模式均遵循版本能力表', () => {
  expect(getFeatures(null, true).has('bleSn')).toBe(false);
  expect(getFeatures('unknown').has('turbo')).toBe(false);
  expect(getFeatures('1.3').has('bleName')).toBe(true);
  expect(getFeatures('1.5', true).has('bleName')).toBe(false);
  expect(getFeatures('1.7', true).has('bleSn')).toBe(true);
  expect(getFeatures('1.8').has('turbo2Byte')).toBe(true);
});

it('定时秒数、Turbo 两种宽度与 BLE_SN 使用特征的有效范围', () => {
  expect([0, 1, 9, 10, 65535].map(sleepDelay)).toEqual([0, 10, 10, 10, 65535]);
  expect(() => sleepDelay(-1)).toThrow();
  expect(Array.from(secondsBytes(65535))).toEqual([255, 255]);
  expect(() => secondsBytes(65536)).toThrow();
  expect(() => secondsBytes(0.1)).toThrow();
  expect(parseTurboTime(new DataView(secondsBytes(199, 199).buffer))).toBe(199);
  expect(parseTurboTime(new DataView(secondsBytes(600, 600).buffer))).toBe(600);
  expect(() => secondsBytes(200, 199)).toThrow();
  const text = new TextEncoder().encode('BLE_SN=1,BLE_SN=0,');
  expect(parseBleSn(new DataView(text.buffer, 9, 9))).toBe(false);
  expect(parseBleSn(new DataView(new TextEncoder().encode('BLE_SN=1\0').buffer))).toBe(true);
  expect(() => parseBleSn(new DataView(text.buffer, 0, 3))).toThrow();
});

it('曲线验证覆盖所有 128 个点，拒绝越界、非整数和回读不一致', () => {
  const points = Array.from({ length: 128 }, (_, i) => i % 101);
  expect(fields.natureCurve.decode(new DataView(speedBytes(points, 128).buffer))).toEqual(points);
  expect(() => speedBytes(points.slice(1), 128)).toThrow();
  expect(() => speedBytes([0, 20, 50, 101], 4)).toThrow();
  expect(() => speedBytes([0, 20, 50.5, 90], 4)).toThrow();
  expect(Array.from(calibrationBytes([10, 35, 35, 100]))).toEqual([10, 35, 35, 100]);
  expect(() => calibrationBytes([35, 10, 70, 100])).toThrow('从低到高');
  expect(() => confirmValue(points.with(127, 100), points, '曲线')).toThrow('回读');
});

it('标称容量和电压按 mWh 取整，拒绝非正数、非有限数和无效范围', () => {
  expect(capacityMwh(5000, 3.6)).toBe(18000);
  expect(capacityMwh(5801, 3.7)).toBe(21464);
  expect(() => capacityMwh(5000, 0)).toThrow('标称电压');
  expect(() => capacityMwh(0, 3.7)).toThrow('标称容量');
  expect(() => capacityMwh(1, 0.1)).toThrow('标称能量');
  expect(() => capacityMwh(5000, Infinity)).toThrow('标称电压');
  expect(() => capacityMwh(100001, 3.7)).toThrow('标称容量');
});
