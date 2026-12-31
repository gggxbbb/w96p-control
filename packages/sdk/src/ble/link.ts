import { CTRL_GET_SN, CTRL_GET_VERSION, buildControlPayload, parseSnLittleEndian, parseVersion } from '../dfu/dfuProtocol.js';
import { capabilitiesFor, type DeviceCapabilities } from './capabilities.js';
import { DeviceInfoChannel } from './deviceInfo.js';
import { getFeatures } from './features.js';
import { fields, type Field, type Value } from './fields.js';
import type { BleMetricsCollector } from './metrics.js';
import { isCompatModel } from './profiles.js';
import { GattScheduler } from './scheduler.js';
import type { GattCharacteristic, GattDevice, GattService } from './transport.js';
import type { BleSnapshot } from './types.js';
import { CHARS, SERVICES } from './uuids.js';
import { WriteQueue } from './writer.js';

const services = new Set<string>(Object.values(SERVICES));
const uuids = new Set<string>(Object.values(CHARS));
const fieldByUuid = new Map<string, Field>((Object.keys(fields) as Field[]).map(key => [fields[key].uuid, key]));

function invalidate(sample: BleSnapshot, key: Field) {
  sample[key] = undefined;
  if (key === 'natureCurve') sample.natureCurveReadAt = undefined;
  if (key === 'battery' || key === 'powerStatus') sample.batterySampleAt = undefined;
}

async function discover(service: GattService) {
  if (service.getCharacteristics) return service.getCharacteristics();
  const result: GattCharacteristic[] = [];
  for (const uuid of uuids) {
    if (uuid.slice(0, 7) !== service.uuid.slice(0, 7)) continue;
    try { result.push(await service.getCharacteristic(uuid)); }
    catch (error) {
      if (!(error instanceof Error && error.name === 'NotFoundError')) throw error;
    }
  }
  return result;
}

export interface Command {
  write(uuid: string, data: Uint8Array): Promise<void>;
  read<K extends Field>(key: K): Promise<Value<K>>;
}

/** 一次连接的资源都由此对象持有。断开后的异步结果只能访问已关闭的对象。 */
export class DeviceLink {
  readonly device: GattDevice;
  readonly scheduler: GattScheduler;
  readonly writer = new WriteQueue();
  private readonly chars = new Map<string, GattCharacteristic>();
  private readonly metrics: BleMetricsCollector;
  private readonly publish: (partial: BleSnapshot) => void;
  private readonly report: (message: string) => void;
  private readonly lost: () => void;
  private readonly failures = new Map<string, string>();
  private info?: DeviceInfoChannel;
  private features = getFeatures(null);
  private turboBytes?: number;
  private closed = false;
  state: BleSnapshot = {};
  capabilities = capabilitiesFor(this.chars);

  constructor(device: GattDevice, metrics: BleMetricsCollector, publish: (partial: BleSnapshot) => void,
    report: (message: string) => void, lost: () => void) {
    this.device = device;
    this.metrics = metrics;
    this.publish = publish;
    this.report = report;
    this.lost = lost;
    this.scheduler = new GattScheduler('BLE', metrics);
    this.writer.bindScheduler(this.scheduler, metrics);
  }

  async open() {
    this.device.addEventListener('gattserverdisconnected', this.lost);
    const server = this.device.gatt;
    await server.connect();
    if (this.closed && server.connected) server.disconnect();
    this.check();
    const available = await server.getPrimaryServices();
    if (!available.some(s => s.uuid === SERVICES.MAIN)) throw new Error('未找到风扇主服务');
    for (const service of available) {
      if (!services.has(service.uuid)) continue;
      this.check();
      for (const char of await discover(service)) {
        if (uuids.has(char.uuid) && char.uuid.slice(0, 7) === service.uuid.slice(0, 7)) {
          this.chars.set(char.uuid, char);
        }
      }
    }
    this.check();
    const tx = this.chars.get(CHARS.DFU_WRITE);
    const rx = this.chars.get(CHARS.DFU_NOTIFY);
    if (tx && rx?.properties.notify) this.info = new DeviceInfoChannel(this.scheduler, this.writer, tx, rx);
    const config = this.chars.get(CHARS.POWER_CONFIG);
    if (config) this.writer.setRegChar(config);
    this.update({ deviceId: this.device.id, capabilities: capabilitiesFor(this.chars) });
    await this.read('fanSpeed');
    await this.sample(['motor', 'natureWindOn', 'gear'], 'read');
  }

  private check() {
    if (this.closed || !this.device.gatt.connected) throw new Error('设备连接已断开');
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.device.removeEventListener('gattserverdisconnected', this.lost);
    this.info?.close();
    this.scheduler.destroy();
    this.state = {};
    this.chars.clear();
    if (this.device.gatt.connected) this.device.gatt.disconnect();
  }

  private update(partial: BleSnapshot) {
    this.check();
    if (partial.capabilities) this.capabilities = partial.capabilities;
    this.state = { ...this.state, ...partial };
    this.publish(partial);
  }

  private failure(field: string, error: unknown) {
    if (this.closed) return;
    const message = error instanceof Error ? error.message : String(error);
    if (this.failures.get(field) === message) return;
    this.failures.set(field, message);
    this.report(field + ' 读取失败，' + message);
  }

  async configure() {
    await this.sample(['timerRemainingSec', 'speedCalib', 'shutdownDelaySec', 'gearDownMode'], 'read');
    if (this.info) {
      try {
        const version = parseVersion(await this.info.request(buildControlPayload(CTRL_GET_VERSION, true)));
        if (version === 'unknown') throw new Error('无法识别固件版本');
        this.features = getFeatures(version);
        this.update({ firmwareVersion: version, capabilities: capabilitiesFor(this.chars, version) });
      } catch (error) { this.failure('固件版本', error); }
      if (this.closed) return;
      try {
        const sn = parseSnLittleEndian(await this.info.request(buildControlPayload(CTRL_GET_SN, true)));
        if (sn < 0) throw new Error('序列号无效');
        this.update({ serialNumber: String(sn) });
      } catch (error) { this.failure('序列号', error); }
    }
    if (this.closed) return;
    await this.sample(['turboTimeSec', 'lightLevel', 'bleSnEnabled'], 'read');
    await this.sample(['natureWindSum', 'natureWindTime', 'natureCurve'], 'read');
  }

  canRead(key: Field) {
    if (key === 'bleSnEnabled' && !this.capabilities.bleSn) return false;
    if (key === 'turboOn' && !this.capabilities.readTurbo) return false;
    if (key === 'turboCountdownSec' && !this.features.has('turboCountdown')) return false;
    if (key === 'turboTimeSec' && !this.features.has('turboTime')) return false;
    if (key === 'lightLevel' && !this.features.has('lightOff')) return false;
    return !!this.chars.get(fields[key].uuid)?.properties.read;
  }

  private async readInto<K extends Field>(key: K, result: BleSnapshot, type: 'read' | 'poll'): Promise<Value<K>> {
    this.check();
    const { uuid, decode } = fields[key];
    const char = this.chars.get(uuid);
    if (!char || !this.canRead(key)) throw new Error('设备不支持读取 ' + uuid.slice(4, 8));
    const ts = performance.now();
    const op = { ts, type, charId: uuid.slice(4, 8) };
    try {
      const view = await char.readValue();
      this.check();
      const value = decode(view) as Value<K>;
      result[key] = value;
      if (key === 'motor') result.isCompatMode = isCompatModel(view.byteLength);
      if (key === 'natureCurve') result.natureCurveReadAt = Date.now();
      if (key === 'turboTimeSec' && this.turboBytes !== view.byteLength) {
        this.turboBytes = view.byteLength;
        result.capabilities = capabilitiesFor(this.chars, this.state.firmwareVersion, this.turboBytes);
      }
      this.metrics.recordOp({ ...op, duration: performance.now() - ts, size: view.byteLength });
      this.failures.delete(op.charId);
      return value;
    } catch (error) {
      if (!this.closed) this.metrics.recordOp({ ...op, duration: performance.now() - ts, size: 0, error: String(error) });
      throw error;
    }
  }

  private async readNow<K extends Field>(key: K) {
    const partial: BleSnapshot = {};
    const value = await this.readInto(key, partial, 'read');
    this.update(partial);
    return value;
  }

  read<K extends Field>(key: K) {
    return this.scheduler.enqueueRead(() => this.readNow(key));
  }

  /** 每组读数一起发布，同一组里缺失的字段及时失效。 */
  private sample(keys: Field[], type: 'read' | 'poll', signal?: AbortSignal) {
    const task = async () => {
      const sample: BleSnapshot = {};
      for (const key of keys) {
        if (signal?.aborted) return;
        this.check();
        if (!this.canRead(key)) continue;
        try { await this.readInto(key, sample, type); }
        catch (error) {
          if (signal?.aborted) return;
          this.check();
          invalidate(sample, key);
          this.failure(fields[key].uuid.slice(4, 8), error);
        }
      }
      if (signal?.aborted) return;
      if (sample.battery && sample.powerStatus) sample.batterySampleAt = Date.now();
      if (Object.keys(sample).length) this.update(sample);
    };
    return type === 'read' ? this.scheduler.enqueueRead(task) : this.scheduler.enqueuePoll(task);
  }

  async poll(slow: boolean, signal: AbortSignal) {
    const groups: Field[][] = [
      ['fanSpeed', 'gear', 'natureWindOn'],
      ['timerRemainingSec', 'turboOn', 'turboCountdownSec'],
      ['powerStatus', 'battery'],
      ['motor'],
    ];
    if (slow) groups.push(['gearDownMode', 'powerConfig']);
    for (const group of groups) {
      if (signal.aborted) return;
      await this.sample(group, 'poll', signal);
    }
  }

  command(capability: keyof DeviceCapabilities, execute: (io: Command) => Promise<void>) {
    return this.writer.enqueue(async () => {
      this.check();
      if (!this.capabilities[capability]) throw new Error('当前设备或固件不支持这项操作');
      const uncertain = new Set<Field>();
      try {
        await execute({
          read: async key => {
            const value = await this.readNow(key);
            uncertain.delete(key);
            return value;
          },
          write: async (uuid, data) => {
            this.check();
            const char = this.chars.get(uuid);
            if (!char) throw new Error('设备缺少特征 ' + uuid.slice(4, 8));
            const field = uuid === CHARS.NATURE_WIND_CTRL && data[0] === 2 ? 'natureCurve' : fieldByUuid.get(uuid);
            if (field && this.canRead(field)) uncertain.add(field);
            await this.writer.rawWrite(char, data);
            this.check();
          },
        });
      } catch (error) {
        if (!this.closed && uncertain.size && this.device.gatt.connected) {
          const missing: BleSnapshot = {};
          for (const key of uncertain) invalidate(missing, key);
          this.update(missing);
          void this.sample([...uncertain], 'read').catch(reason => this.failure('状态确认', reason));
        }
        throw error;
      }
    });
  }
}
