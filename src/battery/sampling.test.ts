import { describe, expect, it } from 'vitest';
import { buildCumulativeCurve, estimateCharge } from './curve';
import { newDevice } from './records';
import { batterySample, sampleDevice } from './sampling';

const cap = 18000;
const start = () => sampleDevice(newDevice(cap), {
  voltageMv: 3700, charging: false, currentMa: 1000, now: 1000,
}, false);

function track(points: number[], charging = false) {
  return points.reduce((data, voltageMv, i) => sampleDevice(data, {
    voltageMv, currentMa: 1000, charging, now: 2000 + i * 1000,
  }, true), start());
}

describe('电池采样', () => {
  it('首次采样只建立计时起点，同一电压累积能量', () => {
    expect(start().pendingFromMv).toBe(3700);
    expect(start().dischargeTransitions).toHaveLength(0);
    const data = track([3700, 3700]);
    expect(data.pendingMwh).toBeCloseTo(7.4 / 3.6);
    expect(data.dischargeTransitions).toHaveLength(0);
  });

  it('逐毫伏和跨区间的放电记录保留实际起止电压', () => {
    const data = track([3699, 3696]);
    expect(data.dischargeTransitions).toMatchObject([
      { fromMv: 3700, toMv: 3699 }, { fromMv: 3699, toMv: 3696 },
    ]);
    expect(data.dischargeTransitions[0].mwh).toBeCloseTo(3699 / 3600);
  });

  it('电压方向反转时重新开始积分', () => {
    const data = track([3699, 3701, 3702]);
    expect(data.dischargeTransitions).toMatchObject([
      { fromMv: 3700, toMv: 3699 }, { fromMv: 3701, toMv: 3702 },
    ]);
  });

  it('同一电压切换到充电时，之后的能量归入充电记录', () => {
    const data = track([3700, 3701], true);
    expect(data.chargeTransitions).toMatchObject([{ fromMv: 3700, toMv: 3701 }]);
    expect(data.dischargeTransitions).toHaveLength(0);
  });

  it('跨电压切换方向时，结算前一方向的累计能量', () => {
    const data = sampleDevice(track([3700]), { voltageMv: 3701, currentMa: 500, charging: true, now: 3000 }, true);
    expect(data.dischargeTransitions[0].mwh).toBeCloseTo(3700 / 3600);
    expect(data.pendingIsCharging).toBe(true);
  });

  it('充电进入满电只计数一次，保留充电历史', () => {
    const data = track([3800, 3990, 4100], true);
    const full = { voltageMv: 4170, currentMa: 100, charging: true, now: 5000 };
    const first = sampleDevice(data, full, true);
    const second = sampleDevice(first, { ...full, now: 6000 }, true);
    expect(second.cycleCount).toBe(1);
    expect(second.chargeTransitions).toEqual(data.chargeTransitions);
    expect(sampleDevice(newDevice(cap), full, false).cycleCount).toBe(0);
  });

  it('重复时间、长间隔和断开重连无法累加电量', () => {
    const point = { voltageMv: 3699, currentMa: 500, charging: false, now: 1000 };
    const data = start();
    expect(sampleDevice(data, point, true)).toBe(data);
    expect(sampleDevice(data, { ...point, now: 62000 }, true).lastDeltaMwh).toBe(0);
    expect(sampleDevice(data, { ...point, now: 1500 }, false).lastDeltaMwh).toBe(0);
  });

  it('重连和空闲读数隔离充电区间，微小电流后首次满电读数不计次数', () => {
    const previous = track([3800, 3900, 4010], true);
    const point = { voltageMv: 4100, currentMa: 0, charging: true, now: 5000 };
    const idle = sampleDevice(previous, point, false);
    expect(idle.chargeStart).toBe(previous.chargeTransitions.length);
    expect(sampleDevice(idle, { ...point, currentMa: 50, now: 6000 }, true).cycleCount).toBe(0);
  });

  it('缺少容量、方向、时间或设备序列号时停止采样', () => {
    const battery = { voltageMv: 3980, currentMa: -650, capacityMwh: cap };
    const powerStatus = { vbusVmV: 0, vbusCurMa: 0, vbusConnected: false, powC: 0, powSta: 2 };
    const data = { battery, powerStatus, batterySampleAt: 1000, serialNumber: '1234' };
    expect(batterySample(data)?.charging).toBe(false);
    expect(batterySample({ ...data, battery: { ...battery, capacityMwh: 0 } })).toBeUndefined();
    expect(batterySample({ ...data, powerStatus: { ...powerStatus, powSta: 0 } })).toBeUndefined();
    expect(batterySample({ ...data, batterySampleAt: undefined })).toBeUndefined();
    expect(batterySample({ ...data, serialNumber: undefined })).toBeUndefined();
  });

  it('参考曲线和实测曲线共用电压区间，覆盖率扣除未测量部分', () => {
    const curve = buildCumulativeCurve([], cap);
    expect(curve[0].remainingMwh).toBe(0);
    expect(curve.at(-1)!.remainingMwh).toBeCloseTo(cap);
    expect(estimateCharge([], cap, 3400)).toBeUndefined();
    const points = [{ fromMv: 3700, toMv: 3698, mwh: 10 }, { fromMv: 3699, toMv: 3698, mwh: 3 }];
    const measured = buildCumulativeCurve(points, cap);
    expect(measured[700].remainingMwh - measured[698].remainingMwh).toBeCloseTo(9);
    expect(estimateCharge(points, cap, 3700)?.coverage).toBeCloseTo(200 / 1175);
  });
});
