import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { BleManager, DeviceSession, GattScheduler, WriteQueue } from '../src/index.js';

const readManifest = () => readFile(new URL('../package.json', import.meta.url), 'utf8');

describe('设备操作队列', () => {
  it('进行中的读取完成后，写入优先，同类任务按发起顺序执行', async () => {
    const queue = new GattScheduler();
    const writer = new WriteQueue();
    writer.bindScheduler(queue);
    const order: string[] = [];
    const read = (id: string) => async () => {
      const file = await readManifest();
      order.push(id);
      return JSON.parse(file).name;
    };
    const jobs = [
      queue.enqueuePoll(read('进行中')), queue.enqueuePoll(read('轮询')),
      queue.enqueueRead(read('显式读取')), writer.enqueue(read('第一次写入')),
      writer.enqueue(read('第二次写入')),
    ];
    expect(queue.getStats()).toMatchObject({ write: 2, read: 1, poll: 1, current: 'poll' });
    expect(await Promise.all(jobs)).toEqual(Array(5).fill('@gggxbbb/w96p-ble-sdk'));
    expect(order).toEqual(['进行中', '第一次写入', '第二次写入', '显式读取', '轮询']);
  });

  it('关闭时所有等待任务和执行中任务均被拒绝，旧队列不能重新使用', async () => {
    const queue = new GattScheduler();
    const writer = new WriteQueue();
    writer.bindScheduler(queue);
    const tasks = [
      queue.enqueuePoll(readManifest), writer.enqueue(readManifest),
      queue.enqueueRead(readManifest), queue.enqueuePoll(readManifest),
    ];
    queue.destroy();
    const results = await Promise.allSettled(tasks);
    for (const result of results) expect(result).toMatchObject({ status: 'rejected' });
    await expect(writer.enqueue(readManifest)).rejects.toThrow('已取消');
    expect(queue.getStats()).toEqual({ active: false, current: 'idle', write: 0, read: 0, poll: 0 });
  });

  it('设备读取任务失败时向调用方抛出原始错误，后续读取可以继续', async () => {
    const queue = new GattScheduler();
    await expect(queue.enqueueRead(() => readFile(new URL('./missing-data.bin', import.meta.url)))).rejects.toMatchObject({ code: 'ENOENT' });
    await expect(queue.enqueueRead(readManifest)).resolves.toContain('@gggxbbb/w96p-ble-sdk');
  });
});

describe('未连接状态', () => {
  it('取消连接后可立即复用会话，前一次的结果不会更新当前状态', async () => {
    const session = new DeviceSession();
    const manager = new BleManager();
    const states: string[] = [];
    session.onState(value => states.push(value.state));
    const first = session.connect(manager);
    session.disconnect();
    const second = session.connect(manager);
    await Promise.all([
      expect(first).rejects.toThrow('连接已取消'),
      expect(second).rejects.toThrow('网页蓝牙'),
    ]);
    expect(states).toEqual(['connecting', 'idle', 'connecting', 'error']);
    expect(session.snapshot).toEqual({});
  });

  it('Node 环境缺少网页蓝牙时允许再次发起连接，快照保持为空', async () => {
    const session = new DeviceSession();
    const manager = new BleManager();
    for (let attempt = 0; attempt < 2; attempt++) {
      await expect(session.connect(manager)).rejects.toThrow('网页蓝牙');
      expect(session.sessionState.state).toBe('error');
      expect(session.snapshot).toEqual({});
      expect(() => session.requireManager()).toThrow('未连接');
    }
    session.disconnect();
    expect(session.sessionState.state).toBe('idle');
  });

  it('读取和写入都必须返回失败', async () => {
    const ble = new BleManager();
    for (const operation of [
      () => ble.writeTurbo(true), () => ble.writePowSwitch('1C', 4, true, true),
      () => ble.writeTimer(30), () => ble.writeFanSpeed(50), () => ble.readBleSn(),
      () => ble.readTurboTime(), () => ble.readNatureCurve(),
    ]) await expect(operation()).rejects.toThrow('未连接');
    await expect(ble.writePowRegister('1C', 0)).rejects.toThrow('仅支持读取');
    await expect(new WriteQueue().writeRegisterBit('1C', 4, false)).rejects.toThrow('仅支持读取');
  });
});
