/// <reference types="web-bluetooth" preserve="true" />

/**
 * Web Bluetooth transport adapter for the GATT transport abstraction.
 */

import type {
  GattCharacteristic,
  GattCharacteristicProperties,
  GattCharacteristicValueChangedEvent,
  GattDevice,
  GattServer,
  GattService,
  GattTransport,
  RequestDeviceOptions,
} from './transport.js';

class WebBluetoothCharacteristic implements GattCharacteristic {
  private native: BluetoothRemoteGATTCharacteristic;
  private readonly listenerMap = new Map<
    (event: GattCharacteristicValueChangedEvent) => void,
    (event: Event) => void
  >();

  constructor(native: BluetoothRemoteGATTCharacteristic) {
    this.native = native;
  }

  get uuid(): string {
    return this.native.uuid;
  }

  get properties(): GattCharacteristicProperties {
    const native = this.native.properties;
    return {
      write: native.write,
      writeWithoutResponse: native.writeWithoutResponse,
      read: native.read,
      notify: native.notify || native.indicate,
    };
  }

  readValue(): Promise<DataView> {
    return this.native.readValue().then((v) => {
      return new DataView(v.buffer, v.byteOffset, v.byteLength);
    });
  }

  writeValue(value: Uint8Array): Promise<void> {
    return this.native.writeValue(value as BufferSource).then(() => undefined);
  }

  writeValueWithoutResponse(value: Uint8Array): Promise<void> {
    return this.native.writeValueWithoutResponse(value as BufferSource).then(() => undefined);
  }

  startNotifications(): Promise<void> {
    return this.native.startNotifications().then(() => undefined);
  }

  stopNotifications(): Promise<void> {
    return this.native.stopNotifications().then(() => undefined);
  }

  addEventListener(
    type: 'characteristicvaluechanged',
    listener: (event: GattCharacteristicValueChangedEvent) => void,
  ): void {
    if (this.listenerMap.has(listener)) return;
    const handler = (event: Event) => {
      const target = event.target as BluetoothRemoteGATTCharacteristic;
      const value = target.value;
      if (!value) return;
      listener({ value: new DataView(value.buffer, value.byteOffset, value.byteLength) });
    };
    this.listenerMap.set(listener, handler);
    this.native.addEventListener(type, handler);
  }

  removeEventListener(
    type: 'characteristicvaluechanged',
    listener: (event: GattCharacteristicValueChangedEvent) => void,
  ): void {
    const handler = this.listenerMap.get(listener);
    if (!handler) return;
    this.native.removeEventListener(type, handler);
    this.listenerMap.delete(listener);
  }
}

class WebBluetoothService implements GattService {
  private native: BluetoothRemoteGATTService;

  constructor(native: BluetoothRemoteGATTService) {
    this.native = native;
  }

  get uuid(): string {
    return this.native.uuid;
  }

  async getCharacteristic(uuid: string): Promise<GattCharacteristic> {
    const char = await this.native.getCharacteristic(uuid);
    return new WebBluetoothCharacteristic(char);
  }

  async getCharacteristics(): Promise<GattCharacteristic[]> {
    return (await this.native.getCharacteristics()).map(char => new WebBluetoothCharacteristic(char));
  }
}

class WebBluetoothServer implements GattServer {
  // 浏览器可为同一设备复用原生对象。结束旧连接时只能操作自己持有的连接。
  private static readonly owners = new WeakMap<BluetoothRemoteGATTServer, WebBluetoothServer>();
  private native: BluetoothRemoteGATTServer;

  constructor(native: BluetoothRemoteGATTServer) {
    this.native = native;
  }

  get connected(): boolean {
    return WebBluetoothServer.owners.get(this.native) === this && this.native.connected;
  }

  async connect(): Promise<void> {
    const owner = WebBluetoothServer.owners.get(this.native);
    if (owner && owner !== this && this.native.connected) throw new Error('当前设备已有活动连接');
    WebBluetoothServer.owners.set(this.native, this);
    await this.native.connect();
  }

  disconnect(): void {
    if (WebBluetoothServer.owners.get(this.native) !== this) return;
    WebBluetoothServer.owners.delete(this.native);
    this.native.disconnect();
  }

  async getPrimaryService(uuid: string): Promise<GattService> {
    const svc = await this.native.getPrimaryService(uuid);
    return new WebBluetoothService(svc);
  }

  async getPrimaryServices(uuid?: string): Promise<GattService[]> {
    const svcs = await this.native.getPrimaryServices(uuid);
    return svcs.map((s) => new WebBluetoothService(s));
  }
}

export class WebBluetoothDevice implements GattDevice {
  private native: BluetoothDevice;
  readonly gatt: GattServer;

  constructor(native: BluetoothDevice) {
    if (!native.gatt) throw new Error('设备无法提供 GATT 服务');
    this.native = native;
    this.gatt = new WebBluetoothServer(native.gatt);
  }

  get name(): string | null {
    return this.native.name ?? null;
  }

  get id(): string { return this.native.id; }

  addEventListener(type: 'gattserverdisconnected', listener: () => void): void {
    this.native.addEventListener(type, listener);
  }

  removeEventListener(type: 'gattserverdisconnected', listener: () => void): void {
    this.native.removeEventListener(type, listener);
  }
}

export class WebBluetoothTransport implements GattTransport {
  async requestDevice(options: RequestDeviceOptions): Promise<GattDevice> {
    if (!globalThis.navigator?.bluetooth) throw new Error('当前环境无法使用网页蓝牙');
    const device = await navigator.bluetooth.requestDevice(options);
    return new WebBluetoothDevice(device);
  }
}
