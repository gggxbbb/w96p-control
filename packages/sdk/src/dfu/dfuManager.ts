import { DeviceInfoChannel } from '../ble/deviceInfo.js';
import { GattScheduler } from '../ble/scheduler.js';
import type { GattDevice } from '../ble/transport.js';
import { DFU_SERVICE, DFU_WRITE, DFU_NOTIFY } from '../ble/uuids.js';
import { WebBluetoothTransport } from '../ble/webTransport.js';
import { WriteQueue } from '../ble/writer.js';

export type DfuLogFn = (msg: string, level?: 'info' | 'warn' | 'error' | 'success') => void;

/** @deprecated 设备信息通过 BleManager 查询。这个入口只保留只读查询能力。 */
export class DfuManager {
  private readonly log: DfuLogFn;
  private device?: GattDevice;
  private scheduler?: GattScheduler;
  private channel?: DeviceInfoChannel;
  private generation = 0;

  constructor(logFn: DfuLogFn) { this.log = logFn; }
  get isConnected() { return !!this.channel && !!this.device?.gatt.connected; }

  async connect(): Promise<void> {
    if (this.device || this.scheduler) throw new Error('请先断开当前设备');
    const generation = ++this.generation;
    const device = await new WebBluetoothTransport().requestDevice({ filters: [{ services: [DFU_SERVICE] }] });
    if (generation !== this.generation) throw new Error('设备选择已取消');
    this.device = device;
    await this.reconnect();
  }

  async reconnect(): Promise<void> {
    const device = this.device;
    if (!device || this.scheduler) throw new Error('请先选择设备并结束已有连接');
    const scheduler = new GattScheduler();
    this.scheduler = scheduler;
    const writer = new WriteQueue();
    writer.bindScheduler(scheduler);
    device.addEventListener('gattserverdisconnected', this.release);
    try {
      await device.gatt.connect();
      if (scheduler !== this.scheduler) {
        if (device.gatt.connected && this.device !== device) device.gatt.disconnect();
        throw new Error('连接已取消');
      }
      const service = await device.gatt.getPrimaryService(DFU_SERVICE);
      const tx = await service.getCharacteristic(DFU_WRITE);
      const rx = await service.getCharacteristic(DFU_NOTIFY);
      if (scheduler !== this.scheduler) throw new Error('连接已取消');
      this.channel = new DeviceInfoChannel(scheduler, writer, tx, rx);
      this.log('设备信息通道已连接', 'success');
    } catch (error) {
      if (scheduler === this.scheduler) await this.disconnect();
      throw error;
    }
  }

  async request(payload: Uint8Array, timeoutMs = 3000): Promise<Uint8Array> {
    if (!this.channel) throw new Error('未连接设备');
    return this.channel.request(payload, timeoutMs);
  }

  private release = () => {
    this.device?.removeEventListener('gattserverdisconnected', this.release);
    this.channel?.close();
    this.scheduler?.destroy();
    this.channel = undefined;
    this.scheduler = undefined;
  };

  async disconnect(): Promise<void> {
    this.generation++;
    this.release();
    if (this.device?.gatt.connected) this.device.gatt.disconnect();
    this.device = undefined;
  }
}
