import type { BleMetricsCollector } from './metrics.js';

const priorities = ['write', 'read', 'poll'] as const;
type Priority = typeof priorities[number];
type GattTask<T> = () => Promise<T>;

export interface SchedulerStats {
  write: number;
  read: number;
  poll: number;
  active: boolean;
  current: 'idle' | Priority;
}

interface Job {
  run(): Promise<void>;
  reject(reason: Error): void;
}

/** 一个调度器只服务一次连接。销毁时所有调用均会结束。 */
export class GattScheduler {
  private readonly queues: Record<Priority, Job[]> = { write: [], read: [], poll: [] };
  private readonly metrics?: BleMetricsCollector;
  private current: SchedulerStats['current'] = 'idle';
  private active?: Job;
  private closed?: Error;

  constructor(_label = 'BLE', metrics?: BleMetricsCollector) {
    this.metrics = metrics;
  }

  get pendingPollReads(): number { return this.queues.poll.length; }

  getStats(): SchedulerStats {
    return {
      write: this.queues.write.length,
      read: this.queues.read.length,
      poll: this.queues.poll.length,
      active: !!this.active,
      current: this.current,
    };
  }

  enqueueWrite<T>(task: GattTask<T>) { return this.enqueue('write', task); }
  enqueueRead<T>(task: GattTask<T>) { return this.enqueue('read', task); }
  enqueuePoll<T>(task: GattTask<T>) { return this.enqueue('poll', task); }

  destroy(): void {
    if (this.closed) return;
    this.closed = new Error('设备连接已结束，操作已取消');
    this.active?.reject(this.closed);
    this.active = undefined;
    for (const key of priorities) {
      for (const job of this.queues[key].splice(0)) job.reject(this.closed);
    }
    this.setState('idle');
  }

  private enqueue<T>(key: Priority, task: GattTask<T>): Promise<T> {
    if (this.closed) return Promise.reject(this.closed);
    const { promise, resolve, reject } = Promise.withResolvers<T>();
    this.queues[key].push({
      reject,
      async run() {
        try { resolve(await task()); }
        catch (error) { reject(error); }
      },
    });
    if (!this.active) void this.drain();
    else this.snapshot();
    return promise;
  }

  private async drain(): Promise<void> {
    while (!this.closed) {
      const key = priorities.find(k => this.queues[k].length > 0);
      if (!key) {
        this.active = undefined;
        this.setState('idle');
        return;
      }
      const job = this.queues[key].shift()!;
      this.active = job;
      this.setState(key);
      if (!this.closed) await job.run();
    }
  }

  private setState(state: SchedulerStats['current']) {
    this.current = state;
    this.metrics?.setSchedulerState(state);
    this.snapshot();
  }

  private snapshot() {
    this.metrics?.recordSnapshot({ ts: performance.now(), ...this.getStats() });
  }
}
