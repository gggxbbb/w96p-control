import { GattScheduler } from '@gggxbbb/w96p-ble-sdk';
import { expect, it } from 'vitest';
import { useBleMetrics } from './bleMetrics';

it('调度器报告实际等待数，重置统计保留队列状态，结束会话清空队列显示', async () => {
  const metrics = useBleMetrics.getState();
  const queue = new GattScheduler('BLE', metrics);
  const file = new Blob(['自然风']);
  const tasks = [queue.enqueueRead(() => file.text()), queue.enqueuePoll(() => file.text())];
  metrics.reset();
  expect(useBleMetrics.getState()).toMatchObject({
    latest: { active: true, current: 'read', poll: 1 }, schedulerState: 'read',
  });
  expect(await Promise.all(tasks)).toEqual(['自然风', '自然风']);
  expect(useBleMetrics.getState().latest).toMatchObject({ active: false, current: 'idle', poll: 0 });
  queue.destroy();
  metrics.endSession();
  expect(useBleMetrics.getState()).toMatchObject({ latest: undefined, schedulerState: 'idle' });
});
