import { BlePackageProtocol } from '../dfu/packageProtocol.js';
import {
  CTRL_GET_SN, CTRL_GET_VERSION, CTRL_NG, DATA_SN, DATA_VERSION,
} from '../dfu/dfuProtocol.js';
import type { GattCharacteristic, GattCharacteristicValueChangedEvent } from './transport.js';
import type { GattScheduler } from './scheduler.js';
import { WriteQueue } from './writer.js';

/** FEE0 只允许查询信息。每个查询分别管理响应类型、通知和超时。 */
export class DeviceInfoChannel {
  private readonly protocol = new BlePackageProtocol(true);
  private readonly scheduler: GattScheduler;
  private readonly writer: WriteQueue;
  private readonly tx: GattCharacteristic;
  private readonly rx: GattCharacteristic;
  private subscribed = false;
  private closed = false;
  private querying = false;
  private pending?: {
    type: number;
    finish: (response: Uint8Array | Error) => void;
  };

  constructor(scheduler: GattScheduler, writer: WriteQueue, tx: GattCharacteristic, rx: GattCharacteristic) {
    this.scheduler = scheduler;
    this.writer = writer;
    this.tx = tx;
    this.rx = rx;
  }

  async request(payload: Uint8Array, timeoutMs = 3000): Promise<Uint8Array> {
    const command = payload[0] & 0x7f;
    if (payload.length !== 1 || (command !== CTRL_GET_VERSION && command !== CTRL_GET_SN)) {
      throw new Error('固件升级尚未通过设备验证，仅支持查询版本和序列号');
    }
    if (this.closed) throw new Error('设备信息通道已关闭');
    if (this.querying) throw new Error('正在查询设备信息');
    if (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0 || timeoutMs > 2_147_483_647) {
      throw new RangeError('查询超时必须是有效的正整数毫秒数');
    }
    const frame = this.protocol.pack(payload);
    const reply = Promise.withResolvers<Uint8Array | Error>();
    this.querying = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await this.scheduler.enqueueWrite(async () => {
        if (this.closed) throw new Error('设备信息通道已关闭');
        if (!this.subscribed) {
          await this.rx.startNotifications();
          if (this.closed) throw new Error('设备信息通道已关闭');
          this.rx.addEventListener('characteristicvaluechanged', this.receive);
          this.subscribed = true;
        }
        this.pending = { type: command === CTRL_GET_VERSION ? DATA_VERSION : DATA_SN, finish: reply.resolve };
        await this.writer.rawWrite(this.tx, frame);
      });
      // 等待设备通知期间允许调速和轮询继续使用调度器。
      timer = setTimeout(() => reply.resolve(new Error('查询设备信息超时')), timeoutMs);
      const response = await reply.promise;
      if (response instanceof Error) throw response;
      if (this.closed) throw new Error('设备信息通道已关闭');
      return response;
    } finally {
      clearTimeout(timer);
      this.querying = false;
      this.pending = undefined;
      this.protocol.reset();
    }
  }

  close() {
    this.closed = true;
    if (this.subscribed) this.rx.removeEventListener('characteristicvaluechanged', this.receive);
    this.pending?.finish(new Error('查询设备信息时连接已断开'));
    this.pending = undefined;
    this.protocol.reset();
  }

  private receive = ({ value }: GattCharacteristicValueChangedEvent) => {
    if (this.closed || !this.pending) return;
    const bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
    for (const reply of this.protocol.onReceive(bytes)) {
      if ((reply[0] & 0x7f) === this.pending.type) this.pending.finish(reply);
      else if (reply[0] === CTRL_NG) this.pending.finish(new Error('设备拒绝信息查询'));
    }
  };
}
