import { expect, it } from 'vitest';
import { CHARS, SERVICES, defaultSpeeds } from '@gggxbbb/w96p-ble-sdk';
import json from '../../docs/w96p-gatt.json';
import xml from '../../docs/w96p-gatt.xml?raw';
import { fanMode, powerReadings } from './readings';

it('两份 GATT 定义与 SDK 的服务和特征一致', () => {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  expect(doc.querySelector('parsererror')).toBeNull();
  for (const [tag, sdk, definitions] of [
    ['service', SERVICES, json.uuid128bitServiceDefinitions],
    ['characteristic', CHARS, json.uuid128bitCharacteristicDefinitions],
  ] as const) {
    const ids = Object.values(sdk).sort();
    const elements = Array.from(doc.querySelectorAll(tag));
    expect(elements.map(item => item.getAttribute('uuid')).sort()).toEqual(ids);
    expect(Object.keys(definitions).sort()).toEqual(ids.map(id => id.replaceAll('-', '')));
  }
  for (const char of doc.querySelectorAll('characteristic')) {
    expect(char.parentElement?.getAttribute('uuid')?.slice(0, 7)).toBe(char.getAttribute('uuid')?.slice(0, 7));
  }
  expect(doc.querySelector('[uuid="' + CHARS.SHUTDOWN_DELAY + '"] value')?.textContent).toHaveLength(4);
});

it('优先使用设备档位，只有唯一匹配校准值时才估计档位', () => {
  const calibrated = { fanSpeed: 50, speedCalib: [...defaultSpeeds(true)] as [number, number, number, number] };
  expect(fanMode({}).running).toBeUndefined();
  expect(fanMode(calibrated).label).toBe('约 2 档');
  expect(fanMode({ ...calibrated, gear: 3 }).label).toBe('3 档');
  expect(fanMode({ ...calibrated, speedCalib: [50, 50, 70, 100] }).level).toBeUndefined();
  expect(fanMode({ ...calibrated, turboOn: true }).label).toBe('Turbo');
  expect(fanMode({ natureWindOn: true, fanSpeed: 0 }).running).toBe(true);
});

it('设备电量按剩余容量计算，兼容模式电机使用电池电压估算功率', () => {
  const battery = { voltageMv: 4000, currentMa: -1000, capacityMwh: 18000, rcapMwh: 9000 };
  const powerStatus = { vbusVmV: 0, vbusCurMa: 0, vbusConnected: false, powC: 0, powSta: 2 };
  const motor = { currentMa: 200 };
  const readings = powerReadings({ battery, powerStatus, motor });
  expect(readings).toMatchObject({ motorEstimated: true, motorMw: 800, reportedPct: 50 });
  expect(readings.eta(readings.reported)).toBe(135);
  expect(readings.vbusMw).toBeUndefined();
  expect(powerReadings({ battery, motor: { ...motor, voltageMv: 5000 } })).toMatchObject({ motorMw: 1000, motorEstimated: false });
  expect(powerReadings({ battery: { ...battery, rcapMwh: 18001 } }).reported).toBeUndefined();
  expect(powerReadings({ battery, powerStatus: { ...powerStatus, powSta: 1 } }).eta(9000)).toBeUndefined();
});
