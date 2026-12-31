import { existsSync, readdirSync } from 'node:fs';
import {
  MAIN_SERVICE,
  WebBluetoothDevice,
  type GattDevice,
  type GattTransport,
  type RequestDeviceOptions,
} from '@gggxbbb/w96p-ble-sdk';

export interface FoundDeviceInfo {
  id: string;
  name: string | null;
}

type DeviceFound = (device: FoundDeviceInfo, select: () => void) => boolean;

async function availableBluetooth() {
  const path = '/sys/class/bluetooth';
  if (process.platform === 'linux' &&
    (!existsSync(path) || !readdirSync(path).some(name => /^hci\d+$/.test(name)))) {
    throw new Error('未检测到 Linux 蓝牙控制器，请检查适配器和 BlueZ');
  }
  const { Bluetooth, getAdapters } = await import('webbluetooth');
  if (!getAdapters().length) throw new Error('没有可用的蓝牙适配器');
  if (!await new Bluetooth().getAvailability()) throw new Error('蓝牙适配器已关闭');
  return Bluetooth;
}

class ScanTimeout extends Error {
  constructor() { super('扫描超时，请确认风扇已开机并在附近'); }
}

// webbluetooth 的底层适配器由进程共享，同时只能执行一次扫描。
let scanning = false;

export class NodeTransport implements GattTransport {
  private readonly deviceFound?: DeviceFound;
  private readonly timeoutMs: number;
  private cancel?: () => void;

  constructor(deviceFound?: DeviceFound, timeoutMs = 15000) {
    this.deviceFound = deviceFound;
    this.timeoutMs = timeoutMs;
  }

  cancelRequest() { this.cancel?.(); }

  async requestDevice(options: RequestDeviceOptions): Promise<GattDevice> {
    if (scanning) throw new Error('蓝牙扫描正在进行');
    scanning = true;
    const selected = Promise.withResolvers<BluetoothDevice | null>();
    let active = true;
    this.cancel = () => {
      active = false;
      selected.resolve(null);
    };
    try {
      const Bluetooth = await availableBluetooth();
      if (!active) throw new Error('已取消设备选择');
      const deadline = performance.now() + this.timeoutMs;
      // Windows 按三秒分段扫描。设备列表和用户选择一直保留到本次扫描结束。
      while (performance.now() < deadline) {
        const remaining = deadline - performance.now();
        const scanTime = process.platform === 'win32' ? Math.min(3000, remaining) : remaining;
        const scanner = new Bluetooth({
          scanTime: scanTime / 1000,
          deviceFound: (device, selectDevice) => {
            if (!active) return false;
            const select = () => {
              if (!active) return;
              selectDevice();
              selected.resolve(device);
            };
            if (!this.deviceFound || this.deviceFound({ id: device.id, name: device.name ?? null }, select)) {
              select();
            }
            return false;
          },
        });
        const elapsed = Promise.withResolvers<undefined>();
        const timer = setTimeout(() => elapsed.resolve(undefined), scanTime);
        try {
          const device = await Promise.race([scanner.requestDevice(options), selected.promise, elapsed.promise]);
          if (device === null || !active) throw new Error('已取消设备选择');
          if (device) return new WebBluetoothDevice(device);
        } catch (error) {
          if (error !== 'requestDevice error: no devices found') throw error;
        } finally {
          clearTimeout(timer);
          scanner.cancelRequest();
        }
        if (scanTime === remaining) break;
      }
      throw new ScanTimeout();
    } finally {
      active = false;
      this.cancel = undefined;
      scanning = false;
    }
  }
}

export async function scanFans(windowSec = 5) {
  const devices = new Map<string, FoundDeviceInfo>();
  const scan = new NodeTransport(device => {
    devices.set(device.id, device);
    return false;
  }, windowSec * 1000);
  try {
    await scan.requestDevice({ filters: [{ services: [MAIN_SERVICE] }] });
  } catch (error) {
    if (!(error instanceof ScanTimeout)) throw error;
  }
  return [...devices.values()];
}
